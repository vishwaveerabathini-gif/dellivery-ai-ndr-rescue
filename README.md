# Dellivery AI — Intelligent NDR Recovery & Delivery Rescue Agent

Production-style modular monolith built with the MERN stack to detect failed Cash-on-Delivery (NDR) shipments from the Dellivery TMS, hold multilingual recovery conversations (`en`, `hi`, `hinglish`, `ta`), validate dates/pincodes/safety rules, execute idempotent TMS write-backs with state reconciliation, and provide an operations dashboard with human takeover and real-time Socket.IO updates.

## Architecture & Key Modules

- **`backend/`** — Node.js, Express, Mongoose, Socket.IO
  - `src/services/tms/` — Centralized TMS client, retry/backoff (`tmsRetry.js`), reconciliation (`tmsReconciliation.js`), idempotent write coordinator (`tmsOperations.js`), per-key sliding-window rate limiter (`middleware/rateLimiter.js`).
  - `src/services/ai/` — `languageDetector.js`, `intentClassifier.js`, `outcomeExtractor.js`, `promptBuilder.js`, `llmProvider.js` (Gemini & OpenAI structured JSON), `responseValidator.js`.
  - `src/services/agent/` — Stateful recovery orchestrator (`agentService.js`) & multilingual templates (`agentTemplates.js`).
  - `src/services/jobs/` — Background polling fallback & single deduplicated reminder worker.
  - `src/routes/` — `healthRoutes`, `syncRoutes`, `webhookRoutes`, `chatRoutes`, `opsRoutes`, `evalRoutes` (exact `/api/eval/*` contracts).
  - `scripts/` — `importNdrDataset.js`, `importConversationDataset.js`, `validateDataset.js`, `runEvaluation.js`.
  - `tests/` — Jest + Supertest suite (unit, contract, safety, agent, idempotency).
- **`frontend/`** — React 18, Vite, Tailwind CSS, Axios, React Router, Socket.IO Client
  - Operations Overview & real MongoDB Metrics
  - Filterable NDR Shipments list
  - Shipment Details (chat, TMS write-backs, full timeline, operator-authenticated Takeover/Resume/Reply)
  - Brand Configuration (G2)
  - WhatsApp-style Customer Chat (`/chat/:awb`)

## Documentation

- [Discovery Document (M1)](file:///d:/aciojob/docs/discovery.md)
- [Dataset Report](file:///d:/aciojob/docs/dataset-report.md)
- [Architecture](file:///d:/aciojob/docs/architecture.md)
- [API Design](file:///d:/aciojob/docs/api-design.md)
- [Evaluation Report (300 Conversations)](file:///d:/aciojob/docs/evaluation-report.md)
- [Implementation Summary](file:///d:/aciojob/docs/implementation-summary.md)
- [Setup & Environment Guide](file:///d:/aciojob/docs/setup-and-environment.md)
- [Deployment Guide](file:///d:/aciojob/docs/deployment-guide.md)
- [Final Client Scorecard](file:///d:/aciojob/docs/client-final-scorecard.md)
- [Project Completion Audit](file:///d:/aciojob/docs/project-completion-audit.md)

## Quick Start

```bash
cp backend/.env.example backend/.env   # Add MONGODB_URI, TMS_API_KEY, GEMINI_API_KEY (or OPENAI_API_KEY), OPERATOR_API_KEY
cp frontend/.env.example frontend/.env

npm --prefix backend install
npm --prefix frontend install

# Import pilot pack (once MONGODB_URI is set)
node backend/scripts/importNdrDataset.js
node backend/scripts/importConversationDataset.js

# Test & evaluate
npm --prefix backend test
node backend/scripts/runEvaluation.js        # add --use-llm when LLM key is set
npm --prefix frontend run build

# Run locally
npm --prefix backend run dev
npm --prefix frontend run dev
```
