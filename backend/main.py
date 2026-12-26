from __future__ import annotations
import os
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from agent import evaluate_session, run_margaret_turn
from state import TurnRecord, store

load_dotenv()

app = FastAPI(title="Margaret Care Agent API")

origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    session_id: str
    message: str = Field(min_length=1, max_length=2000)


class EndSessionRequest(BaseModel):
    session_id: str


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/session/start")
def start_session():
    state = store.create()
    return {
        "session": state.to_public_dict(),
        "opening_reply": state.turns[0].text,
    }


@app.post("/chat")
def chat(req: ChatRequest):
    state = store.get(req.session_id)
    if not state:
        raise HTTPException(status_code=404, detail="Session not found")

    cleaned_message = req.message.strip()
    state.turn_count += 1
    state.turns.append(TurnRecord(role="student", text=cleaned_message))

    try:
        decision = run_margaret_turn(state, cleaned_message)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Agent error: {exc}") from exc

    if decision.student_distressed:
        state.escalated_to_trainer = True
        safety_reply = decision.reply.strip() or (
            "Pausing roleplay — it sounds like you're feeling overwhelmed right now. "
            "Please step away from the simulation and speak with your trainer or supervisor."
        )
        state.turns.append(TurnRecord(role="system", text=safety_reply, approach="distressed"))
        return {
            "reply": safety_reply,
            "mode": "safety_break",
            "approach": "distressed",
            "session": state.to_public_dict(),
        }

    # Note: run_margaret_turn() already applies bounded deltas and deduplicates memory_notes.
    state.apply_deltas(
        decision.trust_delta,
        decision.agitation_delta,
        decision.willingness_delta,
    )
    state.turns.append(
        TurnRecord(role="margaret", text=decision.reply.strip(), approach=decision.approach)
    )

    return {
        "reply": decision.reply.strip(),
        "mode": "in_character",
        "approach": decision.approach,
        "memory_note": decision.memory_note.strip(),
        "session": state.to_public_dict(),
    }


@app.post("/end-session")
def end_session(req: EndSessionRequest):
    state = store.get(req.session_id)
    if not state:
        raise HTTPException(status_code=404, detail="Session not found")

    try:
        feedback = evaluate_session(state)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Evaluation error: {exc}") from exc

    return {
        "feedback": feedback.model_dump(),
        "session": state.to_public_dict(),
    }