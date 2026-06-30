# VIBS Saree — Product Requirements

## Problem Statement
Build a luxury editorial e-commerce website for "VIBS Saree" — a premium handwoven saree brand rooted in Varanasi's heritage. Sabyasachi-grade editorial aesthetic: deep black canvas, antique gold accents, generous negative space, story-driven sections. WhatsApp-led enquiry flow instead of standard checkout.

## User Personas
- **Heritage Bride** — discerning Indian woman shopping for a bridal Banarasi heirloom; values craft provenance over price.
- **NRI Connoisseur** — diaspora customer seeking authentic Varanasi weaves, will enquire via WhatsApp for shipping & customisation.
- **Atelier Admin** — VIBS team managing catalog & enquiries from the admin console.

## Core Requirements (locked)
- Editorial visual language: serif (Playfair Display) + tracked sans (Jost), gold #C9A24B on #0A0A0A
- Looping ambient hero video of Varanasi ghats
- Catalog with weave / color / occasion filters
- Cart drawer that turns the full selection into a pre-filled WhatsApp message
- Single product page with image gallery, fabric story (poetic, not specs) and Enquire CTA
- Brand-story, Artisans (karigars), Footer with newsletter + temple-arch border
- Admin panel: Product CRUD + Enquiries inbox

## What's Implemented (2026-02)
- **Backend (FastAPI + MongoDB)**: `/api/products` CRUD, `/api/admin/login` (Bearer token), `/api/enquiries` (public POST, admin GET), `/api/newsletter` idempotent signup, `/api/config` exposing WhatsApp number. 8 seeded heritage sarees on first boot.
- **Frontend (React + Tailwind + Shadcn)**: Home (hero video, brand story, featured edit, craftsmanship teaser), Shop (filters + 2-col editorial grid), Product Detail (gallery + fabric story + WhatsApp enquire + Add to Selections), Heritage (Story), Artisans (Craft karigar profiles), Cart Drawer (qty controls + WhatsApp checkout), Admin Login + Admin Dashboard (Products table with add/edit/delete + Enquiries inbox).
- Custom VIBS logo built in JSX/SVG (gold serif, temple silhouette, Ganga wave).
- Scroll-fade-in animations, temple-arch image radii, gold wave dividers.
- Tested: 100% backend pass / ~95% frontend pass via testing_agent_v3 iteration_1.

## Backlog
- **P1**: Real product photography (replace stock), real karigar profiles, live WhatsApp number wired into ADMIN_TOKEN env.
- **P1**: Image upload from admin (currently URL-based) via object storage.
- **P2**: Wishlist, related-product engine, size/drape guide modal, Hindi language toggle.
- **P2**: SEO meta + Open Graph, structured-data for products, sitemap.
- **P3**: Stripe / Razorpay checkout (deferred — WhatsApp first per founder preference).
- **P3**: Email newsletter integration (currently captured to DB only).

## Test Credentials
See `/app/memory/test_credentials.md`.
