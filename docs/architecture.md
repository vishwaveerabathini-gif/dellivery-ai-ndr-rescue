# Dellivery AI — Architecture

## 1. Architectural Style: Modular Monolith

Instead of microservices, we use a **clean modular monolith**:
- **Single Node.js + Express + Socket.IO backend** (`server/`) organized into clear feature modules (`tms`, `agent`, `ingestion`, `eval`, `ops`, `chat`, `models`, `jobs`).
- **Single React + Vite + Tailwind frontend** (`client/`) hosting both the **Ops Dashboard** and the **Customer Chat** view.
- **Single MongoDB database** (Atlas in production).

**Why:** Fast to build in 5 days, zero inter-service network latency, trivial deployment (Render + Vercel + Atlas), shared in-process TMS rate limiter (critical for the 30 req/min limit), and easy to reason about in an FDE interview.

## 2. High-Level Diagram

```mermaid
flowchart LR
    TMS["Dellivery TMS Sandbox\n(30 rpm, flaky 5xx)"]
    Webhook["POST /api/webhooks/tms"]
    Poller["Polling & Reminder Worker\n(in-process)"]
    TMSClient["Centralized TMS Client\n(Rate Limiter + Retry + Idempotency)"]
    DB[("MongoDB\n(6 Collections)")]
    Agent["Stateful AI Agent\n(PII Masker + LLM / Fallback + Validators)"]
    API["Express REST + Socket.IO"]
    OpsUI["Ops Dashboard\n(React)"]
    ChatUI["Customer Chat\n(React, WhatsApp-style)"]

    TMS -- "ndr.created" --> Webhook
    TMS <--> TMSClient
    Poller --> TMSClient
    Webhook --> DB
    Poller --> DB
    API <--> DB
    API <--> Agent
    Agent --> TMSClient
    API <--> OpsUI
    API <--> ChatUI
```

## 3. Core Modules (`server/src/`)

- **`config/`**: Environment validation (`env.js`) and MongoDB connection (`db.js`).
- **`models/`**: 6 Mongoose schemas — `Shipment`, `Conversation`, `Message`, `ShipmentTimeline`, `TMSOperation`, `BrandConfig`.
- **`services/tms/`**:
  - `rateLimiter.js` — Sliding-window queue enforcing max 30 requests/minute per API key (actually paced cleanly per key so concurrent eval keys don't block each other unnecessarily while staying strictly under 30 rpm).
  - `tmsClient.js` — Axios wrapper with Bearer auth, 12s timeout, `Retry-After` handling on 429, exponential backoff + jitter on 5xx/timeouts, and structured error mapping.
  - `tmsOperations.js` — Idempotent write coordinator: persists `TMSOperation` with stable deterministic `Idempotency-Key`, executes write, and if the response is lost/timed out/5xx, reconciles by calling `GET /v1/shipments/{awb}` before ever retrying.
- **`services/agent/`**: (Day 2) Language detection (`en`, `hi`, `hinglish`, `ta`), PII masking, LLM provider adapter + deterministic fallback, reason-specific state machine, date/Sunday/pincode validators, safety policy guards (STOP, abuse, off-topic redirect, no-promise).
- **`services/ingestion/`**: Webhook handler (`ndr.created`), paginated open NDR poller, deduplication by `ndr_id`, and active-conversation creation.
- **`jobs/`**: Lightweight in-process `setInterval` scheduler (no Redis needed for single-instance pilot) for fallback polling, uncertain-write recovery, and single customer reminders.
- **`routes/`**: REST endpoints for `/api/webhooks`, `/api/shipments`, `/api/conversations`, `/api/chat`, `/api/metrics`, `/api/eval` (env-gated).

## 4. Uncertain-Write Recovery Flow

```mermaid
flowchart TD
    Start["Agent needs TMS write\n(e.g. reattempt 2026-12-26 morning)"] --> Key["Compute stable Idempotency-Key:\nsha256(awb + action + normalized_params)"]
    Key --> SaveOp["Upsert TMSOperation (status=PENDING)\nin MongoDB"]
    SaveOp --> Post["POST /v1/shipments/{awb}/reattempt\nwith Idempotency-Key header"]
    Post -->|2xx| Done["Mark SUCCEEDED, save timeline"]
    Post -->|4xx non-429| Fail["Mark FAILED, inform agent/ops"]
    Post -->|Timeout / Network / 5xx| Reconcile["GET /v1/shipments/{awb}\nCheck next_attempt / address / payment_mode / status"]
    Reconcile -->|State already reflects write| Done
    Reconcile -->|Not yet applied| Retry["Retry POST with SAME Idempotency-Key\n(exponential backoff)"]
```

## 5. Key Data Integrity Invariants

1. `Shipment.awb` is unique; `Shipment.ndrId` is unique.
2. `Conversation` has a partial unique index on `{ awb: 1 }` where `isActive: true` → impossible to create two active conversations for the same shipment.
3. `TMSOperation.idempotencyKey` is unique → impossible to execute duplicate logical writes.
4. `Conversation.reminderCount` is capped at `1` via atomic conditional update (`findOneAndUpdate` with `{ reminderCount: 0 }`).
5. Once `Shipment.optedOut === true`, all automated outbound messages and reminders are blocked at the service layer.
