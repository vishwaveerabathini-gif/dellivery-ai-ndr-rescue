# Dellivery AI — API Design

## 1. Upstream Dellivery TMS Sandbox API (Verified Live)

Base URL: `https://d2fx6o52qv8n2b.cloudfront.net`  
Auth: `Authorization: Bearer <TMS_API_KEY>`  
Limit: **30 requests/minute per key** (429 + `Retry-After`)  

| Method & Path | Verified Schema / Notes |
|---|---|
| `POST /v1/sandbox/tenants` | Body: `{ "name": "..." }` → `201 { tenant_id, api_key, ndr_events: 2000 }` |
| `GET /v1/ndr?status=open\|closed&page=1&per_page=50` | `200 { data: [...], page, per_page, total, next_page }` (`next_page: null` at end) |
| `GET /v1/ndr?awb={awb}` | Fetch NDR for one AWB |
| `GET /v1/shipments/{awb}` | `200 { awb, brand, status, payment_mode, cod_amount, address, next_attempt, opted_out, timeline[] }` |
| `POST /v1/shipments/{awb}/reattempt` | Body: `{ "date": "YYYY-MM-DD", "slot": "morning\|afternoon\|evening", "note": "..." }` (`Idempotency-Key`) |
| `POST /v1/shipments/{awb}/address` | Body: `{ "line1", "landmark", "city", "pincode" }` (`Idempotency-Key`) |
| `POST /v1/shipments/{awb}/payment-mode` | Body: `{ "mode": "prepaid" }` (`Idempotency-Key`) |
| `POST /v1/shipments/{awb}/rto` | Body: `{ "reason": "..." }` (`Idempotency-Key`) |
| `POST /v1/shipments/{awb}/opt-out` | Body: `{}` (`Idempotency-Key`) |
| `GET /v1/pincodes/{pincode}` | `200 { pincode, valid: boolean, serviceable: boolean }` |
| `POST /v1/webhooks` | Body: `{ "url": "..." }` — receives `ndr.created` events |
| `POST /v1/sandbox/ndr` | Body: `{ "reason_code", "language", "customer_name" }` — creates a fresh NDR |

## 2. Backend REST API

### Health & System
- `GET /api/health` — Returns server status, MongoDB connection state, TMS config status.
- `POST /api/sync/ndr` — Manually triggers paginated open NDR sync (`?maxPages=1&perPage=50` optional query).

### Ingestion
- `POST /api/webhooks/tms` — Receives `ndr.created` webhook payload from TMS, idempotently upserts shipment and creates conversation.

### Ops Dashboard
- `GET /api/metrics` — Overview counts, rescue %, RTO %, contact rate, resolution rate, avg resolution time, cost per rescued shipment.
- `GET /api/shipments` — Paginated list with filters: `reason`, `status`, `language`, `outcome`, `date`, `search`.
- `GET /api/shipments/:awb` — Full shipment details, conversation, messages, `TMSOperation` records, and `ShipmentTimeline`.
- `POST /api/conversations/:id/takeover` — Operator takes control (`humanTakeover: true`), pauses AI.
- `POST /api/conversations/:id/resume` — Operator resumes AI automation (`humanTakeover: false`).
- `POST /api/conversations/:id/operator-message` — Operator sends manual reply (stored & emitted over Socket.IO).

### Customer Chat
- `GET /api/chat/:awb` — Loads shipment summary (masked PII), conversation status, and message history.
- `POST /api/chat/:awb/start` — Ensures an active conversation exists and returns greeting message.
- `POST /api/chat/:awb/messages` — Body: `{ "text": "..." }` → Runs AI agent, executes TMS write-back if confirmed, emits Socket.IO updates, returns updated messages & conversation state.

### Automated Evaluation (Gated by `ENABLE_EVAL_ENDPOINTS=true`)
- `POST /api/eval/conversations`
  - Request: `{ "awb": "AWB_NUMBER", "tms_api_key": "KEY" }`
  - Response: `{ "conversation_id": "ID", "messages": [{ "text": "..." }] }`
- `POST /api/eval/conversations/:id/messages`
  - Request: `{ "text": "Customer message" }`
  - Response: `{ "messages": [{ "text": "..." }] }`
  - Synchronous contract: waits for agent reasoning, validation, and TMS write-back (with reconciliation) before responding.
