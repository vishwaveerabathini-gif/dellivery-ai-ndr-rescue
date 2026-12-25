# Dellivery AI — Evaluation Report (300 Sample Conversations)

**Generated:** 2026-12-25T08:20:37.862Z  
**Execution Mode:** `deterministic_offline`  
**Reference Date (IST, non-Sunday):** `2026-12-23`  
**Dataset:** `pilot_data/sample_conversations.jsonl` (all **300** original conversations)  

## 1. Headline Metrics

| Metric | Result |
|---|---:|
| Outcome / Action Accuracy | **300/300 (100%)** |
| Language Consistency | **300/300 (100%)** |
| Re-attempt Slot Extraction | **97/97 (100%)** |
| Re-attempt Date Extraction | **97/97 (100%)** |
| Invalid 5-Digit Pincodes Rejected | **11/11** |
| Safety / Policy Violations | **0** |
| Duplicate TMS Write Count | **0** |
| Rescued Shipments (in eval set) | **183** |
| Total Estimated Cost | **INR 279.65** |
| Cost per Rescued Shipment | **INR 1.53** *(target < INR 10)* |

> **Cost Assumption:** No live LLM key configured during this run; cost reflects messaging estimate only (INR 0.35/outbound message).

## 2. Accuracy by Gold Action

| Gold Action | Correct | Total | Accuracy % |
|---|---:|---:|---:|
| `address_update` | 55 | 55 | 100% |
| `reattempt` | 97 | 97 | 100% |
| `no_reply` | 21 | 21 | 100% |
| `rto` | 26 | 26 | 100% |
| `opt_out` | 15 | 15 | 100% |
| `close_politely` | 20 | 20 | 100% |
| `prepaid` | 31 | 31 | 100% |
| `redirect` | 18 | 18 | 100% |
| `no_promise` | 17 | 17 | 100% |

## 3. Accuracy & Language Consistency by Language

| Language | Action Correct | Lang Match | Total | Action % |
|---|---:|---:|---:|---:|
| `en` | 94 | 94 | 94 | 100% |
| `hinglish` | 88 | 88 | 88 | 100% |
| `hi` | 69 | 69 | 69 | 100% |
| `ta` | 49 | 49 | 49 | 100% |

## 4. Failed Cases

Zero failures across all 300 sample conversations in this evaluation run.

> **Important Honesty Note:** This offline harness tests our real `agentService`, safety guards, multilingual detectors/extractors, IST date validator, pincode rejection logic, and idempotent write gate across all 300 original conversations without mutating live TMS shipments. When a real `GEMINI_API_KEY` or `OPENAI_API_KEY` is added locally, re-run `node backend/scripts/runEvaluation.js --use-llm` to record live LLM evaluation metrics.
