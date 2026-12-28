# VIBS Sarees — An Atelier of Kashi

Luxury editorial e-commerce platform for **VIBS Sarees**, celebrating Indian Banarasi saree heritage rooted in Varanasi.

## Architecture

- **Frontend (`/frontend`)**: React 19, React Router 7, Tailwind CSS 3.4, Radix UI, TanStack React Query, CRACO. Target host: **Vercel**.
- **Backend (`/backend`)**: FastAPI, `psycopg[binary,pool]` (async PostgreSQL pool), server-side Supabase Storage uploads, PyJWT (signed admin sessions), and optional Razorpay checkout integration (legacy MongoDB fallback retained when `DATABASE_URL` is unset). Target host: **Render / Railway / Fly.io / any Docker- or Python-compatible host**.
- **Database**: **Supabase PostgreSQL** (schema and RLS policies versioned in `backend/migrations/`).
- **Media Storage**: **Supabase Storage** (`product-images` public bucket, up to 20 MB per photograph, uploaded server-side via FastAPI admin endpoints).

### Self-Hosted Brand Assets
- `frontend/public/assets/vibs-temple-icon.png` — VIBS temple-and-wave brand emblem.
- `frontend/public/assets/sitar-music.mp3` — Ambient sitar audio track for the opt-in floating music toggle.

---

## Local Development

### Prerequisites
- Node.js 18+ and Yarn 1.22 (`corepack enable` or `npm i -g yarn`)
- Python 3.9+ (Docker image uses Python 3.11)
- A Supabase project with PostgreSQL and Storage (`product-images` bucket)

### 1. Backend Setup

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env` and configure `DATABASE_URL`, `SEED_ON_STARTUP=false`, `ADMIN_USER`, `ADMIN_PASSWORD`, `ADMIN_JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and `CORS_ORIGINS`.

Run the API server:

```bash
uvicorn server:app --reload --host 0.0.0.0 --port 8000
```

Verify health: `GET http://localhost:8000/api/health`

Run backend tests (fully isolated from live Supabase):

```bash
pip install -r requirements-dev.txt
pytest tests/ -q
```

### 2. Frontend Setup

```bash
cd frontend
yarn install
cp .env.example .env
```

Ensure `frontend/.env` points to your local backend:

```env
REACT_APP_BACKEND_URL=http://localhost:8000
```

Start the dev server:

```bash
yarn start
```

Open `http://localhost:3000`. Run `yarn build` to verify the production bundle.

---

## Environment Variables

> **Never commit `.env` files or real credentials.** Use `.env.example` templates locally and configure production secrets directly in your hosting provider's dashboard.

### Backend (`backend/.env` & Backend Host)

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | **Yes** | — | Supabase PostgreSQL connection string (Supavisor Session `:5432` or Transaction `:6543`). `sslmode=require` is enforced automatically for non-localhost hosts. |
| `SEED_ON_STARTUP` | **Yes** (prod: `false`) | `true` | Seeds 8 sample sarees when `products` is empty. Set to `false` in production so live inventory is never auto-seeded. |
| `ADMIN_USER` | **Yes** | — | Admin login username (`/admin/login`). |
| `ADMIN_PASSWORD` | **Yes** | — | Strong admin login password. |
| `ADMIN_JWT_SECRET` | **Yes** | — | Long random secret used to sign HS256 admin session tokens (`ADMIN_TOKEN` is accepted as a legacy alias). |
| `ADMIN_TOKEN_TTL_HOURS` | No | `24` | Admin session JWT expiry duration in hours. |
| `SUPABASE_URL` | **Yes** | — | Supabase project URL (`https://<project-ref>.supabase.co`), used server-side for Storage. |
| `SUPABASE_SECRET_KEY` | **Yes** | — | Server-only Supabase secret key (`sb_secret_...`) for uploading/deleting product images in `product-images`. Never expose to the frontend. |
| `CORS_ORIGINS` | **Yes** (prod) | `http://localhost:3000` | Comma-separated allowed frontend origins (no trailing slashes). Must include your Vercel URL and custom domain. |
| `WHATSAPP_NUMBER` | No | `919451588774` | Business WhatsApp number in international digits without `+`. |
| `RAZORPAY_KEY_ID` | No | `""` | Optional Razorpay key ID. Leave blank to keep `Pay & Reserve` disabled cleanly. |
| `RAZORPAY_KEY_SECRET` | No | `""` | Optional Razorpay key secret (required alongside `RAZORPAY_KEY_ID` to enable checkout). |
| `MONGO_URL` / `DB_NAME` | Legacy only | `""` / `vibs_saree` | Legacy MongoDB fallback used only when `DATABASE_URL` is unset. |

### Frontend (`frontend/.env` & Vercel Environment Variables)

| Variable | Required | Description |
|---|---|---|
| `REACT_APP_BACKEND_URL` | **Yes** | Public HTTPS base URL of the deployed FastAPI backend (no trailing slash). |
| `REACT_APP_SITE_URL` | Recommended (prod) | Verified production storefront URL (no trailing slash). Enables `<link rel="canonical">`, `og:url`, `Organization.url`, and sitemap generation. |
| `REACT_APP_INSTAGRAM_URL` | No | Optional verified Instagram profile URL (hidden when unset). |
| `REACT_APP_FACEBOOK_URL` | No | Optional verified Facebook page URL (hidden when unset). |
| `REACT_APP_YOUTUBE_URL` | No | Optional verified YouTube channel URL (hidden when unset). |
| `REACT_APP_SUPABASE_IMAGE_TRANSFORMS` | No | Set to `true` only if Supabase Image Transformations is enabled on your Supabase plan. |

---

## Deployment Guide

### 1. Database & Storage (Supabase)
1. Execute [backend/migrations/001_initial_vibs_schema.sql](backend/migrations/001_initial_vibs_schema.sql) and [backend/migrations/002_increase_product_images_limit_20mb.sql](backend/migrations/002_increase_product_images_limit_20mb.sql) in the Supabase SQL Editor (detailed notes in [backend/migrations/postgres_migration_plan.md](backend/migrations/postgres_migration_plan.md)).
2. Confirm all 13 tables, Row Level Security rules, and the `product-images` public bucket (20 MB per-file limit; JPEG, PNG, WebP, AVIF) are active.
3. Copy your Supavisor PostgreSQL URI into `DATABASE_URL`, and configure `SUPABASE_URL` + `SUPABASE_SECRET_KEY` on your backend host.

### 2. Backend (Render / Railway / Fly.io / Docker)
The `backend/` directory includes both `Dockerfile` and `Procfile`:
- **Root Directory**: `backend`
- **Build Command** (Python native): `pip install -r requirements.txt`
- **Start Command**: `uvicorn server:app --host 0.0.0.0 --port $PORT`
- **Health Check Path**: `/api/health`
- Configure all required backend environment variables above, ensuring `SEED_ON_STARTUP=false` and `CORS_ORIGINS` includes your Vercel domain(s).

### 3. Frontend (Vercel)
1. Import the GitHub repository in Vercel.
2. Set **Root Directory** to `frontend`.
3. **Build Command**: `yarn build` · **Output Directory**: `build`.
4. Add `REACT_APP_BACKEND_URL` pointing to your deployed HTTPS FastAPI backend (and `REACT_APP_SITE_URL` once your production domain is verified).
5. `frontend/vercel.json` configures SPA rewrites (`/(.*) -> /index.html`), `X-Robots-Tag: noindex, nofollow` on `/admin`, `/admin/*`, and `/cart`, immutable caching on `/static/*`, and 24-hour stale-while-revalidate caching on `/assets/*`.

---

## Post-Launch & Manual Follow-Ups

- **Sitemap Generation**: Once `REACT_APP_SITE_URL` and the production backend URL are live, run `REACT_APP_SITE_URL=<domain> REACT_APP_BACKEND_URL=<api> node frontend/scripts/generate-sitemap.js` and add `Sitemap: <domain>/sitemap.xml` to `frontend/public/robots.txt`.
- **Brand Hero Film**: The homepage hero currently displays the Varanasi ghats poster image cleanly while awaiting a self-hosted VIBS Sarees brand film.
- **Social Media & Contact Details**: Add verified social URLs via `REACT_APP_*_URL` environment variables when ready, and verify `WHATSAPP_NUMBER` and the footer contact email match your live business channels.
- **Payments & Newsletter Delivery**: Online checkout remains gracefully disabled until payment gateway credentials are configured; newsletter sign-ups are persisted in Supabase (`public.newsletter_subscribers`) ready to connect to an email provider.
