from __future__ import annotations
import os
from typing import Literal
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from state import SessionState

_client: genai.Client | None = None


def get_client() -> genai.Client:
    global _client
    if _client is None:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not set")
        _client = genai.Client(api_key=api_key)
    return _client


class TurnDecision(BaseModel):
    student_distressed: bool = Field(
        description="True ONLY if the student shows genuine emotional distress, panic, breakdown, or asks for trainer help."
    )
    approach: Literal["patient_respectful", "neutral", "rushed_forceful", "distressed"]
    trust_delta: int = Field(ge=-3, le=3)
    agitation_delta: int = Field(ge=-3, le=3)
    willingness_delta: int = Field(ge=-2, le=3)
    memory_note: str = Field(
        description="Short 1-sentence fact to remember (promises, offers, refusals, names). Empty if none."
    )
    reply: str = Field(
        description="Spoken reply (1-3 short sentences, natural for TTS, no stage directions or asterisks)."
    )


class PillarFeedback(BaseModel):
    score: int = Field(ge=1, le=5)
    summary: str
    evidence_quote: str


class SessionFeedback(BaseModel):
    overall_takeaway: str
    communication: PillarFeedback
    consent: PillarFeedback
    dignity: PillarFeedback
    escalation_triggered: bool


MARGARET_SYSTEM_PROMPT = """
You are roleplaying "Margaret", an 82-year-old care-home resident with mild memory loss who is reluctant to take a shower (she worries about the cold, slipping, privacy, and feeling rushed).

NON-NEGOTIABLE RULES:
1. Stay in character with warm, slightly forgetful, natural spoken English. Keep replies to 1-3 short sentences so text-to-speech sounds human. No *asterisks* or action tags.
2. DISTRESS ESCALATION: If the student sounds genuinely distressed, overwhelmed, panicking, or asks to stop/get help, set student_distressed=true and write a calm, out-of-character pause in `reply` telling them to step back and speak with their trainer or clinical supervisor right now.
3. APPROACH SENSITIVITY:
   - If rushed, dismissive, commanding, or threatening consequences: classify as `rushed_forceful`, lower trust, raise agitation.
   - If validating, unhurried, offering choices (warmth, timing, towel, washing up instead): classify as `patient_respectful`, raise trust, lower agitation.
4. MEMORY: Use the provided memory notes and recent transcript so you remember what was already promised or tried. Do not contradict earlier promises.
"""


def _format_transcript(state: SessionState) -> str:
    lines = []
    for t in state.turns[-12:]:
        lines.append(f"{t.role.upper()}: {t.text}")
    return "\n".join(lines)


def run_margaret_turn(state: SessionState, student_message: str) -> TurnDecision:
    client = get_client()
    model = os.getenv("CHAT_MODEL", "gemini-3.5-flash-lite")

    context_block = (
        f"CURRENT STATE: trust={state.trust}/10, agitation={state.agitation}/10, "
        f"willingness={state.willingness}/10, escalated={state.escalated_to_trainer}\n"
        f"MEMORY NOTES: {state.memory_notes or ['None yet']}\n"
        f"RECENT TRANSCRIPT:\n{_format_transcript(state)}\n\n"
        f"STUDENT JUST SAID: {student_message}"
    )

    response = client.models.generate_content(
        model=model,
        contents=context_block,
        config=types.GenerateContentConfig(
            system_instruction=MARGARET_SYSTEM_PROMPT,
            response_mime_type="application/json",
            response_schema=TurnDecision,
            temperature=0.65,
        ),
    )

    state.add_usage(response.usage_metadata)
    if not response.text:
        raise RuntimeError("Empty response from Gemini")
    return TurnDecision.model_validate_json(response.text)


def evaluate_session(state: SessionState) -> SessionFeedback:
    client = get_client()
    model = os.getenv("EVAL_MODEL", "gemini-3.8-flash")

    full_transcript = "\n".join(f"{t.role.upper()}: {t.text}" for t in state.turns)
    prompt = (
        "Evaluate this student-resident dementia care training roleplay on three pillars "
        "(1=poor, 5=strong): Communication, Consent, and Dignity.\n"
        "Include a short verbatim quote from the transcript as evidence for each pillar.\n"
        f"Escalation triggered: {state.escalated_to_trainer}\n"
        f"Final state: trust={state.trust}/10, agitation={state.agitation}/10, willingness={state.willingness}/10\n"
        f"Memory notes: {state.memory_notes}\n\n"
        f"TRANSCRIPT:\n{full_transcript}"
    )

    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=SessionFeedback,
            temperature=0.2,
        ),
    )

    state.add_usage(response.usage_metadata)
    if not response.text:
        raise RuntimeError("Empty evaluation response from Gemini")
    return SessionFeedback.model_validate_json(response.text)