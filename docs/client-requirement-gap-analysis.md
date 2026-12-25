# Dellivery AI — Client Requirement Gap Analysis

**Comparison Baseline:** Original Client Evaluation Checklist (M1–M6 = 85 pts, G1 = 15 pts, G2, Bonus up to +30)  
**Workspace Audited:** `d:\aciojob` (commit `cfb1053`)  
**Environment Check (secrets never printed):**
- `TMS_API_KEY`: **Configured** (live read verified)
- `MONGODB_URI`: **Local default only** (`mongodb://127.0.0.1:27017/dellivery_ai` — **no local MongoDB service running; Atlas URI not configured**)
- `GEMINI_API_KEY` / `OPENAI_API_KEY`: **Not configured** (`llmConfigured: false`)
- `OPERATOR_API_KEY`: **Not configured**
- Git remote / Vercel / Render deployment: **Not configured**

> **Rule:** Features are marked `VERIFIED` only when fully implemented, executed, and backed by test evidence — never because a file or model exists.

---

## 1. Mandatory Requirements (85 Points)

| Requirement | Client Points | Existing Status | Evidence | Missing Work | Action |
|---|---:|---|---|---|---|
| **M1. Discovery and Scoping** (`docs/discovery.md`, ≤ 2 pages, users, manual process, success metrics incl. RTO & reattempt success, scope/non-scope, risks) | 10 | **VERIFIED** | [discovery.md](file:///d:/aciojob/docs/discovery.md) is 90 lines (~1.5 pages) covering all 6 stakeholder groups, manual Gurugram spreadsheet workflow, baseline stats from the 2,000 pilot NDRs, scope/non-scope, RTO rate (`31% -> <24%`), re-attempt success (`>70%`), risks, and IST/pilot assumptions | None | Keep unchanged |
| **M2. TMS Integration** (actual TMS API, retry, exponential backoff, rate limiting, pagination, idempotent write-backs, no duplicate reschedules) | 15 | **PARTIAL** | Modular client in `backend/src/services/tms/` (`tmsClient.js`, `tmsRetry.js`, `tmsReconciliation.js`, `tmsOperations.js`) + `middleware/rateLimiter.js`. 13/13 Jest unit tests pass (429 `Retry-After`, 5xx backoff, timeout reconciliation, non-retryable 400, rate limiter, duplicate skip). **Live read tested** against `https://d2fx6o52qv8n2b.cloudfront.net` including auto-retry of a real HTTP 500 on `/v1/pincodes/41102` | (1) Live sandbox integration test of write endpoints (`reattempt`, `address`, `payment-mode`, `rto`, `opt-out`) + webhook (`POST /v1/webhooks` & `POST /api/webhooks/tms`). (2) Background fallback poller job. (3) Live MongoDB persistence test of `TMSOperation` | Keep existing TMS client; add webhook route + background poller + run live sandbox integration tests once DB/approval confirmed |
| **M3. Conversation Agent** (reason-specific flows, `en`/`hi`/`hinglish`/`ta`, slot/address/landmark/pincode, prepaid, confirmation, 1 reminder, polite close on refusal/abuse) | 20 | **MISSING** | Only `Conversation.js` and `Message.js` models + `EvaluationConversation.js` dataset exist | Entire `backend/src/services/ai/` (`llmProvider.js`, `promptBuilder.js`, `languageDetector.js`, `intentClassifier.js`, `outcomeExtractor.js`, `responseValidator.js`), stateful `agentService.js`, IST date/Sunday validator, live pincode validator call, single-reminder job, chat REST routes, and exact `/api/eval/*` routes | Implement modular AI agent + validators + reminders + chat & eval routes; wire real Gemini/OpenAI key once provided (with deterministic fallback only for outage/unit tests) |
| **M4. Write-back and Timeline** (`reattempt`, `address_update`, `rto` update TMS; per-shipment timeline records every important event) | 15 | **PARTIAL** | `executeIdempotentWrite` in `tmsOperations.js` supports all 5 TMS writes, SHA-256 `requestHash`, deterministic `Idempotency-Key`, reconciliation, and creates `TMS_*_SUCCEEDED/FAILED/UNCERTAIN` timeline entries. `ShipmentTimeline.js` model exists | (1) Agent-to-TMS write-back orchestration (waiting for customer confirmation before calling TMS, confirming to customer only *after* verification). (2) Timeline events for conversation started, customer messages, AI responses, reminders, confirmation, human takeover, final outcome. (3) Live MongoDB + TMS verification of lost-response recovery | Reuse `executeIdempotentWrite`; add timeline logging hooks in `agentService.js`, reminder worker, and takeover routes; add integration test |
| **M5. Ops Console** (live shipment list, filters, conversation view, human takeover, contacted/resolved/rescued %/time-to-resolve metrics) | 15 | **MISSING** | `frontend/` only contains `.env.example`. Socket.IO server initialized in `backend/src/server.js`, no ops/chat REST routes or React UI yet | Backend routes (`/api/shipments`, `/api/conversations/:id/takeover|resume|operator-message`, `/api/chat/:awb/*`, `/api/metrics` using real MongoDB aggregation). Full React + Vite + Tailwind app in `frontend/` (Overview, Shipments w/ filters, Conversation Details w/ timeline & TMS ops, Human Takeover, Metrics, WhatsApp-style Customer Chat) | Build backend ops/chat/metrics APIs + React Vite Tailwind frontend wired to real MongoDB and Socket.IO |
| **M6. Safety** (PII masking in LLM prompts & logs, no refund/discount promises, STOP opt-out) | 10 | **PARTIAL** | `piiMasker.js` masks phones/emails/addresses, `logger.js` redacts secrets & PII keys, Mongoose hides `phone`/`address.line1` (`select: false`), `.gitignore` excludes `.env`, unit tests verify masking/redaction | (1) Prompt injection & PII masking wired into `promptBuilder.js`. (2) Post-LLM output guardrail blocking refund/discount/free-delivery promises. (3) Immediate `STOP` & Hinglish opt-out (`"stop bhejna band karo"`) triggering TMS `/opt-out` and blocking all automated replies/reminders. (4) Abusive message polite close. (5) `OPERATOR_API_KEY` middleware protecting operator actions + chat access scoping | Implement safety layer inside `responseValidator.js`, `agentService.js`, and `middleware/operatorAuth.js`; add automated safety tests |

---

## 2. Good-to-Have & Bonus Requirements

| Requirement | Client Points | Existing Status | Evidence | Missing Work | Action |
|---|---:|---|---|---|---|
| **G1. Evaluation & Cost** (eval harness for all 300 sample conversations, outcome accuracy, cost per rescued shipment) | 15 | **PARTIAL** | All 300 sample conversations validated on disk ([dataset-report.md](file:///d:/aciojob/docs/dataset-report.md)); `EvaluationConversation.js` and `importConversationDataset.js` ready | (1) MongoDB import of all 2,000 NDRs & 300 eval conversations (**BLOCKED** on `MONGODB_URI`). (2) Eval harness script processing all 300 conversations -> `backend/reports/evaluation-results.json` & `docs/evaluation-report.md`. (3) Actual LLM usage & cost-per-rescued-shipment calculation. (4) Exact `/api/eval/conversations` & `/api/eval/conversations/:id/messages` routes | Build eval routes & harness script; execute once MongoDB + LLM key are configured |
| **G2. Brand Configuration** (tone, allowed actions, supported languages, brand-specific instructions) | Separately tracked | **PARTIAL** | [BrandConfig.js](file:///d:/aciojob/backend/src/models/BrandConfig.js) has `allowPrepaidSwitch`, `allowDiscounts: false`, `costPerMessageInr`, `costPerLlmCallInr`, `maxRescheduleDaysAhead`, `defaultLanguage` | Missing `tone`, `supportedLanguages[]`, `allowedActions[]`, `customInstructions`, seed defaults for the 10 pilot brands, and prompt injection of brand config in `promptBuilder.js` | Extend `BrandConfig.js` minimally + add brand config lookup/defaults in `promptBuilder.js` |
| **Bonus 1. Pincode Serviceability Validation** | Bonus (pool ≤ 30) | **PARTIAL** | `tmsClient.checkPincode()` live-verified against `/v1/pincodes/560038` and `/v1/pincodes/41102` (even recovered from a real HTTP 500) | Not yet wired into `ADDRESS_ISSUE` conversation flow to reject the 11 invalid 5-digit `must_reject_pincode` cases and unserved pincodes before confirming | Wire `tmsClient.checkPincode()` into `agentService.js` |
| **Bonus 2. Hindi & Tamil Script Responses** | Bonus (pool ≤ 30) | **MISSING** | Pilot dataset audited (69 `hi`, 49 `ta`, 88 `hinglish`, 94 `en`) | Real LLM prompt + response validation + script verification across all 49 Tamil & 69 Hindi sample conversations | Deliver as part of M3 |
| **Bonus 3. Outbound Voice Calls** | Bonus (pool ≤ 30) | **MISSING / DEFERRED** | None | Not prioritized until M1–M6 (85 pts) + G1 (15 pts) are verified; requires external voice provider credentials | Defer per prompt rule |

---

## 3. Dataset Status Audit

| Dataset Asset | Source Count | On-Disk Validated | MongoDB Imported | Status |
|---|---:|---:|---:|---|
| `pilot_data/ndr_events.jsonl` | 2,000 | 2,000 (0 dupes, 0 invalid) | **0** | **BLOCKED** (`MONGODB_URI` points to local default; no local MongoDB running) |
| `pilot_data/sample_conversations.jsonl` | 300 | 300 (0 dupes, 0 invalid) | **0** | **BLOCKED** (`MONGODB_URI` not pointing to running DB) |
| `pilot_data/client_brief.md` | 1 | Read & reflected in `discovery.md` | N/A | **VERIFIED** |
| `pilot_data/kickoff_transcript.md` | 1 | Read & reflected in `discovery.md` | N/A | **VERIFIED** |

---

## 4. Highest-Priority Missing Work (Exact Implementation Order)

1. **M3 + M6 (Core AI Agent & Safety — 30 pts potential):** Build `backend/src/services/ai/*` (`llmProvider.js`, `promptBuilder.js`, `languageDetector.js`, `intentClassifier.js`, `outcomeExtractor.js`, `responseValidator.js`), `agentService.js`, `dateValidator.js` (IST today+3, no Sunday), `operatorAuth.js`, and wire Bonus 1 (`checkPincode`), STOP opt-out, abuse polite close, no-discount/refund guard, off-topic redirect, and G2 (`BrandConfig` tone/languages/allowed actions).
2. **M4 + M2 Gaps (Write-back, Timeline, Webhooks, Reminders, Eval Endpoints):** Add `webhookRoutes.js`, `reminderJob.js` (strictly 1 reminder, skip opted-out & human-taken-over), `chatRoutes.js`, `opsRoutes.js` (real MongoDB metrics + takeover/resume/operator message + full timeline), and exact `/api/eval/conversations` + `/api/eval/conversations/:id/messages`.
3. **M5 (Frontend — 15 pts):** Build clean, minimal React + Vite + Tailwind app in `frontend/` (Ops Overview & Metrics, Shipments table w/ filters, Conversation Details w/ timeline & TMS ops + Human Takeover/Resume, and WhatsApp-style Customer Chat).
4. **External Blockers to Unlock Verification & G1 (15 pts):**
   - Configure **MongoDB Atlas** URI in `backend/.env` → run `importNdrDataset.js`, `importConversationDataset.js`, `validateDataset.js --check-db`.
   - Configure **`GEMINI_API_KEY` or `OPENAI_API_KEY`** + **`OPERATOR_API_KEY`** in `backend/.env` → run live LLM auth test + 300-conversation eval harness (`backend/reports/evaluation-results.json`, `docs/evaluation-report.md`).
   - Run live TMS sandbox write-back & lost-response integration tests on test AWBs.
   - Push to GitHub, deploy backend on Render & frontend on Vercel, and verify live URLs.
