-- =============================================================================
-- VIBS SAREE — Incremental Migration 002: Increase product-images limit to 20 MB
-- Target: Supabase PostgreSQL 15+
-- =============================================================================
-- Updates only storage.buckets.file_size_limit for the existing `product-images`
-- bucket from 10 MB (10485760 bytes) to 20 MB (20971520 bytes).
-- Preserves `public`, `allowed_mime_types`, policies, and all existing objects.
-- Safe to re-run (idempotent).
-- =============================================================================

BEGIN;

UPDATE storage.buckets
SET file_size_limit = 20971520 -- 20 MB max per photograph
WHERE id = 'product-images';

INSERT INTO public.schema_migrations (version, description)
VALUES (
  '002_increase_product_images_limit_20mb',
  'Increase product-images storage bucket file_size_limit from 10 MB to 20 MB while preserving public access, MIME types, and existing objects'
)
ON CONFLICT (version) DO NOTHING;

COMMIT;
