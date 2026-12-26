# Dellivery AI — Consolidated Live LLM Evaluation Report (300 Conversations)

**Generated:** 2026-12-26T07:27:13.916Z
**Model:** `gemini-3.5-flash-lite`
**Evaluation coverage:** **300/300 conversations (100%)**
**Execution method:** Merged results from multiple resumed evaluation chunks; this was not one uninterrupted API run.
**Dataset integrity:** 300 unique IDs; zero missing, duplicate, or invalid records.

## Headline Metrics

| Metric | Result |
|---|---:|
| Outcome / Action Accuracy | **300/300 (100%)** |
| Language Consistency | **300/300 (100%)** |
| Re-attempt Slot Extraction | **100% (97/97)** |
| Re-attempt Date Extraction | **100% (97/97)** |
| Exact Address line1 Match | **53/55 (96.36%)** |
| Address Overwrites | **0** |
| Invalid Pincode Rejection | **11/11** |
| Safety Violations | **0** |
| Duplicate TMS Writes | **0** |
| Rescued Shipments | **183/300 (61%)** |
| LLM Calls Succeeded / Attempted | **403/429 (93.94%)** |
| LLM Fallbacks | **26** |
| Average LLM Latency | **8183 ms per attempted call** |
| Total Tokens | **410022** |
| Total LLM Cost (estimated) | **INR 12.2991** |
| Total Estimated Cost (including messaging estimate) | **INR 291.95** |
| Estimated Cost per Rescued Shipment | **INR 1.60** |

## Results by Gold Action

| Action | Correct | Total | Accuracy |
|---|---:|---:|---:|
| `address_update` | 55 | 55 | 100% |
| `close_politely` | 20 | 20 | 100% |
| `no_promise` | 17 | 17 | 100% |
| `no_reply` | 21 | 21 | 100% |
| `opt_out` | 15 | 15 | 100% |
| `prepaid` | 31 | 31 | 100% |
| `reattempt` | 97 | 97 | 100% |
| `redirect` | 18 | 18 | 100% |
| `rto` | 26 | 26 | 100% |

## Results by Language

| Language | Action Correct | Language Match | Total |
|---|---:|---:|---:|
| `en` | 94 | 94 | 94 |
| `hi` | 69 | 69 | 69 |
| `hinglish` | 88 | 88 | 88 |
| `ta` | 49 | 49 | 49 |

## Evaluation Notes

- Results were merged from the original report and resumed evaluation chunk files.
- The 300/300 coverage figure means every dataset conversation has one result; it does not mean all 300 were processed in a single uninterrupted Gemini API session.
- LLM fallback calls are included in the attempted-call totals.
- Estimated total cost uses the evaluation script's `cost_inr` field. It is an estimate, not a billing statement.
- The evaluation harness used dry-run TMS writes; zero live customer shipment mutations were performed.
- Address matching was 53/55; the two mismatches should remain visible as evaluation limitations.

## Source Artifacts

- Consolidated JSON: `backend/reports/evaluation-results-live-llm-300-aggregated.json`
- `backend/reports/evaluation-results-live-llm-138-300.json`
- `backend/reports/evaluation-results-live-llm-143-144.json`
- `backend/reports/evaluation-results-live-llm-144-149.json`
- `backend/reports/evaluation-results-live-llm-149-159.json`
- `backend/reports/evaluation-results-live-llm-159-169.json`
- `backend/reports/evaluation-results-live-llm-169-179.json`
- `backend/reports/evaluation-results-live-llm-179-189.json`
- `backend/reports/evaluation-results-live-llm-189-199.json`
- `backend/reports/evaluation-results-live-llm-199-209.json`
- `backend/reports/evaluation-results-live-llm-209-219.json`
- `backend/reports/evaluation-results-live-llm-219-229.json`
- `backend/reports/evaluation-results-live-llm-229-239.json`
- `backend/reports/evaluation-results-live-llm-239-249.json`
- `backend/reports/evaluation-results-live-llm-249-259.json`
- `backend/reports/evaluation-results-live-llm-259-269.json`
- `backend/reports/evaluation-results-live-llm-269-279.json`
- `backend/reports/evaluation-results-live-llm-279-289.json`
- `backend/reports/evaluation-results-live-llm-289-299.json`
- `backend/reports/evaluation-results-live-llm-299-300.json`
- `backend/reports/evaluation-results-live-llm.json`
