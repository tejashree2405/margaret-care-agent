const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(
  /\/+$/,
  ""
);

export type Approach = "patient_respectful" | "neutral" | "rushed_forceful" | "distressed";
export type Mode = "in_character" | "safety_break";

export interface SessionUsage {
  input_tokens: number;
  output_tokens: number;
  estimated_paid_usd: number;
}

export interface SessionStateDTO {
  session_id: string;
  trust: number;
  agitation: number;
  willingness: number;
  escalated_to_trainer: boolean;
  turn_count: number;
  memory_notes: string[];
  usage: SessionUsage;
}

export interface StartSessionResponse {
  session: SessionStateDTO;
  opening_reply: string;
}

export interface ChatResponse {
  reply: string;
  mode: Mode;
  approach: Approach;
  memory_note?: string;
  session: SessionStateDTO;
}

export interface PillarFeedback {
  score: number;
  summary: string;
  evidence_quote: string;
}

export interface SessionFeedback {
  overall_takeaway: string;
  communication: PillarFeedback;
  consent: PillarFeedback;
  dignity: PillarFeedback;
  escalation_triggered: boolean;
}

export interface EndSessionResponse {
  feedback: SessionFeedback;
  session: SessionStateDTO;
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  startSession: () => request<StartSessionResponse>("/session/start"),
  sendMessage: (sessionId: string, message: string) =>
    request<ChatResponse>("/chat", { session_id: sessionId, message }),
  endSession: (sessionId: string) =>
    request<EndSessionResponse>("/end-session", { session_id: sessionId }),
};