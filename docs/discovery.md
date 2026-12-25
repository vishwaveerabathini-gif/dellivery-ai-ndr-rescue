# Dellivery AI — Discovery Document

**Project:** Intelligent NDR Recovery & Delivery Rescue Agent  
**Sponsor:** Ritu Malhotra, Head of Last-Mile Operations, Dellivery  
**Pilot Scope:** 5-day MVP build → 4-week pilot with 10 D2C brands  

---

## 1. Users & Stakeholders

| Stakeholder | Role | Primary Need |
|---|---|---|
| **End Customers** | COD shipment recipients (English, Hindi, Hinglish, Tamil) | Fast, respectful chat in their language to fix a delivery slot, address, or payment mode without spam |
| **NDR Desk Agents (40, Gurugram)** | Handle escalations, silent customers, angry callers | Single screen showing chat history, shipment timeline, AI actions, and one-click takeover/resume |
| **Fatima (NDR Desk Lead)** | Supervises desk quality & SLAs | Clean escalation queue, zero abusive arguments, strict house-number/landmark/pincode capture |
| **Ritu Malhotra (Ops Head)** | Owns RTO rate & unit economics | RTO reduction, re-attempt success rate, median time to resolve, cost per rescued shipment (< INR 10) |
| **Karan (TMS Engineer)** | Owns legacy TMS stability | <= 30 req/min rate compliance, retry on 5xx, mandatory `Idempotency-Key` on writes, no double-bookings |
| **Legal & Brand Partners** | Compliance & brand reputation (Wakefit, boAt, Plum, etc.) | Zero raw phone/address PII sent to third-party LLM logs, immediate `STOP` opt-out, zero discount/refund promises |

## 2. Existing Manual Workflow

1. Courier marks a COD shipment failed on attempt 1 or 2 (`reason_code` logged in TMS).
2. Gurugram's 40-person NDR desk exports NDR lists into a spreadsheet.
3. Agents manually phone customers during working hours, reaching only **~35%**.
4. By the time a customer answers, couriers have often already initiated RTO.
5. Agents manually update the TMS without consistent validation or idempotency, occasionally creating duplicate reschedules or off-policy promises (e.g., offering unauthorized 10% discounts).

## 3. Business Problems (Pilot Data Baseline)

From `client_brief.md` and inspection of the 2,000 pilot NDR events:

- **~18%** of COD shipments fail on first delivery attempt.
- **~31%** RTO rate on pilot brands; each RTO costs **INR 150–200** in two-way freight.
- **65%** of NDR customers are never reached in time by phone.
- **Failure breakdown (n = 2,000):**
  - `CUSTOMER_NOT_REACHABLE`: 757 (37.85%) — phone switched off / no answer
  - `ADDRESS_ISSUE`: 462 (23.10%) — missing house number (151), landmark needed (135), pincode mismatch (176)
  - `FUTURE_DELIVERY_REQUESTED`: 270 (13.50%) — customer asked to come later
  - `CUSTOMER_REFUSED`: 266 (13.30%) — refused at door (136), claims not ordered (130)
  - `COD_NOT_READY`: 245 (12.25%) — customer did not have cash
- **Language mix:** 613 events (30.65%) have `preferred_language: null`; 675 `hi`, 452 `en`, 260 `ta`. Real replies in the 300 sample conversations skew heavily toward `en` (94), `hinglish` (88), `hi` (69), and `ta` (49).
- **Order value:** COD amounts range from INR 199 to INR 1,649 (avg INR 926), across 10 cities and 10 brands.

## 4. Scope & Non-Scope

**In Scope (5-Day Pilot MVP):**
- Automated NDR ingestion: TMS webhook (`ndr.created`) + paginated polling fallback (`per_page=50`).
- Rate-limited (<= 30 req/min), retry-capable, idempotent TMS API client with uncertain-write reconciliation.
- Multilingual stateful AI agent (`en`, `hi`, `hinglish`, `ta`) with deterministic fallback when no LLM key is set.
- Guardrails: PII masking before LLM calls, `STOP` opt-out, polite close on abuse, redirect off-topic queries, zero discount/refund promises, Sunday & date-window checks, pincode serviceability check, explicit customer confirmation before TMS write.
- Single reminder on no reply, then hand over to ops (`HUMAN_TAKEOVER`).
- WhatsApp-style customer chat UI + React Ops Dashboard (Overview, Shipments, Conversation Details, Human Takeover, Metrics).
- Exact automated evaluation endpoints (`/api/eval/conversations`) and 300-conversation harness.

**Out of Scope:**
- Real WhatsApp Business / Meta Cloud API provider integration (simulated via web chat UI).
- Payment gateway checkout UI (switching to prepaid delegates link sending to TMS).
- Carrier routing optimization, multi-region microservices, or RBAC/SSO enterprise auth.

## 5. Success Metrics (4-Week Pilot)

| Metric | Baseline | Target |
|---|---|---|
| Contact latency | Hours / next day | **< 30 minutes** from NDR |
| Contact rate | ~35% | **>= 80%** |
| RTO rate (pilot brands) | 31% | **< 24%** |
| Re-attempt success rate | — | **> 70%** |
| Median time to resolve | — | **< 2 hours** |
| Cost per rescued shipment | — | **< INR 10** |
| Duplicate re-attempt writes | > 0% | **0%** |
| Policy / PII / STOP violations | > 0% | **0** |

## 6. Risks & Mitigation

| Risk | Impact | Mitigation |
|---|---|---|
| TMS drops response after successful write | Duplicate courier run + penalty | Stable deterministic `Idempotency-Key` persisted in MongoDB; on timeout/uncertain error, read `GET /v1/shipments/{awb}` to reconcile before retrying |
| TMS 429 (30 req/min) or 5xx outages | Lost updates or stalled ingestion | Centralized token-bucket/sliding-window queue (<= 25–30 rpm), honor `Retry-After`, exponential backoff with jitter |
| Webhook drops events | Missed NDRs | Scheduled paginated polling (`status=open`) deduplicated by unique `ndr_id` |
| Customer PII sent to LLM logs | Legal violation | Mask phone numbers, full addresses, and names to safe placeholders before calling LLM; never log keys/PII |
| LLM hallucinates discounts or bad dates | Brand penalties / failed runs | Strict system prompt + post-generation guardrail regex/policy filter + deterministic server-side date/pincode validators |
| Prompt/LLM downtime | Unresponsive agent | Replaceable AI adapter with deterministic multilingual rule-based fallback |

## 7. Pilot Assumptions

- All dates and Sunday checks are evaluated in **IST (`Asia/Kolkata`)**; re-attempts allowed **today to +3 days**.
- Each active shipment has at most **one active conversation** (enforced via unique MongoDB partial index).
- `POST /v1/shipments/{awb}/payment-mode` triggers the TMS/brand payment link; the agent never collects card/UPI details.
- Evaluation endpoints are gated behind `ENABLE_EVAL_ENDPOINTS=true` and accept a per-request `tms_api_key` so automated graders run cleanly against isolated tenants.
- Cost per rescued shipment is calculated as `(LLM API cost + messaging estimate INR 0.35/msg) / rescued count`, configurable in `BrandConfig`.
