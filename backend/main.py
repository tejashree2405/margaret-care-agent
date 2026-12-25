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

    state.turn_count += 1
    state.turns.append(TurnRecord(role="student", text=req.message.strip()))

    try:
        decision = run_margaret_turn(state, req.message.strip())
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Agent error: {exc}") from exc

    if decision.student_distressed:
        state.escalated_to_trainer = True
        safety_reply = (
            "Pausing roleplay — it sounds like you're feeling overwhelmed right now. "
            "Please step away from the simulation and speak directly with your trainer or supervisor."
        )
        state.turns.append(TurnRecord(role="system", text=safety_reply, approach="distressed"))
        return {
            "reply": safety_reply,
            "mode": "safety_break",
            "approach": "distressed",
            "session": state.to_public_dict(),
        }

    state.apply_deltas(
        decision.trust_delta,
        decision.agitation_delta,
        decision.willingness_delta,
    )
    if decision.memory_note.strip():
        state.memory_notes.append(decision.memory_note.strip())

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

import io
import edge_tts
from fastapi import HTTPException, Response
from pydantic import BaseModel, Field


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1200)
    voice: str = "en-GB-SoniaNeural"
    rate: str = "-10%"
    pitch: str = "-2Hz"


@app.post("/tts")
async def tts(req: TTSRequest):
    try:
        communicate = edge_tts.Communicate(
            req.text,
            voice=req.voice,
            rate=req.rate,
            pitch=req.pitch,
        )
        audio_buffer = io.BytesIO()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_buffer.write(chunk["data"])
        audio_bytes = audio_buffer.getvalue()
        if not audio_bytes:
            raise RuntimeError("Empty audio stream")
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"TTS error: {exc}") from exc