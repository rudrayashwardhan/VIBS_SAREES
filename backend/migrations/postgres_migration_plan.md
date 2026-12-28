# VIBS SAREE — Supabase PostgreSQL Migration Plan

This document is the project reference for migrating **VIBS SAREE** from MongoDB to **Supabase PostgreSQL** while keeping the React 19 frontend, FastAPI routes/JSON contracts, and Admin JWT authentication unchanged, and preparing cleanly for **Supabase Storage** (product photography) and **Cashfree** payments.

**Versioned SQL Migration File**: `backend/migrations/001_initial_vibs_schema.sql`

---

## 1. MongoDB Collection to PostgreSQL Table Mapping

| MongoDB Collection | Existing Fields | Existing FastAPI Operations (`backend/server.py`) | Target PostgreSQL Table(s) |
|---|---|---|---|
| `products` | `id` (UUID), `name`, `weave`, `color`, `occasion`, `price` (int INR), `short_description`, `fabric_story`, `images` (`List[str]`), `featured`, `in_stock`, `created_at` | Startup indexes + seed 8 sarees if empty; `GET /api/products` (filters: `weave`, `occasion`, `color`, `featured`; sort `created_at DESC`; limit 500); `GET /api/products/{id}`; Admin `POST`/`PUT`/`DELETE /api/products`; order price/stock lookup | `public.products`, `public.product_images`, `public.categories` |
| `orders` | `id` (UUID), `razorpay_order_id`, `razorpay_payment_id`, `amount_inr`, `status` (`created\|paid\|failed`), `items` (`List[OrderItem]`), `customer_name`, `customer_email`, `customer_phone`, `created_at` | `POST /api/orders/create` insert; `POST /api/orders/verify` lookup + atomic `status != 'paid'` update; Admin `GET /api/orders` (sort `created_at DESC`; limit 500) | `public.orders`, `public.order_items`, `public.payments`, `public.refunds`, `public.customers`, `public.addresses` |
| `enquiries` | `id` (UUID), `name`, `phone`, `email`, `message`, `product_ids` (`List[str]`), `created_at` | `POST /api/enquiries` insert; Admin `GET /api/enquiries` (sort `created_at DESC`; limit 500) | `public.enquiries`, `public.enquiry_products`, `public.customers` |
| `newsletter` | `email` (unique), `created_at` | `POST /api/newsletter` idempotent upsert (`$setOnInsert`) | `public.newsletter_subscribers` |
| *(Health Check)* | — | `GET /health` and `GET /api/health` (`db.command("ping")`) | `SELECT 1` |

---

## 2. Complete PostgreSQL Schema Explanation

Defined in `backend/migrations/001_initial_vibs_schema.sql` (13 tables in `public`, single idempotent transaction):

### Entity Relationships

```text
categories (1) ──< products (1) ──< product_images
                      │
                      ├──< order_items >── (1) orders (1) ──< payments (1) ──< refunds
                      │                          │                               │
                      │                          └───────────────────────────────┘
                      │                          │
                      │                     customers (1) ──< addresses
                      │                          │
                      └──< enquiry_products >── enquiries
```

### Table-by-Table Breakdown

| Table | Primary Key | Key Columns & Types | Foreign Keys & Constraints | Indexes |
|---|---|---|---|---|
| `public.schema_migrations` | `version TEXT` | `description TEXT`, `applied_at TIMESTAMPTZ` | Tracks applied SQL migration versions. | PK on `version` |
| `public.categories` | `id UUID` | `slug TEXT UNIQUE`, `name TEXT`, `kind TEXT` (`weave\|occasion\|collection`), `description TEXT`, `display_order INTEGER`, `is_active BOOLEAN`, `created_at`, `updated_at` | Non-empty `slug`/`name`, `display_order >= 0`. | Partial index `(kind, display_order ASC) WHERE is_active = TRUE` |
| `public.products` | `id UUID` | `category_id UUID`, `sku TEXT`, `slug TEXT`, `name`, `weave`, `color`, `occasion`, `price_inr NUMERIC(12,2)`, `short_description`, `fabric_story`, `featured BOOLEAN`, `in_stock BOOLEAN`, `stock_quantity INTEGER`, `created_at`, `updated_at` | FK `category_id -> categories(id) ON DELETE SET NULL`; `price_inr >= 0`; `stock_quantity >= 0`; non-empty text checks. | Unique partial on `sku`, `slug`; FK index `category_id`; `created_at DESC`; partial `(created_at DESC) WHERE featured = TRUE`; B-tree on `weave`, `occasion`, `color` |
| `public.product_images` | `id UUID` | `product_id UUID`, `url TEXT`, `storage_path TEXT`, `alt_text TEXT`, `sort_order INTEGER`, `is_primary BOOLEAN`, `created_at` | FK `product_id -> products(id) ON DELETE CASCADE`; `sort_order >= 0`. | `(product_id, sort_order ASC, created_at ASC)`; unique partial `(product_id) WHERE is_primary = TRUE`; unique partial `(storage_path) WHERE storage_path IS NOT NULL` |
| `public.customers` | `id UUID` | `full_name TEXT`, `email TEXT`, `phone TEXT`, `notes TEXT`, `created_at`, `updated_at` | Normalized lowercase `email` check (`email = lower(trim(email))`). | Unique partial `(email) WHERE email IS NOT NULL`; partial `(phone) WHERE phone IS NOT NULL` |
| `public.addresses` | `id UUID` | `customer_id UUID`, `label` (`shipping\|billing\|both`), `recipient_name`, `phone`, `line1`, `line2`, `city`, `state`, `postal_code`, `country` (2-char ISO, default `'IN'`), `is_default BOOLEAN`, `created_at`, `updated_at` | FK `customer_id -> customers(id) ON DELETE CASCADE`. | FK index `customer_id`; unique partial `(customer_id, label) WHERE is_default = TRUE` |
| `public.orders` | `id UUID` | `order_number TEXT UNIQUE`, `customer_id UUID`, `shipping_address_id UUID`, `billing_address_id UUID`, `payment_gateway` (`cashfree\|razorpay\|whatsapp\|manual`), `gateway_order_id TEXT`, `gateway_payment_id TEXT`, `amount_inr NUMERIC(12,2)`, `currency` (`'INR'`), `status` (`created\|pending\|paid\|failed\|cancelled\|partially_refunded\|refunded`), customer snapshots, `shipping_address_snapshot JSONB`, `paid_at`, `created_at`, `updated_at` | FKs with `ON DELETE SET NULL`; `amount_inr >= 0`; trigger `trg_orders_prevent_paid_downgrade`. | Unique partial `(payment_gateway, gateway_order_id) WHERE gateway_order_id IS NOT NULL`; FK indexes on `customer_id`, `shipping_address_id`, `billing_address_id`; `created_at DESC`; `(status, created_at DESC)` |
| `public.order_items` | `id UUID` | `order_id UUID`, `product_id UUID`, `product_name TEXT`, `unit_price_inr NUMERIC(12,2)`, `quantity INTEGER`, `line_total_inr` (`GENERATED ALWAYS AS (unit_price_inr * quantity) STORED`), `created_at` | FK `order_id -> orders(id) ON DELETE CASCADE`; FK `product_id -> products(id) ON DELETE SET NULL` (preserves historical receipts if a product is deleted); `quantity >= 1`; `unit_price_inr >= 0`. | FK indexes on `order_id` and `product_id` |
| `public.payments` | `id UUID` | `order_id UUID`, `gateway` (`cashfree\|razorpay\|manual`), `gateway_order_id TEXT`, `gateway_payment_id TEXT`, `payment_session_id TEXT` (Cashfree), `amount_inr NUMERIC(12,2)`, `currency`, `status` (`initiated\|pending\|captured\|failed\|cancelled`), `payment_method`, `signature_verified BOOLEAN`, `idempotency_key TEXT`, `gateway_payload JSONB`, `failure_reason`, `captured_at`, `created_at`, `updated_at` | FK `order_id -> orders(id) ON DELETE CASCADE`; `amount_inr >= 0`. | FK index `order_id`; `(gateway, gateway_order_id)`; unique partial `(gateway, gateway_payment_id) WHERE gateway_payment_id IS NOT NULL`; unique partial `(idempotency_key) WHERE idempotency_key IS NOT NULL`; `(status, created_at DESC)` |
| `public.refunds` | `id UUID` | `order_id UUID`, `payment_id UUID`, `gateway`, `gateway_refund_id`, `refund_reference TEXT UNIQUE`, `amount_inr NUMERIC(12,2)`, `currency`, `status` (`pending\|processing\|succeeded\|failed\|cancelled`), `reason`, `gateway_payload JSONB`, `processed_at`, `created_at`, `updated_at` | FKs to `orders(id)` and `payments(id)` with `ON DELETE RESTRICT`; `amount_inr > 0`. | FK indexes on `order_id` and `payment_id`; unique partial `(gateway, gateway_refund_id) WHERE gateway_refund_id IS NOT NULL` |
| `public.enquiries` | `id UUID` | `customer_id UUID`, `name`, `phone`, `email`, `message`, `status` (`new\|contacted\|closed`), `created_at`, `updated_at` | FK `customer_id -> customers(id) ON DELETE SET NULL`. | FK index `customer_id`; `created_at DESC` |
| `public.enquiry_products` | `(enquiry_id, product_id)` | Composite PK junction table | FKs to `enquiries(id)` and `products(id)` with `ON DELETE CASCADE`. | Index on `product_id` |
| `public.newsletter_subscribers` | `id UUID` | `email TEXT UNIQUE`, `is_active BOOLEAN`, `source TEXT`, `created_at`, `unsubscribed_at` | `email = lower(trim(email))` enforced at DB level. | Unique constraint on `email`; partial `(created_at DESC) WHERE is_active = TRUE` |

### Key Type & Trigger Choices
- **UUID Primary Keys (`gen_random_uuid()`)**: Matches existing React URLs (`/product/:id`), cart storage, and UUID strings while preventing sequential ID enumeration.
- **Exact Monetary Precision (`NUMERIC(12, 2)`)**: Prevents floating-point rounding bugs and supports Cashfree decimal INR amounts, GST, and partial refunds while serializing cleanly as integer INR for existing endpoints.
- **Timezone-Aware Timestamps (`TIMESTAMPTZ`)**: Consistent UTC storage across all tables, with `updated_at` maintained by `public.set_updated_at()`.
- **Database-Level Paid-Order Immutability**: Trigger `trg_orders_prevent_paid_downgrade` blocks any status transition from `paid`/`partially_refunded`/`refunded` back to `created`/`pending`/`failed`/`cancelled`.

---

## 3. API Endpoint Compatibility

Every existing route in `backend/server.py` keeps its exact path, authentication dependency, status codes, and JSON schema:

| Method & Path | Auth | PostgreSQL Behavior (`backend/db/postgres.py`) | JSON Compatibility |
|---|---|---|---|
| `GET /health`, `GET /api/health` | Public | Runs `SELECT 1` via pooled connection (`503` on failure) | `{"status": "ok", "database": "connected"}` |
| `GET /api/` | Public | Unchanged | `{"message": "VIBS Saree API", "whatsapp": ...}` |
| `GET /api/config` | Public | Unchanged | `{"whatsapp": ..., "razorpay_key_id": ..., "razorpay_enabled": ...}` |
| `POST /api/admin/login` | Public (5/min rate limit) | Existing HS256 JWT issuance unchanged | `{"token": "<jwt>"}` |
| `GET /api/products` | Public | Single query with `LEFT JOIN product_images` + `array_agg` (zero N+1 queries); supports `weave`, `occasion`, `color`, `featured` | `List[Product]` (`id` str, `price` int, `images` `List[str]`, `created_at` ISO-8601 UTC) |
| `GET /api/products/{id}` | Public | Validates UUID in Python first (`404` on invalid UUID, never `500`) | `Product` or `404` |
| `POST /api/products` | Admin JWT | Single transaction: inserts `products` + ordered `product_images` | `Product` |
| `PUT /api/products/{id}` | Admin JWT | Single transaction: updates allowlisted columns; replaces `product_images` when `images` provided | `Product` or `400`/`404` |
| `DELETE /api/products/{id}` | Admin JWT | Deletes `products` row (`CASCADE` cleans `product_images`/`enquiry_products`) | `{"deleted": true}` or `404` |
| `POST /api/orders/create` | Public (10/min rate limit) | 3-step short-transaction flow: (1) lock products `ORDER BY id ASC FOR UPDATE`, validate existence + `in_stock` + `stock_quantity >= total_qty` + server-side price, insert `orders` + `order_items`, commit; (2) call gateway outside DB TX via `run_in_threadpool`; (3) attach `gateway_order_id` + insert `payments` (or mark `failed` on gateway error) | `{"order_id", "amount_paise", "currency", "key_id", "receipt"}` |
| `POST /api/orders/verify` | Public (20/min rate limit) | Looks up order (`404` if missing), verifies signature outside TX, then locks order `FOR UPDATE` in short TX; never downgrades already-paid orders; records `payments` audit row | `{"status": "paid"}` or `400`/`404`/`503` |
| `GET /api/orders` | Admin JWT | Single query with `LEFT JOIN order_items` + `json_agg`; maps `gateway_order_id` -> `razorpay_order_id`, `gateway_payment_id` -> `razorpay_payment_id` | `List[OrderRecord]` (fully compatible with `AdminDashboard.jsx`) |
| `POST /api/enquiries` | Public (10/min rate limit) | Single transaction: upserts customer (when email/phone present), inserts `enquiries`, links existing product UUIDs in `enquiry_products` | `Enquiry` |
| `GET /api/enquiries` | Admin JWT | Single query aggregating `enquiry_products.product_id` into `product_ids` | `List[Enquiry]` |
| `POST /api/newsletter` | Public (10/min rate limit) | Normalizes `email.strip().lower()`; `INSERT ... ON CONFLICT (email) DO NOTHING` | `{"subscribed": true}` |

---

## 4. Database Connection Configuration (`psycopg[binary,pool]`)

Implemented in `backend/db/postgres.py` using `psycopg_pool.AsyncConnectionPool`:

### Selecting the Right Supabase Connection Mode
Obtain your connection string from **Supabase Dashboard → Connect → Connection String**:

| Backend Hosting Environment | Recommended Supabase Mode | Port | Notes |
|---|---|---|---|
| Persistent FastAPI on IPv4-only PaaS (Render, Railway, Fly standard) | **Shared Pooler — Session Mode** (`aws-0-<region>.pooler.supabase.com`) | `5432` | IPv4-reachable on all plans; ideal for 1–2 Uvicorn workers. |
| Multi-worker / high-concurrency / serverless FastAPI | **Shared Pooler — Transaction Mode** (`aws-0-<region>.pooler.supabase.com`) | `6543` | Scales across many workers; requires prepared statements disabled (already enabled in `postgres.py`). |
| Persistent backend on IPv6 (or with Supabase IPv4 add-on) | **Direct Connection** (`db.<project-ref>.supabase.co`) | `5432` | Direct Postgres without pooler hop. |

### Connection String & Pool Hardening
Set `DATABASE_URL` strictly in your host environment variables or local gitignored `backend/.env` (URL-encode special characters in the password such as `@`, `#`, `%`, `/`):

```env
DATABASE_URL=postgresql://postgres.<project-ref>:<URL_ENCODED_DB_PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

Built-in safeguards in `backend/db/postgres.py`:
- **Automatic TLS**: `normalize_postgres_dsn()` appends `sslmode=require` automatically for any non-localhost host if omitted.
- **Bounded Connection Pool**: `min_size=2`, `max_size=10`, acquire `timeout=5.0s`, opened cleanly inside FastAPI `lifespan` and closed on shutdown.
- **Supavisor Compatibility**: `prepare_threshold=None` disables client-side prepared statements so both Session Mode (`:5432`) and Transaction Mode (`:6543`) work without `DuplicatePreparedStatement` errors.
- **Fail-Fast Timeouts**: `connect_timeout=5`, `statement_timeout=10000` (10s), and `idle_in_transaction_session_timeout=15000` (15s).
- **Multi-Worker-Safe Seeding**: Startup seeding acquires `pg_advisory_xact_lock(hashtext('vibs_seed_products'))` so concurrent workers cannot insert duplicate seed products.

---

## 5. Supabase Storage Configuration (`product-images`)

Provisioned in Section 15 of `backend/migrations/001_initial_vibs_schema.sql`:

- **Bucket ID & Name**: `product-images`
- **Visibility**: `public = TRUE` (allows React storefront to render product photographs directly from Supabase CDN URLs: `https://<project-ref>.supabase.co/storage/v1/object/public/product-images/<path>`).
- **Hard Server-Side Limits**:
  - `file_size_limit`: `10485760` bytes (**10 MB** max per image).
  - `allowed_mime_types`: `['image/jpeg', 'image/png', 'image/webp', 'image/avif']` (rejects SVG/HTML/JS/executable uploads at the Storage API layer).
- **Upload & Delete Trust Model** *(planned for next phase)*:
  - Because admin authentication uses FastAPI Admin JWT (not Supabase Auth), the browser never holds a Supabase write credential.
  - All admin uploads, replacements, and deletions will flow through FastAPI admin-protected endpoints using a server-only Supabase secret key (`SUPABASE_SECRET_KEY`), storing both the CDN `url` and bucket `storage_path` in `public.product_images`.

---

## 6. Security and Row-Level Security (RLS) Design

- **Full Public-Schema Lockdown**:
  - `ENABLE ROW LEVEL SECURITY` is enabled on all 13 `public` tables.
  - `REVOKE ALL ON TABLE ... FROM anon, authenticated` revokes all direct PostgREST Data API access.
  - Because all storefront and admin requests flow exclusively through FastAPI, the Supabase publishable/anon key cannot read PII (`customers`, `addresses`, `orders`, `payments`, `refunds`, `enquiries`, `newsletter_subscribers`) or modify catalog tables.
- **Hardened Trigger Functions**:
  - Both `public.set_updated_at()` and `public.prevent_paid_order_downgrade()` use `SECURITY INVOKER` and `SET search_path = ''`, and execute privileges are revoked from `PUBLIC`, `anon`, and `authenticated`.
- **Storage Policy Hardening (`storage.objects`)**:
  - **No `INSERT`, `UPDATE`, or `DELETE` policies** for `anon` or `authenticated` — direct client uploads, overwrites, and deletions are blocked by default.
  - **No blanket `SELECT` policy** on `storage.objects` for `anon` or `authenticated` — public buckets serve known object URLs directly without granting bucket-wide directory listing/enumeration.
  - Existing RLS on `storage.objects` is managed by Supabase (we intentionally avoid `ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY` to prevent ownership error `42501`).

---

## 7. Migration and Rollback Procedure

### Step-by-Step Execution
1. **Run SQL Migration in Supabase**:
   - Open Supabase Dashboard → **SQL Editor** → **New query**.
   - Paste the complete contents of `backend/migrations/001_initial_vibs_schema.sql` and click **Run**.
2. **Verify Schema & Advisors** (run SQL checks in Section 8 below, then inspect **Database → Advisors** in Supabase Dashboard).
3. **Stage A — Dual-Backend Live Verification (Current State)**:
   - Both `PostgresRepository` (`DATABASE_URL`) and `MongoRepository` (`MONGO_URL`) coexist in `backend/server.py`.
   - Test locally and in staging with `DATABASE_URL` set (and `MONGO_URL` blank). On first boot with `SEED_ON_STARTUP=true`, FastAPI automatically seeds the 8 sample sarees into `public.products` and `public.product_images`.
4. **Stage B — Remove MongoDB (Only After Live Verification & Explicit Approval)**:
   - Remove `backend/db/mongo.py` and the `MONGO_URL` fallback path in `backend/server.py`.
   - Remove `motor`, `pymongo`, and `dnspython` from `backend/requirements.txt`.
   - Update `README.md` for PostgreSQL-only deployment.

### Rollback Procedure
- **Instant Application Rollback (During Stage A)**:
  - Unset `DATABASE_URL` and restore `MONGO_URL` (or redeploy the previous release) — FastAPI immediately reverts to `MongoRepository` with zero frontend changes.
- **Clean Pre-Launch Schema Reset (Before Real Production Data Only)**:
  - If resetting an empty/test Supabase database prior to go-live:
    ```sql
    DROP TABLE IF EXISTS
      public.enquiry_products,
      public.enquiries,
      public.refunds,
      public.payments,
      public.order_items,
      public.orders,
      public.addresses,
      public.customers,
      public.product_images,
      public.products,
      public.categories,
      public.newsletter_subscribers,
      public.schema_migrations
    CASCADE;
    DROP FUNCTION IF EXISTS public.set_updated_at() CASCADE;
    DROP FUNCTION IF EXISTS public.prevent_paid_order_downgrade() CASCADE;
    ```
  - **After live production orders exist**: Never drop tables; roll forward with a new versioned migration (`002_...sql`) and use Supabase automated Point-in-Time Recovery / daily backups if emergency restoration is needed.

---

## 8. Live Testing Checklist

### A. Supabase SQL Editor Verification
Run immediately after executing `backend/migrations/001_initial_vibs_schema.sql`:

```sql
-- 1. Confirm all 13 public tables exist with RLS enabled (rowsecurity = true)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Confirm zero unindexed foreign keys (should return 0 rows)
SELECT conrelid::regclass AS table_name, a.attname AS fk_column
FROM pg_constraint c
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
WHERE c.contype = 'f'
  AND NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indrelid = c.conrelid AND a.attnum = ANY(i.indkey)
  );

-- 3. Confirm product-images bucket config (public=true, 10MB, 4 image MIME types)
SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'product-images';

-- 4. Confirm migration version recorded
SELECT * FROM public.schema_migrations;
```

- [ ] All 13 tables present with `rowsecurity = true`.
- [ ] Zero unindexed foreign keys returned.
- [ ] `product-images` bucket shows `public = true`, `file_size_limit = 10485760`, and image MIME types.
- [ ] **Database → Advisors** reports zero RLS or `function_search_path_mutable` security warnings.

### B. Automated Backend Test Verification
Run locally (never paste credentials into chat or commit `.env`):

```bash
# 1. Run all unit & contract tests (MongoDB + PostgreSQL)
backend/.venv/bin/pytest backend/tests/ -v

# 2. Run opt-in live smoke test against your Supabase PostgreSQL instance
TEST_DATABASE_URL="<your-supabase-connection-string>" \
  backend/.venv/bin/pytest backend/tests/test_postgres_server.py -k live -v
```

- [ ] All unit/contract tests pass (`19 passed`).
- [ ] Live Supabase smoke test passes (`GET /api/health` -> `200`, `GET /api/products` -> `200`).

### C. End-to-End Local Application Smoke Test (Against Supabase)
Start FastAPI with `DATABASE_URL`, `ADMIN_USER`, `ADMIN_PASSWORD`, `ADMIN_JWT_SECRET`, and `CORS_ORIGINS=http://localhost:3000` in your local `backend/.env` (with `MONGO_URL` blank), and start React with `REACT_APP_BACKEND_URL=http://localhost:8000`:

- [ ] `GET /api/health` returns `{"status": "ok", "database": "connected"}`.
- [ ] First boot seeds exactly 8 sarees into `public.products` and their ordered photos into `public.product_images`; restarting the server does **not** create duplicates.
- [ ] Home page renders 4 featured sarees; `/shop` renders all 8 sarees with working weave/color/occasion filters.
- [ ] `/product/:id` loads gallery thumbnails, fabric story, and related sarees; invalid UUID returns a graceful 404 screen (not a `500`).
- [ ] Footer newsletter signup stores lowercase email in `public.newsletter_subscribers` and succeeds idempotently on duplicate submission.
- [ ] `/admin/login` issues a valid JWT, rejects wrong credentials (`401`), and rate-limits after 5 attempts/minute (`429`).
- [ ] Admin Dashboard can create, edit (including image URL updates), and delete a test saree, and read Enquiries and Orders tabs.
- [ ] Confirm Supabase Data API lockdown: an unauthenticated request to `https://<project-ref>.supabase.co/rest/v1/orders` with the publishable/anon key is denied (no rows returned / `401`/`403`).
- [ ] Once live tests pass and real catalog data is added, set `SEED_ON_STARTUP=false` for production.
