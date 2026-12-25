# Dellivery AI — Intelligent NDR Recovery & Delivery Rescue Agent

Production-style modular monolith built with the MERN stack to detect failed Cash-on-Delivery (NDR) shipments from the Dellivery TMS, hold multilingual customer recovery conversations (`en`, `hi`, `hinglish`, `ta`), validate inputs & safety rules, execute idempotent TMS write-backs, and give Gurugram's ops desk full visibility with human takeover.

## Folder Structure

```text
dellivery-ai/
├── docs/
│   ├── discovery.md       # Business problem, stakeholders, baseline metrics, risks
│   ├── architecture.md    # Modular monolith diagram, uncertain-write recovery, invariants
│   ├── api-design.md      # Verified TMS API + backend REST + eval contracts
│   └── deployment.md      # Render + Vercel + MongoDB Atlas deployment guide
├── server/                # Node.js + Express + Mongoose + Socket.IO backend
│   ├── .env.example
│   ├── src/
│   │   ├── config/        # env & MongoDB connection
│   │   ├── models/        # Shipment, Conversation, Message, ShipmentTimeline, TMSOperation, BrandConfig
│   │   ├── services/
│   │   │   ├── tms/       # Sliding-window rate limiter, retry client, idempotent write coordinator
│   │   │   └── ingestion/ # NDR event deduplication & paginated sync
│   │   ├── routes/        # health & sync routes (more added Day 2–4)
│   │   ├── scripts/       # CLI utilities (syncNdr.js)
│   │   └── utils/         # Redacting logger & PII masker
│   └── tests/             # Jest + Supertest test suite
└── client/                # React + Vite + Tailwind Ops Dashboard & Customer Chat (Day 3–4)
```

## Day 1 Quick Start

```bash
cd server
cp .env.example .env
# Add MONGODB_URI and TMS_API_KEY
npm install
npm test
npm run sync:ndr -- 1 50
npm run dev
```

## Progress

- [x] **Day 1:** Pilot pack discovery, live TMS schema verification, docs, modular monolith scaffold, 6 Mongoose models, rate-limited & idempotent TMS client, NDR ingestion service, Jest tests.
- [ ] **Day 2:** Stateful multilingual AI agent (`en`, `hi`, `hinglish`, `ta`), LLM adapter + deterministic fallback, validators, safety rules.
- [ ] **Day 3:** Agent ↔ TMS write-back wiring, timeline sync, WhatsApp-style customer chat UI.
- [ ] **Day 4:** Ops dashboard, filters, metrics, human takeover, webhook + polling + single reminders.
- [ ] **Day 5:** Eval endpoints + 300-conversation harness, deployment, README & interview prep.
