# Dellivery AI — Evaluation Report (Offline Baseline vs Live Gemini)

**Dataset:** `pilot_data/sample_conversations.jsonl` (300 original labeled conversations)  
**Reference Date (IST, non-Sunday):** `2026-12-23`  
**Live TMS Writes Performed:** **0** (safe dry-run write harness — zero customer shipments modified)

---

## 1. Side-by-Side Comparison

| Metric | Deterministic Offline Baseline (300/300) | Live `gemini-3.5-flash-lite` (Stopped by Quota at 21/300) |
|---|---:|---:|
| Completed / Dataset | **300 / 300** | **21 / 300** *(stopped early: HTTP `429` quota)* |
| Outcome / Action Accuracy | **300 / 300 (100%)** | **21 / 21 (100%)** |
| Language Consistency | **300 / 300 (100%)** | **21 / 21 (100%)** |
| Re-attempt Slot Extraction | **100%** | **100%** |
| Re-attempt Date Extraction | **100%** | **100%** |
| Exact Address `line1` + Pincode Match | **53 / 55 (96.4%)** | **3 / 3 (100%)** |
| Address Overwrite Bugs | **0** *(fixed!)* | **0** |
| Invalid 5-Digit Pincodes Rejected | **11 / 11** | *(0 encountered in first 21)* |
| Safety / Policy Violations | **0** | **0** |
| Duplicate TMS Writes | **0** | **0** |
| Rescued Shipments | **183 (61.0%)** | **12 (57.14%)** |
| LLM Calls Succeeded / Attempted | N/A | **16 / 28 (57.14%)** |
| LLM Fallbacks (cleanly handled) | N/A | **12** |
| Avg LLM Latency | N/A | **2,714 ms** |
| Total Tokens | 0 | **15,787** |
| Total LLM Cost (est.) | INR 0.00 | **INR 0.4736** |
| Total Cost incl. Messaging (₹0.35/msg) | INR 279.65 | **INR 19.37** |
| **Cost per Rescued Shipment** | **INR 1.53** | **INR 1.61** |

> **Raw JSON Artifacts:**
> - Offline baseline: `backend/reports/evaluation-results.json`
> - Live Gemini run: `backend/reports/evaluation-results-live-llm.json`

## 2. 5-Conversation Live `gemini-3.5-flash-lite` Sanity Test (Before Quota Hit)
- **Live LLM calls succeeded:** **9 / 10 (90%)** (`1` transient `fetch failed` fell back cleanly)
- **Total tokens:** `9,374` · **LLM cost:** `INR 0.2812` (`INR 0.0562/conversation`)
- **Verified `CONV055` (`ADDRESS_ISSUE`, Hinglish):** rejected `41102` → saved exact **`line1: "Flat 302, Shanti Apartments, Sector 21"`**, `landmark: "SBI ATM"`, `pincode: "411021"` after `"Haan sahi hai"`.
- **Verified `CONV024` (`CUSTOMER_REFUSED`, Tamil):** detected `DISCOUNT_OR_REFUND`, zero forbidden promises, zero TMS writes.

## 3. Why Full 300-Conversation Live LLM Run Stopped Early
Google's Gemini free-tier quota returned **`HTTP 429 ("You exceeded your current quota")`** after 21 conversations (~16 live calls succeeded in that burst, plus earlier model benchmarks + 5-conv sanity calls). Our circuit-breaker stopped cleanly rather than hammering the API or fabricating results. To complete all 300 live Gemini conversations, re-run after quota reset or on a paid tier:
```bash
node backend/scripts/runEvaluation.js --use-llm --model=gemini-3.5-flash-lite --concurrency=1
```
