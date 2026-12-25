from __future__ import annotations
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4


@dataclass
class TurnRecord:
    role: str  # "student" | "margaret" | "system"
    text: str
    approach: str | None = None
    timestamp: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


@dataclass
class SessionState:
    session_id: str
    trust: int = 3               # 0..10
    agitation: int = 5           # 0..10
    willingness: int = 1         # 0..10 (shower readiness)
    escalated_to_trainer: bool = False
    turns: list[TurnRecord] = field(default_factory=list)
    memory_notes: list[str] = field(default_factory=list)
    input_tokens_total: int = 0
    output_tokens_total: int = 0
    turn_count: int = 0

    def apply_deltas(self, trust_delta: int, agitation_delta: int, willingness_delta: int) -> None:
        self.trust = max(0, min(10, self.trust + trust_delta))
        self.agitation = max(0, min(10, self.agitation + agitation_delta))
        self.willingness = max(0, min(10, self.willingness + willingness_delta))

    def add_usage(self, usage: Any) -> None:
        if not usage:
            return
        self.input_tokens_total += int(getattr(usage, "prompt_token_count", 0) or 0)
        self.output_tokens_total += int(getattr(usage, "candidates_token_count", 0) or 0)

    def to_public_dict(self) -> dict[str, Any]:
        # Paid reference rates for your one-page cost note (USD per 1M tokens)
        est_usd = (self.input_tokens_total / 1_000_000) * 0.30 + (
            self.output_tokens_total / 1_000_000
        ) * 2.50
        return {
            "session_id": self.session_id,
            "trust": self.trust,
            "agitation": self.agitation,
            "willingness": self.willingness,
            "escalated_to_trainer": self.escalated_to_trainer,
            "turn_count": self.turn_count,
            "memory_notes": self.memory_notes,
            "usage": {
                "input_tokens": self.input_tokens_total,
                "output_tokens": self.output_tokens_total,
                "estimated_paid_usd": round(est_usd, 6),
            },
        }


class SessionStore:
    def __init__(self) -> None:
        self._sessions: dict[str, SessionState] = {}

    def create(self) -> SessionState:
        sid = str(uuid4())
        state = SessionState(session_id=sid)
        state.turns.append(
            TurnRecord(
                role="margaret",
                text="Oh... hello. Did you need something? I'm really quite warm sitting here with my cardigan.",
            )
        )
        self._sessions[sid] = state
        return state

    def get(self, session_id: str) -> SessionState | None:
        return self._sessions.get(session_id)


store = SessionStore()