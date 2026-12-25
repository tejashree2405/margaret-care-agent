import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  type Approach,
  type Mode,
  type SessionFeedback,
  type SessionStateDTO,
} from "./api";
import { useVoice } from "./hooks/useVoice";

interface ChatMessage {
  id: string;
  role: "student" | "margaret" | "system";
  text: string;
  approach?: Approach;
}

function formatApproach(approach?: Approach): string | null {
  if (!approach) return null;
  const map: Record<Approach, string> = {
    patient_respectful: "Unhurried & respectful",
    neutral: "Neutral",
    rushed_forceful: "Rushed",
    distressed: "Escalated",
  };
  return map[approach];
}

function StateRow({
  label,
  value,
  barColor,
}: {
  label: string;
  value: number;
  barColor: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / 10) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-stone-600">{label}</span>
        <span className="font-medium tabular-nums text-stone-900">{value} / 10</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<SessionStateDTO | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mode, setMode] = useState<Mode>("in_character");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [feedback, setFeedback] = useState<SessionFeedback | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showNotes, setShowNotes] = useState(true);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const speakRef = useRef<(text: string) => void>(() => {});

  const handleUserMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || !session || loading || mode === "safety_break") return;

      setError(null);
      setLoading(true);

      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "student", text: trimmed },
      ]);

      try {
        const res = await api.sendMessage(session.session_id, trimmed);
        setSession(res.session);
        setMode(res.mode);

        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: res.mode === "safety_break" ? "system" : "margaret",
            text: res.reply,
            approach: res.approach,
          },
        ]);
        speakRef.current(res.reply);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not send message.");
      } finally {
        setLoading(false);
      }
    },
    [session, loading, mode]
  );

  const voice = useVoice((transcript) => {
    void handleUserMessage(transcript);
  });
  speakRef.current = voice.speak;

  const startNewSession = useCallback(async () => {
    setError(null);
    setFeedback(null);
    setMode("in_character");
    setLoading(true);
    voice.stopSpeaking();

    try {
      const res = await api.startSession();
      setSession(res.session);
      setMessages([
        { id: crypto.randomUUID(), role: "margaret", text: res.opening_reply },
      ]);
      speakRef.current(res.opening_reply);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start session.");
    } finally {
      setLoading(false);
    }
  }, [voice]);

  useEffect(() => {
    void startNewSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleEndSession = async () => {
    if (!session || evaluating) return;
    voice.stopListening();
    voice.stopSpeaking();
    setError(null);
    setEvaluating(true);

    try {
      const res = await api.endSession(session.session_id);
      setSession(res.session);
      setFeedback(res.feedback);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate feedback.");
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f7f4] text-stone-900 flex flex-col">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto max-w-6xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-[17px] font-semibold tracking-tight text-stone-900">
                Margaret
              </h1>
              <span className="text-xs text-stone-400">•</span>
              <span className="text-xs font-medium text-stone-500">
                Personal care conversation practice
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Fictional resident (82, mild memory loss). No real patient or student data is used.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 transition-colors"
            >
              {showNotes ? "Hide notes" : "Session notes"}
            </button>
            <button
              type="button"
              onClick={() => void startNewSession()}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 transition-colors"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={() => void handleEndSession()}
              disabled={evaluating || messages.length < 2}
              className="rounded-lg bg-[#2f6f66] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#265a53] disabled:opacity-45 transition-colors"
            >
              {evaluating ? "Preparing feedback..." : "End & review"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 px-6 py-6">
        <section
          className={`${
            showNotes ? "lg:col-span-8" : "lg:col-span-12"
          } flex flex-col rounded-xl border border-stone-200 bg-white overflow-hidden`}
        >
          {mode === "safety_break" && (
            <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-[13px] text-amber-950">
              Practice paused. It looks like this moment became distressing—please take a break
              and check in with your trainer or supervisor before continuing.
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 max-h-[60vh]">
            {messages.map((m) => {
              const label =
                m.role === "student"
                  ? "You"
                  : m.role === "system"
                    ? "Trainer notice"
                    : "Margaret";
              const tag = formatApproach(m.approach);

              return (
                <article
                  key={m.id}
                  className={`rounded-lg px-4 py-3 text-[14.5px] leading-relaxed ${
                    m.role === "student"
                      ? "bg-[#f2f6f5] border border-[#dce7e4] text-stone-900"
                      : m.role === "system"
                        ? "bg-amber-50 border border-amber-200 text-amber-950"
                        : "bg-white border border-stone-200/80 text-stone-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold text-stone-700">{label}</span>
                    {tag && (
                      <span className="text-[11px] font-medium text-stone-500">{tag}</span>
                    )}
                  </div>
                  <p className="text-stone-800">{m.text}</p>
                </article>
              );
            })}

            {loading && (
              <p className="text-xs text-stone-400 px-1">Margaret is responding…</p>
            )}
            <div ref={bottomRef} />
          </div>

          {(error || voice.voiceError) && (
            <div className="mx-6 mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
              {error || voice.voiceError}
            </div>
          )}

          <div className="border-t border-stone-200 bg-[#fbfbfa] px-5 py-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!voice.sttSupported || loading || mode === "safety_break"}
                onClick={voice.isListening ? voice.stopListening : voice.startListening}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                  voice.isListening
                    ? "bg-rose-600 text-white hover:bg-rose-700"
                    : "bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    voice.isListening ? "bg-white" : "bg-emerald-400"
                  }`}
                />
                {voice.isListening ? "Stop listening" : "Speak"}
              </button>

              {voice.isSpeaking && (
                <button
                  type="button"
                  onClick={voice.stopSpeaking}
                  className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  Mute audio
                </button>
              )}

              {voice.interimText && (
                <span className="text-xs text-stone-500 truncate max-w-md">
                  “{voice.interimText}”
                </span>
              )}
            </div>

            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void handleUserMessage(draft);
                setDraft("");
              }}
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={loading || mode === "safety_break"}
                placeholder="Type what you would say to Margaret…"
                className="flex-1 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#2f6f66]/30 focus:border-[#2f6f66] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={loading || !draft.trim() || mode === "safety_break"}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40 transition-colors"
              >
                Send
              </button>
            </form>
          </div>
        </section>

        {showNotes && session && (
          <aside className="lg:col-span-4 rounded-xl border border-stone-200 bg-white p-5 space-y-6 h-fit">
            <div>
              <h2 className="text-sm font-semibold text-stone-900">Session notes</h2>
              <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
                Turn {session.turn_count} · ID {session.session_id.slice(0, 8)}
              </p>
            </div>

            <div className="space-y-4">
              <StateRow label="Comfort & trust" value={session.trust} barColor="bg-[#2f6f66]" />
              <StateRow label="Distress level" value={session.agitation} barColor="bg-amber-600" />
              <StateRow
                label="Openness to showering"
                value={session.willingness}
                barColor="bg-sky-700"
              />
            </div>

            <div className="border-t border-stone-100 pt-4">
              <h3 className="text-xs font-semibold text-stone-700 mb-2">Remembered details</h3>
              {session.memory_notes.length === 0 ? (
                <p className="text-xs text-stone-400">
                  Promises, preferences, and earlier attempts will appear here.
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs leading-relaxed text-stone-600 list-disc pl-4">
                  {session.memory_notes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-stone-100 pt-4 text-[11px] text-stone-500 space-y-1 tabular-nums">
              <div className="flex justify-between">
                <span>Tokens (in / out)</span>
                <span>
                  {session.usage.input_tokens} / {session.usage.output_tokens}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Est. paid cost</span>
                <span>${session.usage.estimated_paid_usd.toFixed(6)}</span>
              </div>
            </div>
          </aside>
        )}
      </main>

      {feedback && (
        <section className="mx-auto w-full max-w-6xl px-6 pb-10">
          <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-stone-900">Session feedback</h2>
              <span className="text-xs font-medium text-stone-600">
                Trainer escalation:{" "}
                {feedback.escalation_triggered ? "Triggered" : "Not needed"}
              </span>
            </div>

            <p className="text-sm leading-relaxed text-stone-700">
              {feedback.overall_takeaway}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  ["Communication", feedback.communication],
                  ["Consent", feedback.consent],
                  ["Dignity", feedback.dignity],
                ] as const
              ).map(([title, pillar]) => (
                <div
                  key={title}
                  className="rounded-lg border border-stone-200 bg-[#fbfbfa] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-stone-900">{title}</h3>
                    <span className="text-xs font-semibold tabular-nums text-[#2f6f66]">
                      {pillar.score} / 5
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-stone-700">{pillar.summary}</p>
                  <blockquote className="text-xs italic text-stone-500 border-l-2 border-stone-300 pl-2.5">
                    “{pillar.evidence_quote}”
                  </blockquote>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}