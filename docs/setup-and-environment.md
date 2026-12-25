# Dellivery AI — Setup & Environment Guide

## 1. Local Environment Variables (`backend/.env`)

Copy [backend/.env.example](file:///d:/aciojob/backend/.env.example) to `backend/.env` and configure locally (**never commit `.env` or paste secrets in chat**):

| Variable | Status Here | Purpose | Where to Obtain |
|---|---|---|---|
| `MONGODB_URI` | **Action needed** | Stores shipments, NDRs, conversations, timeline, TMS ops, brand configs, eval set | MongoDB Atlas free M0 cluster → Connect → Drivers → copy `mongodb+srv://...` (add `/dellivery_ai`) |
| `TMS_BASE_URL` | Configured | `https://d2fx6o52qv8n2b.cloudfront.net` | Fixed sandbox URL |
| `TMS_API_KEY` | Configured locally | Authenticates against your isolated TMS sandbox tenant | `POST /v1/sandbox/tenants {"name":"..."}` |
| `LLM_PROVIDER` | `gemini` | `gemini` or `openai` | Choose one |
| `GEMINI_API_KEY` | **Action needed** (if using Gemini) | Powers live structured JSON AI responses | Google AI Studio (`aistudio.google.com/apikey`) |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model ID | Default recommended |
| `OPENAI_API_KEY` | Optional (if using OpenAI) | Alternative LLM provider | OpenAI Platform (`platform.openai.com/api-keys`) |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI model ID | Default recommended |
| `OPERATOR_API_KEY` | **Action needed** | Protects takeover, resume, operator reply, and brand edit routes | Choose any strong random string |
| `FRONTEND_URL` | `http://localhost:5173` | Allowed CORS origin | Use Vercel URL in production |
| `ENABLE_EVAL_ENDPOINTS` | `true` (dev/eval) | Enables exact `/api/eval/*` grading endpoints | Set `true` only on eval deployment |
| `ENABLE_BACKGROUND_POLLER` | `false` (dev) | Turns on periodic TMS polling & single reminder worker | Set `true` in production |

## 2. Frontend Environment (`frontend/.env`)

Only public values go in the frontend:
```env
VITE_API_URL=http://localhost:5000
```

## 3. Commands After Adding `MONGODB_URI` & LLM Key

```bash
# 1. Import original pilot dataset (idempotent — safe to re-run)
node backend/scripts/importNdrDataset.js
node backend/scripts/importConversationDataset.js
node backend/scripts/validateDataset.js --check-db

# 2. Re-run 300-conversation evaluation with REAL LLM
node backend/scripts/runEvaluation.js --use-llm

# 3. Run automated tests
npm --prefix backend test

# 4. Run backend & frontend locally
npm --prefix backend run dev
npm --prefix frontend run dev
```
