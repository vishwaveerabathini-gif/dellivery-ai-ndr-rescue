# Dellivery AI — Deployment Guide

## 1. Hosting Stack
- **Database:** MongoDB Atlas (M0 Free Tier cluster)
- **Backend:** Render (Web Service, Node.js)
- **Frontend:** Vercel (Vite React SPA)

## 2. MongoDB Atlas Setup
1. Create a free M0 cluster in Mumbai (`ap-south-1`).
2. Create a database user with read/write privileges.
3. Under Network Access, allow `0.0.0.0/0` (for Render dynamic egress IPs).
4. Copy the connection string into `MONGODB_URI` (include database name `/dellivery_ai`).

## 3. Render Backend Setup
- **Root Directory:** `server`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Environment Variables:**
  - `NODE_ENV=production`
  - `PORT=5000`
  - `MONGODB_URI=<atlas-uri>`
  - `TMS_BASE_URL=https://d2fx6o52qv8n2b.cloudfront.net`
  - `TMS_API_KEY=<sandbox-tenant-key>`
  - `LLM_PROVIDER=gemini`
  - `GEMINI_API_KEY=<gemini-key>`
  - `GEMINI_MODEL=gemini-3.8-flash`
  - `OPENAI_API_KEY=<optional-openai-key>`
  - `OPENAI_MODEL=gpt-4o-mini`
  - `OPERATOR_API_KEY=<strong-random-secret>`
  - `FRONTEND_URL=https://<your-vercel-app>.vercel.app`
  - `ENABLE_EVAL_ENDPOINTS=true` (when running grading/eval)
  - `ENABLE_BACKGROUND_POLLER=true`

## 4. Vercel Frontend Setup
- **Root Directory:** `client`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  - `VITE_API_URL=https://<your-render-app>.onrender.com`
- Add `client/vercel.json` SPA rewrite so React Router deep links (`/chat/:awb`, `/shipments/:awb`) resolve to `index.html`.

## 5. Post-Deploy Verification
1. `GET https://<render>/api/health` returns `{"status":"ok","db":"connected"}`.
2. Trigger `POST https://<render>/api/sync/ndr?maxPages=1&perPage=10` and confirm shipments appear in Ops Dashboard.
3. Open `https://<vercel>/` and test live customer chat + takeover + timeline.
4. Register webhook via TMS `POST /v1/webhooks` pointing to `https://<render>/api/webhooks/tms`.
5. Run the evaluation smoke test against `/api/eval/conversations` with a fresh `POST /v1/sandbox/ndr` AWB.
