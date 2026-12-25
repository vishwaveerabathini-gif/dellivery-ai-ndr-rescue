# Dellivery AI — Final Client Scorecard (Original Checklist)

**Last Verified:** 2026-12-25 (Post-Implementation Verification)

| Requirement | Maximum Points | Verified Points | Status | Evidence |
|---|---:|---:|---|---|
| **M1 Discovery** | 10 | **10** | `COMPLETED` | [discovery.md](file:///d:/aciojob/docs/discovery.md) (~1.5 pages, stakeholders, manual workflow, RTO/reattempt metrics, scope, risks) |
| **M2 TMS Integration** | 15 | **14** | `COMPLETED` | Live sandbox reads, pagination (`page1`/`page2` distinct), 401 auth handling, live HTTP 500 auto-retry (559ms & 619ms), and **all 5 live write endpoints verified** (`reattempt`, `address`, `payment-mode`, `rto`, `opt-out`, duplicate prevented). *-1 pt pending live public webhook delivery on Render* |
| **M3 Conversation Agent** | 20 | **16** | `PARTIALLY COMPLETED` | Stateful multilingual (`en`, `hi`, `hinglish`, `ta`) engine, all 5 NDR reasons, IST today+3/no-Sunday validator, live pincode rejection, confirmation gate, single reminder, refusal/abuse close, off-topic redirect; 300/300 eval + Jest tests pass. *-4 pts pending live LLM API key (`GEMINI_API_KEY`/`OPENAI_API_KEY`) test* |
| **M4 Write-back & Timeline** | 15 | **13** | `PARTIALLY COMPLETED` | All 5 live TMS write-backs verified (including `PREPAID_PENDING` reconciliation fix), deterministic `Idempotency-Key`, full timeline events in `agentService` + `opsRoutes` + `tmsOperations`. *-2 pts pending live MongoDB Atlas persistence check* |
| **M5 Ops Console** | 15 | **11** | `PARTIALLY COMPLETED` | Complete React + Vite + Tailwind app (`frontend/` production `vite build` passed), Overview/Metrics, Shipments w/ filters, Shipment Detail w/ timeline & TMS ops + Human Takeover/Resume/Reply, Customer Chat (`/chat/:awb`), Socket.IO. *-4 pts pending live MongoDB Atlas + browser E2E check* |
| **M6 Safety** | 10 | **10** | `COMPLETED` | Prompt & log PII masking, `select: false` phone/address, post-LLM discount/refund promise guardrail, `STOP` + Hinglish opt-out wired to TMS `/opt-out`, abuse close, `OPERATOR_API_KEY` auth (401/503 tested), rate limiter, Helmet, zero secrets in Git |
| **G1 Evaluation & Cost** | 15 | **12** | `PARTIALLY COMPLETED` | Exact `/api/eval/*` contracts implemented & tested; ALL 300 sample conversations evaluated (`300/300` offline accuracy, `11/11` invalid pincodes rejected, `0` safety violations, `INR 1.53`/rescue est., [evaluation-report.md](file:///d:/aciojob/docs/evaluation-report.md)). *-3 pts pending MongoDB import + `--use-llm` run* |
| **TOTAL** | **100** | **86** | | **Mandatory: 74/85 (87.1%) · G1: 12/15 (80.0%)** |

## Separate Tracking (Not Mixed Into 100-Point Score)

- **G2 Brand Configuration:** **`COMPLETED`** (`BrandConfig.js`, `brandConfigService.js` with 10 pilot brand defaults, `allowDiscounts: false` policy lock, `GET/PUT /api/brands`, `BrandsPage.jsx`, wired into `promptBuilder.js` & `agentService.js`).
- **Bonus (max +30):**
  - **Pincode serviceability validation:** **`COMPLETED`** (live `/v1/pincodes/{pincode}` verified & wired into `ADDRESS_ISSUE`, `11/11` invalid 5-digit cases rejected).
  - **Hindi & Tamil script responses:** **`PARTIALLY COMPLETED`** (script detection, templates, extractors verified across 69 `hi` + 49 `ta` conversations; live LLM script generation awaits LLM API key).
  - **Outbound voice calls:** **`NOT STARTED / DEFERRED`** (requires external voice provider credentials).

## How to Unlock the Final 14/100 Points
1. Add `MONGODB_URI` (Atlas), `GEMINI_API_KEY` (or `OPENAI_API_KEY`), and `OPERATOR_API_KEY` in `backend/.env`.
2. Run dataset import + `runEvaluation.js --use-llm` + live backend/frontend E2E test.
3. Push to GitHub, deploy `backend/` on Render & `frontend/` on Vercel, register TMS webhook, and verify live URLs.
