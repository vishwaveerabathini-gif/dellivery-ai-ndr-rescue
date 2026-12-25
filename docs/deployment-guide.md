# Dellivery AI — Deployment Guide (Ready-to-Deploy Configs)

> **Status:** Deployment configs (`render.yaml`, `frontend/vercel.json`) are created and production frontend builds cleanly (`vite build`). Cloud deployment itself is **not yet executed** because GitHub remote, Render, Vercel, and MongoDB Atlas credentials are not connected in this environment.

## 1. Repository & Secrets Check
1. Create a public GitHub repository and push:
   ```bash
   git remote add origin https://github.com/<your-username>/dellivery-ai.git
   git push -u origin master
   ```
2. Confirm `backend/.env`, `frontend/.env`, and `pilot_data/` are NOT on GitHub (already excluded by `.gitignore`).

## 2. Database — MongoDB Atlas
1. Create a free **M0** cluster (`ap-south-1` Mumbai).
2. Add database user + allow `0.0.0.0/0` in Network Access.
3. Copy URI into `MONGODB_URI` (include `/dellivery_ai` database name).
4. Run dataset import scripts once from your terminal:
   ```bash
   node backend/scripts/importNdrDataset.js
   node backend/scripts/importConversationDataset.js
   node backend/scripts/validateDataset.js --check-db
   ```

## 3. Backend — Render (uses [render.yaml](file:///d:/aciojob/render.yaml))
1. Render Dashboard → **New Web Service** (or Blueprint from `render.yaml`) → connect your GitHub repo.
2. Root Directory: `backend`, Build: `npm install`, Start: `npm start`, Health Check: `/api/health`.
3. Set secret environment variables in Render dashboard: `MONGODB_URI`, `TMS_API_KEY`, `GEMINI_API_KEY` (or `OPENAI_API_KEY`), `OPERATOR_API_KEY`, `FRONTEND_URL` (your Vercel URL).
4. Set `ENABLE_EVAL_ENDPOINTS=true` for evaluation deployment and `ENABLE_BACKGROUND_POLLER=true`.

## 4. Frontend — Vercel (uses [vercel.json](file:///d:/aciojob/frontend/vercel.json))
1. Vercel Dashboard → **Add New Project** → import repo.
2. Root Directory: `frontend`, Framework: `Vite`, Build: `npm run build`, Output: `dist`.
3. Set `VITE_API_URL=https://<your-render-service>.onrender.com`.

## 5. Post-Deploy Live Verification Checklist
- `GET https://<render>/api/health` → `db: "connected"`, `tmsConfigured: true`, `llmConfigured: true`.
- Open `https://<vercel>/` → Overview loads real MongoDB counts (not zeros/errors).
- Test `/chat/<awb>` end-to-end and verify TMS write-back + timeline appear on `/shipments/<awb>`.
- Test `POST https://<render>/api/eval/conversations` and `/:id/messages` with a fresh `POST /v1/sandbox/ndr` AWB.
- Register TMS webhook: `POST https://d2fx6o52qv8n2b.cloudfront.net/v1/webhooks {"url":"https://<render>/api/webhooks/tms"}`.
