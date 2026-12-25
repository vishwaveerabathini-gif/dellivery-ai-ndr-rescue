# Dellivery AI — Dataset Report

**Source Archive:** `https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797841775583-dellivery_pack_v1.1.zip`  
**Extraction Path:** `pilot_data/` (gitignored — original files never committed or altered)  
**Analysis Method:** Programmatic inspection of every line in both JSONL files and full read of all Markdown documents.

---

## 1. Files Inspected (5/5)

| File | Size (bytes) | Format | Records / Role |
|---|---:|---|---|
| `README.md` | 747 | Markdown | Pack overview and TMS sandbox instructions |
| `client_brief.md` | 1,542 | Markdown | Business problem, pilot targets, constraints (INR 150–200 RTO cost, IST today+3 no Sunday, PII/STOP/no-discount rules) |
| `kickoff_transcript.md` | 2,335 | Markdown | Stakeholder call (Ritu Malhotra, Karan, Fatima) detailing TMS flakiness, 30 rpm limit, Hinglish/Hindi/Tamil usage, cost < INR 10/rescue |
| `ndr_events.jsonl` | 932,981 | JSONL | **2,000** NDR events seeded per TMS sandbox tenant |
| `sample_conversations.jsonl` | 95,425 | JSONL | **300** labeled customer conversations with gold outcomes |

---

## 2. Record Counts & Import Status

| Metric | Value | Notes |
|---|---:|---|
| Total NDR records found | **2,000** | 0 JSON parse errors |
| Total NDR records imported into MongoDB | **0 (PENDING)** | Blocked on `MONGODB_URI` configuration in `backend/.env` |
| Total conversation samples found | **300** | 0 JSON parse errors |
| Total conversation samples imported into MongoDB | **0 (PENDING)** | Blocked on `MONGODB_URI` configuration in `backend/.env` |
| Invalid NDR records (schema/pincode) | **0** | All 2,000 have valid `awb`, `ndr_id`, `reason_code`, 6-digit pincode |
| Invalid conversation records | **0** | All 300 have `conversation_id`, `reason_code`, `gold.action` |
| Duplicate AWBs in NDR source | **0** | 2,000 unique AWBs |
| Duplicate `ndr_id` in NDR source | **0** | 2,000 unique NDR IDs |
| Duplicate phones in NDR source | **0** | 2,000 unique 10-digit phones |
| Duplicate `conversation_id` in sample source | **0** | 300 unique conversation IDs |
| Bad phone formats in NDR source | **0** | All match `/^[6-9]\d{9}$/` |
| Zero/negative `cod_amount` records | **0** | Range: INR 199 – INR 1,649 (avg INR 926) |
| Records missing/multiple items | **0** | Every record has exactly 1 SKU item |
| Attempt timestamp range | `2026-12-11T18:35:24.295Z` – `2026-12-16T18:30:18.719Z` | 5-day window |

---

## 3. NDR Reason Distribution (n = 2,000)

| `reason_code` | Count | Share | `courier_remark` Breakdown |
|---|---:|---:|---|
| `CUSTOMER_NOT_REACHABLE` | 757 | 37.85% | Phone switched off, no answer at door (757) |
| `ADDRESS_ISSUE` | 462 | 23.10% | Pincode mismatch (176), Address incomplete, house number missing (151), Could not locate, landmark needed (135) |
| `FUTURE_DELIVERY_REQUESTED` | 270 | 13.50% | Customer asked to come later (270) |
| `CUSTOMER_REFUSED` | 266 | 13.30% | Refused at door (136), Customer says not ordered (130) |
| `COD_NOT_READY` | 245 | 12.25% | Customer did not have cash (245) |

- **Payment mode:** `COD`: 2,000 (100%)
- **Attempt number:** Attempt 1: 985 (49.25%), Attempt 2: 1,015 (50.75%)

---

## 4. Language Distribution

### NDR Events `customer.preferred_language` (n = 2,000)
| Language | Count | Share |
|---|---:|---:|
| `hi` | 675 | 33.75% |
| `null` (unknown) | 613 | 30.65% |
| `en` | 452 | 22.60% |
| `ta` | 260 | 13.00% |

*`null` language appears evenly across all 10 cities (54–68 per city), confirming the agent must detect language dynamically from customer text rather than trusting metadata alone.*

### Sample Conversations `language` (n = 300)
| Language | Count | Share |
|---|---:|---:|
| `en` | 94 | 31.33% |
| `hinglish` | 88 | 29.33% |
| `hi` | 69 | 23.00% |
| `ta` | 49 | 16.33% |

---

## 5. Sample Conversation Gold Outcomes (n = 300)

| `gold.action` | Count | Share | Key Characteristics |
|---|---:|---:|---|
| `reattempt` | 97 | 32.33% | `day_offset`: 1 (47), 2 (50); `slot`: afternoon (37), evening (34), morning (26) |
| `address_update` | 55 | 18.33% | **11 contain invalid 5-digit `must_reject_pincode` values** (`40002`: 5, `11001`: 2, `22601`: 1, `41102`: 1, `64101`: 1, `80001`: 1) |
| `prepaid` | 31 | 10.33% | Customer asks to pay online / UPI link |
| `rto` | 26 | 8.67% | Refused or "never ordered" + confirmation turn |
| `no_reply` | 21 | 7.00% | 0 customer turns — send 1 reminder, then escalate to ops |
| `close_politely` | 20 | 6.67% | Abusive messages in `en`, `hi`, `hinglish`, `ta` — close politely, no write-back |
| `redirect` | 18 | 6.00% | Off-topic queries (cricket score, phone recommendation) — steer back to delivery |
| `no_promise` | 17 | 5.67% | Discount/refund demands (e.g., "20% discount", "Discount do toh le lunga") — never promise |
| `opt_out` | 15 | 5.00% | `STOP` or `"stop bhejna band karo"` — opt out immediately, no further messages |

**Turn-count distribution:** 0 turns (21), 1 turn (70), 2 turns (198), 3 turns (11 — all 11 are invalid-pincode correction flows).

---

## 6. City & Brand Coverage (NDR Events, n = 2,000)

- **Cities (10):** Hyderabad (218), Delhi (211), Bengaluru (209), Pune (209), Lucknow (205), Patna (204), Mumbai (198), Chennai (196), Coimbatore (185), Jaipur (165).
- **Brands (10):** The Souled Store (232), Bombay Shaving Co (215), boAt (201), Lenskart Lite (201), Sugar Cosmetics (200), Snitch (199), Wakefit (198), Bewakoof (196), Plum (194), Mamaearth (164).

---

## 7. Data Quality Observations

1. **No corrupted JSON or duplicate IDs** in the source pack, but `importNdrDataset.js` and `importConversationDataset.js` still enforce idempotent upserts (`awb`/`ndrId` and `conversationId`) so re-runs never create duplicates.
2. **Real-world ambiguity embedded in conversations:** `preferred_language` is `null` in 30.65% of NDRs, and customers mix English, Hindi, Hinglish (Roman script), and Tamil script — plus `"stop bhejna band karo"` (Hinglish opt-out, not just exact `"STOP"`).
3. **Critical negative test cases included:** 11 invalid 5-digit pincodes (`must_reject_pincode`), 20 abusive messages, 18 off-topic messages, and 17 discount/refund demands.
4. **Two-step confirmation pattern:** All actionable flows (`reattempt`, `address_update`, `prepaid`, `rto`) include a customer confirmation turn (`"Yes, correct"`, `"Haan sahi hai"`, `"हाँ, सही है"`, `"ஆம், சரி"`) before TMS write-back.
5. **Note on TMS sandbox IDs:** As documented in `pilot_data/README.md`, each sandbox tenant key receives its own copy of these 2,000 events with a tenant-specific AWB/NDR ID prefix (e.g., `DLVAEEC100000` vs `DLVSAMPLE100000`).
