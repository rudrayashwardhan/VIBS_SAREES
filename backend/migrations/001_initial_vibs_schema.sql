-- ============================================================================
-- VIBS SAREE — PostgreSQL Initial Schema & Supabase Storage Migration
-- Version: 001_initial_vibs_schema
-- Target:  Supabase PostgreSQL 15+
-- Notes:
--   * Idempotent DDL (safe to re-run in Supabase SQL Editor).
--   * Preserves all existing FastAPI API contracts and UUID identifiers.
--   * Designed for FastAPI server-side access + Cashfree payments + Supabase Storage.
--   * Enables Row Level Security (RLS) on all public tables and revokes direct
--     anon/authenticated Data API privileges so all traffic flows through FastAPI.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Schema Migration Tracking
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version     TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- ----------------------------------------------------------------------------
-- 2. Trigger Functions (SECURITY INVOKER + fixed empty search_path)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_paid_order_downgrade()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status IN ('paid', 'partially_refunded', 'refunded')
     AND NEW.status IN ('created', 'pending', 'failed', 'cancelled') THEN
    RAISE EXCEPTION 'Cannot downgrade order % from status % to %', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_paid_order_downgrade() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Categories
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          TEXT NOT NULL,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'collection',
  description   TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT categories_slug_key UNIQUE (slug),
  CONSTRAINT categories_slug_nonempty CHECK (char_length(trim(slug)) > 0),
  CONSTRAINT categories_name_nonempty CHECK (char_length(trim(name)) > 0),
  CONSTRAINT categories_kind_check CHECK (kind IN ('weave', 'occasion', 'collection')),
  CONSTRAINT categories_display_order_nonneg CHECK (display_order >= 0)
);

CREATE INDEX IF NOT EXISTS categories_kind_active_order_idx
  ON public.categories (kind, display_order ASC)
  WHERE is_active = TRUE;

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Products
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id       UUID NULL REFERENCES public.categories(id) ON DELETE SET NULL,
  sku               TEXT NULL,
  slug              TEXT NULL,
  name              TEXT NOT NULL,
  weave             TEXT NOT NULL,
  color             TEXT NOT NULL,
  occasion          TEXT NOT NULL,
  price_inr         NUMERIC(12, 2) NOT NULL,
  short_description TEXT NOT NULL DEFAULT '',
  fabric_story      TEXT NOT NULL DEFAULT '',
  featured          BOOLEAN NOT NULL DEFAULT FALSE,
  in_stock          BOOLEAN NOT NULL DEFAULT TRUE,
  stock_quantity    INTEGER NOT NULL DEFAULT 1,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT products_name_nonempty CHECK (char_length(trim(name)) > 0),
  CONSTRAINT products_weave_nonempty CHECK (char_length(trim(weave)) > 0),
  CONSTRAINT products_color_nonempty CHECK (char_length(trim(color)) > 0),
  CONSTRAINT products_occasion_nonempty CHECK (char_length(trim(occasion)) > 0),
  CONSTRAINT products_price_nonneg CHECK (price_inr >= 0),
  CONSTRAINT products_stock_qty_nonneg CHECK (stock_quantity >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS products_sku_uidx
  ON public.products (sku)
  WHERE sku IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS products_slug_uidx
  ON public.products (slug)
  WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS products_category_id_idx
  ON public.products (category_id);

CREATE INDEX IF NOT EXISTS products_created_at_idx
  ON public.products (created_at DESC);

CREATE INDEX IF NOT EXISTS products_featured_created_at_idx
  ON public.products (created_at DESC)
  WHERE featured = TRUE;

CREATE INDEX IF NOT EXISTS products_weave_idx
  ON public.products (weave);

CREATE INDEX IF NOT EXISTS products_occasion_idx
  ON public.products (occasion);

CREATE INDEX IF NOT EXISTS products_color_idx
  ON public.products (color);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Product Images (ordered gallery; maps to API `images: string[]`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_images (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id   UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  url          TEXT NOT NULL,
  storage_path TEXT NULL,
  alt_text     TEXT NOT NULL DEFAULT '',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_primary   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT product_images_url_nonempty CHECK (char_length(trim(url)) > 0),
  CONSTRAINT product_images_sort_order_nonneg CHECK (sort_order >= 0)
);

CREATE INDEX IF NOT EXISTS product_images_product_id_sort_idx
  ON public.product_images (product_id, sort_order ASC, created_at ASC);

CREATE UNIQUE INDEX IF NOT EXISTS product_images_one_primary_uidx
  ON public.product_images (product_id)
  WHERE is_primary = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS product_images_storage_path_uidx
  ON public.product_images (storage_path)
  WHERE storage_path IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 6. Customers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name  TEXT NOT NULL DEFAULT '',
  email      TEXT NULL,
  phone      TEXT NULL,
  notes      TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT customers_email_normalized CHECK (
    email IS NULL OR (email = lower(trim(email)) AND char_length(email) > 3)
  ),
  CONSTRAINT customers_phone_nonempty CHECK (
    phone IS NULL OR char_length(trim(phone)) > 0
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS customers_email_uidx
  ON public.customers (email)
  WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS customers_phone_idx
  ON public.customers (phone)
  WHERE phone IS NOT NULL;

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Addresses
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.addresses (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id    UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  label          TEXT NOT NULL DEFAULT 'shipping',
  recipient_name TEXT NOT NULL,
  phone          TEXT NOT NULL DEFAULT '',
  line1          TEXT NOT NULL,
  line2          TEXT NOT NULL DEFAULT '',
  city           TEXT NOT NULL,
  state          TEXT NOT NULL,
  postal_code    TEXT NOT NULL,
  country        TEXT NOT NULL DEFAULT 'IN',
  is_default     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT addresses_label_check CHECK (label IN ('shipping', 'billing', 'both')),
  CONSTRAINT addresses_recipient_nonempty CHECK (char_length(trim(recipient_name)) > 0),
  CONSTRAINT addresses_line1_nonempty CHECK (char_length(trim(line1)) > 0),
  CONSTRAINT addresses_city_nonempty CHECK (char_length(trim(city)) > 0),
  CONSTRAINT addresses_state_nonempty CHECK (char_length(trim(state)) > 0),
  CONSTRAINT addresses_postal_nonempty CHECK (char_length(trim(postal_code)) > 0),
  CONSTRAINT addresses_country_iso CHECK (char_length(trim(country)) = 2)
);

CREATE INDEX IF NOT EXISTS addresses_customer_id_idx
  ON public.addresses (customer_id);

CREATE UNIQUE INDEX IF NOT EXISTS addresses_default_per_label_uidx
  ON public.addresses (customer_id, label)
  WHERE is_default = TRUE;

DROP TRIGGER IF EXISTS trg_addresses_updated_at ON public.addresses;
CREATE TRIGGER trg_addresses_updated_at
  BEFORE UPDATE ON public.addresses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. Orders (gateway-agnostic for Cashfree + backward-compatible API shape)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number              TEXT NOT NULL,
  customer_id               UUID NULL REFERENCES public.customers(id) ON DELETE SET NULL,
  shipping_address_id       UUID NULL REFERENCES public.addresses(id) ON DELETE SET NULL,
  billing_address_id        UUID NULL REFERENCES public.addresses(id) ON DELETE SET NULL,
  payment_gateway           TEXT NOT NULL DEFAULT 'cashfree',
  gateway_order_id          TEXT NULL,
  gateway_payment_id        TEXT NULL,
  amount_inr                NUMERIC(12, 2) NOT NULL,
  currency                  TEXT NOT NULL DEFAULT 'INR',
  status                    TEXT NOT NULL DEFAULT 'created',
  customer_name             TEXT NOT NULL DEFAULT '',
  customer_email            TEXT NOT NULL DEFAULT '',
  customer_phone            TEXT NOT NULL DEFAULT '',
  shipping_address_snapshot JSONB NULL,
  paid_at                   TIMESTAMPTZ NULL,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT orders_order_number_key UNIQUE (order_number),
  CONSTRAINT orders_order_number_nonempty CHECK (char_length(trim(order_number)) > 0),
  CONSTRAINT orders_gateway_check CHECK (payment_gateway IN ('cashfree', 'razorpay', 'whatsapp', 'manual')),
  CONSTRAINT orders_amount_nonneg CHECK (amount_inr >= 0),
  CONSTRAINT orders_currency_iso CHECK (char_length(currency) = 3),
  CONSTRAINT orders_status_check CHECK (
    status IN ('created', 'pending', 'paid', 'failed', 'cancelled', 'partially_refunded', 'refunded')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS orders_gateway_order_id_uidx
  ON public.orders (payment_gateway, gateway_order_id)
  WHERE gateway_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS orders_customer_id_idx
  ON public.orders (customer_id);

CREATE INDEX IF NOT EXISTS orders_shipping_address_id_idx
  ON public.orders (shipping_address_id);

CREATE INDEX IF NOT EXISTS orders_billing_address_id_idx
  ON public.orders (billing_address_id);

CREATE INDEX IF NOT EXISTS orders_created_at_idx
  ON public.orders (created_at DESC);

CREATE INDEX IF NOT EXISTS orders_status_created_at_idx
  ON public.orders (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_orders_prevent_paid_downgrade ON public.orders;
CREATE TRIGGER trg_orders_prevent_paid_downgrade
  BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_paid_order_downgrade();

-- ----------------------------------------------------------------------------
-- 9. Order Items (immutable unit price & product name snapshot)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_items (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id       UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id     UUID NULL REFERENCES public.products(id) ON DELETE SET NULL,
  product_name   TEXT NOT NULL,
  unit_price_inr NUMERIC(12, 2) NOT NULL,
  quantity       INTEGER NOT NULL,
  line_total_inr NUMERIC(12, 2) GENERATED ALWAYS AS (unit_price_inr * quantity) STORED,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT order_items_product_name_nonempty CHECK (char_length(trim(product_name)) > 0),
  CONSTRAINT order_items_unit_price_nonneg CHECK (unit_price_inr >= 0),
  CONSTRAINT order_items_quantity_positive CHECK (quantity >= 1)
);

CREATE INDEX IF NOT EXISTS order_items_order_id_idx
  ON public.order_items (order_id);

CREATE INDEX IF NOT EXISTS order_items_product_id_idx
  ON public.order_items (product_id);

-- ----------------------------------------------------------------------------
-- 10. Payments (Cashfree session, capture attempts, webhook idempotency)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id           UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  gateway            TEXT NOT NULL DEFAULT 'cashfree',
  gateway_order_id   TEXT NOT NULL,
  gateway_payment_id TEXT NULL,
  payment_session_id TEXT NULL,
  amount_inr         NUMERIC(12, 2) NOT NULL,
  currency           TEXT NOT NULL DEFAULT 'INR',
  status             TEXT NOT NULL DEFAULT 'initiated',
  payment_method     TEXT NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key    TEXT NULL,
  gateway_payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
  failure_reason     TEXT NULL,
  captured_at        TIMESTAMPTZ NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT payments_gateway_check CHECK (gateway IN ('cashfree', 'razorpay', 'manual')),
  CONSTRAINT payments_amount_nonneg CHECK (amount_inr >= 0),
  CONSTRAINT payments_currency_iso CHECK (char_length(currency) = 3),
  CONSTRAINT payments_status_check CHECK (
    status IN ('initiated', 'pending', 'captured', 'failed', 'cancelled')
  )
);

CREATE INDEX IF NOT EXISTS payments_order_id_idx
  ON public.payments (order_id);

CREATE INDEX IF NOT EXISTS payments_gateway_order_id_idx
  ON public.payments (gateway, gateway_order_id);

CREATE UNIQUE INDEX IF NOT EXISTS payments_gateway_payment_uidx
  ON public.payments (gateway, gateway_payment_id)
  WHERE gateway_payment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payments_idempotency_key_uidx
  ON public.payments (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS payments_status_created_at_idx
  ON public.payments (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 11. Refunds
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.refunds (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id          UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  payment_id        UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  gateway           TEXT NOT NULL DEFAULT 'cashfree',
  gateway_refund_id TEXT NULL,
  refund_reference  TEXT NOT NULL,
  amount_inr        NUMERIC(12, 2) NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'INR',
  status            TEXT NOT NULL DEFAULT 'pending',
  reason            TEXT NOT NULL DEFAULT '',
  gateway_payload   JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at      TIMESTAMPTZ NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT refunds_refund_reference_key UNIQUE (refund_reference),
  CONSTRAINT refunds_gateway_check CHECK (gateway IN ('cashfree', 'razorpay', 'manual')),
  CONSTRAINT refunds_amount_positive CHECK (amount_inr > 0),
  CONSTRAINT refunds_currency_iso CHECK (char_length(currency) = 3),
  CONSTRAINT refunds_status_check CHECK (
    status IN ('pending', 'processing', 'succeeded', 'failed', 'cancelled')
  )
);

CREATE INDEX IF NOT EXISTS refunds_order_id_idx
  ON public.refunds (order_id);

CREATE INDEX IF NOT EXISTS refunds_payment_id_idx
  ON public.refunds (payment_id);

CREATE UNIQUE INDEX IF NOT EXISTS refunds_gateway_refund_uidx
  ON public.refunds (gateway, gateway_refund_id)
  WHERE gateway_refund_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_refunds_updated_at ON public.refunds;
CREATE TRIGGER trg_refunds_updated_at
  BEFORE UPDATE ON public.refunds
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 12. Enquiries & Enquiry-Product Links
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enquiries (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NULL REFERENCES public.customers(id) ON DELETE SET NULL,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL,
  email       TEXT NULL,
  message     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'new',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT enquiries_name_nonempty CHECK (char_length(trim(name)) > 0),
  CONSTRAINT enquiries_phone_nonempty CHECK (char_length(trim(phone)) > 0),
  CONSTRAINT enquiries_message_nonempty CHECK (char_length(trim(message)) > 0),
  CONSTRAINT enquiries_status_check CHECK (status IN ('new', 'contacted', 'closed'))
);

CREATE INDEX IF NOT EXISTS enquiries_customer_id_idx
  ON public.enquiries (customer_id);

CREATE INDEX IF NOT EXISTS enquiries_created_at_idx
  ON public.enquiries (created_at DESC);

DROP TRIGGER IF EXISTS trg_enquiries_updated_at ON public.enquiries;
CREATE TRIGGER trg_enquiries_updated_at
  BEFORE UPDATE ON public.enquiries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.enquiry_products (
  enquiry_id UUID NOT NULL REFERENCES public.enquiries(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  PRIMARY KEY (enquiry_id, product_id)
);

CREATE INDEX IF NOT EXISTS enquiry_products_product_id_idx
  ON public.enquiry_products (product_id);

-- ----------------------------------------------------------------------------
-- 13. Newsletter Subscribers (case-insensitive idempotent upsert)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  source          TEXT NOT NULL DEFAULT 'footer',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  unsubscribed_at TIMESTAMPTZ NULL,
  CONSTRAINT newsletter_subscribers_email_key UNIQUE (email),
  CONSTRAINT newsletter_subscribers_email_normalized CHECK (
    email = lower(trim(email)) AND char_length(email) > 3
  )
);

CREATE INDEX IF NOT EXISTS newsletter_subscribers_active_created_idx
  ON public.newsletter_subscribers (created_at DESC)
  WHERE is_active = TRUE;

-- ----------------------------------------------------------------------------
-- 14. Row Level Security & Least-Privilege Data API Lockdown
--     All application access flows through FastAPI (never direct browser REST).
--     Enabling RLS with no permissive policies + revoking anon/authenticated
--     grants ensures PII and catalog writes are unreachable via PostgREST.
-- ----------------------------------------------------------------------------
ALTER TABLE public.schema_migrations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiries              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiry_products       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.schema_migrations,
  public.categories,
  public.products,
  public.product_images,
  public.customers,
  public.addresses,
  public.orders,
  public.order_items,
  public.payments,
  public.refunds,
  public.enquiries,
  public.enquiry_products,
  public.newsletter_subscribers
FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 15. Supabase Storage Bucket for Product Photographs
--     * Public bucket allows direct CDN reads of product photos via public URL
--       without exposing a bucket-wide SELECT/list policy on storage.objects.
--     * No INSERT/UPDATE/DELETE policies are granted to anon/authenticated:
--       all admin uploads, replacements, and deletions MUST go through FastAPI
--       authenticated with the existing Admin JWT and executed server-side
--       using the Supabase secret key (which bypasses Storage RLS).
--     * Note: storage.objects already has RLS enabled by Supabase; do not run
--       ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY as postgres.
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  TRUE,
  10485760, -- 10 MB max per photograph
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Ensure no accidental public/authenticated list or write policies exist on product-images
DROP POLICY IF EXISTS "product_images_public_select" ON storage.objects;
DROP POLICY IF EXISTS "product_images_anon_insert" ON storage.objects;
DROP POLICY IF EXISTS "product_images_auth_insert" ON storage.objects;
DROP POLICY IF EXISTS "product_images_auth_update" ON storage.objects;
DROP POLICY IF EXISTS "product_images_auth_delete" ON storage.objects;

-- ----------------------------------------------------------------------------
-- 16. Record Migration Version
-- ----------------------------------------------------------------------------
INSERT INTO public.schema_migrations (version, description)
VALUES (
  '001_initial_vibs_schema',
  'Initial VIBS SAREE PostgreSQL schema, constraints, indexes, RLS lockdown, and product-images storage bucket'
)
ON CONFLICT (version) DO NOTHING;

COMMIT;
