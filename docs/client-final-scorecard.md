# Dellivery AI — Final Client Scorecard (Original Checklist)

**Last Verified:** 2026-12-25 (Zero-Known-Error Stabilization & Full-Stack Verification)

| Module | Requirement | Verified | Max | Status | Evidence |
|---|---|---:|---:|---|---|
| **M1** | Discovery and scoping | **10** | 10 | `PASS` | [discovery.md](file:///d:/aciojob/docs/discovery.md) (~1.5 pages, stakeholders, manual workflow, RTO/reattempt metrics, scope, risks) |
| **M2** | TMS integration | **14** | 15 | `PASS` | Live sandbox reads, pagination, 401 handling, live HTTP 500 auto-retry, **all 5 live write endpoints verified** (`reattempt`, `address`, `payment-mode`/`PREPAID_PENDING`, `rto`, `opt-out`), idempotency & duplicate prevention. *-1 pt pending live public Render webhook delivery* |
| **M3** | Conversation agent | **19** | 20 | `PASS` | Multilingual (`en`, `hi`, `hinglish`, `ta`), all 5 NDR reasons, IST/Sunday checks, **address overwrite bug fixed + 7 regression tests**, `gemini-3.5-flash-lite` verified live (`9/10` sanity calls), deterministic fallback verified on real `429`/`503`/timeout. *-1 pt pending full 300/300 live LLM run (free-tier quota)* |
| **M4** | TMS write-back & timeline | **15** | 15 | `PASS` | Live E2E `DLVS009FF4B7` verified on **both** TMS (`REATTEMPT_SCHEDULED`, `2026-12-26 morning`) and MongoDB Atlas (`TMSOperation` w/ `idempotencyKey` & `requestHash`, 9 timeline events) |
| **M5** | Operations dashboard | **15** | 15 | `PASS` | `vite build` passed (`2.75s`); **live browser QA verified all 5 routes** (`/`, `/shipments`, `/shipments/DLVS009FF4B7`, `/chat/DLVS009FF4B7`, `/brands`) with **0 console errors, 0 failed network requests (50/50 ok)**, real MongoDB Atlas data (`2,001` NDRs, `10` brands) |
| **M6** | Safety & PII protection | **10** | 10 | `PASS` | Prompt & log PII masking, `select: false` phone/street, no-discount/refund guardrail, `STOP` + Hinglish opt-out, abuse close, `OPERATOR_API_KEY` verified live (`missing→401`, `wrong→401`, `valid→404` non-mutating), `.gitignore` zero-secret audit |
| **G1** | Evaluation (300 convs) & cost | **13** | 15 | `PARTIAL` | Both exact `/api/eval/*` contracts **verified live E2E**; 300/300 offline baseline (`100%` action/lang, `53/55` exact `line1`, `0` overwrites, `11/11` invalid pincodes, `₹1.53`/rescue) + `21/300` live Gemini (`₹1.61`/rescue, stopped by free-tier `429` quota). *-2 pts pending paid/reset-quota 300/300 live LLM run* |
| | **TOTAL** | **96** | **100** | | **Mandatory: 83 / 85 (97.6%) · G1: 13 / 15 (86.7%)** |

## Separate Tracking (Not Mixed Into 100-Point Score)

- **G2 (Per-Brand Configuration):** **`PASS`** (`10` brands verified live on `/brands`, `allowDiscounts: false` policy lock, operator-auth `PUT /api/brands/:brand`).
- **Bonus (Max +30):**
  - Pincode serviceability validation: **`PASS`** (live TMS `/v1/pincodes/{pincode}` wired into `ADDRESS_ISSUE`; `11/11` invalid 5-digit cases rejected).
  - Hindi & Tamil script responses: **`PASS`** (verified in both live `gemini-3.5-flash-lite` sanity test `CONV011`/`CONV026`/`CONV024` and 300-conv offline harness).
  - Outbound voice calls: **`NOT STARTED / DEFERRED`** (requires external voice provider credentials).
