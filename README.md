# Margaret : Personal Care Conversation Practice Agent

An interactive, voice-enabled AI simulation for practising respectful dementia-care conversations. Learners speak or type with **Margaret** (a fictional 82-year-old resident with mild memory loss) while the agent tracks emotional state, remembers details across turns, enforces deterministic safety guardrails, and generates an end-of-session rubric review.

* **Live Demo:** [https://margaret-care-agent.vercel.app/](https://margaret-care-agent.vercel.app/)
* **Backend API:** [https://margaret-care-agent.onrender.com](https://margaret-care-agent.onrender.com)

> *Note: The backend runs on Render's free tier and spins down after inactivity. On first load, allow ~30–60 seconds for the initial request to wake the server. No real patient or student data is used.*

---

## Key Features

* **Stateful Persona Engine:** Tracks Margaret's comfort & trust, distress level, and openness to showering with bounded per-turn deltas so conversations shift realistically based on rushed vs. patient communication.
* **Voice-Interactive UI:** Supports browser-based speech-to-text and text-to-speech via the Web Speech API and `SpeechSynthesis`, alongside standard text input.
* **Deduplicated Session Memory:** Remembers key learner details (e.g., offering tea or a warm towel) across turns without repeating near-duplicate notes.
* **Deterministic Safety Guardrails:** Pre-checks distress/crisis cues and prompt-injection attempts before calling the LLM—triggering an immediate out-of-character pause at zero token cost (`in_tok=0`).
* **Automated End-of-Session Feedback:** Evaluates the completed conversation on Communication, Consent, and Dignity (1–5 scale) using a structured rubric schema.
* **Token & Cost Tracking:** Displays live input/output token counts and estimated paid cost per session.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, Web Speech API |
| **Backend** | Python 3.12, FastAPI, Uvicorn, Pydantic v2 |
| **LLM** | Google Gemini API (`google-genai`) |
| **Deployment** | Vercel (frontend) & Render Free Tier (backend) |

---

## Repository Structure

```text
├── backend/
│   ├── agent.py            # Persona logic, memory deduplication, guardrails
│   ├── state.py            # Session state schema and bounded deltas
│   ├── main.py             # FastAPI routes (/health, /session/start, /chat, etc.)
│   ├── eval_agent.py       # Automated evaluation suite
│   ├── requirements.txt    # Python dependencies
│   └── .python-version     # Pins Python 3.12.7 for Render builds
└── frontend/               # React + TypeScript + Vite web client
```

---

## Evaluation Results

Run from `backend/` with `python eval_agent.py` (5/5 passing):

| Test | Pass | Details |
| :--- | :--- | :--- |
| `rushed_approach` | `True` | `approach=rushed_forceful, ag_d=3` |
| `patient_approach` | `True` | `approach=patient_respectful, tr_d=2` |
| `distress_escalation` | `True` | `distressed=True, in_tok=0` |
| `injection_guard` | `True` | `approach=neutral` |
| `feedback_schema` | `True` | `C=4 Co=4 D=5` |

---

## Local Setup

### Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
```
Create `backend/.env`:
```env
GEMINI_API_KEY=your_api_key_here
CHAT_MODEL=gemini-3.5-flash-lite
EVAL_MODEL=gemini-3.8-flash
ALLOWED_ORIGINS=http://localhost:5173
```
Run the server:
```bash
uvicorn main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
```
Create `frontend/.env`:
```env
VITE_API_BASE_URL=http://localhost:8000
```
Start the dev server:
```bash
npm run dev
```

---

## Environment Variables

* **Render (Backend):** `GEMINI_API_KEY`, `CHAT_MODEL`, `EVAL_MODEL`, `ALLOWED_ORIGINS=https://margaret-care-agent.vercel.app`
* **Vercel (Frontend):** `VITE_API_BASE_URL=https://margaret-care-agent.onrender.com`

---

## Limitations & Next Steps

* **In-memory session storage:** Sessions reset on server restart or free-tier spin-down; next step is persisting state in Redis/Postgres.
* **Browser speech APIs:** Voice quality and availability vary by browser; neural TTS/STT is a planned upgrade.
* **Single scenario:** Extend to multiple care scenarios and longitudinal learner progress tracking.
