import { useEffect } from "react";

const SITE_NAME = "VIBS Sarees";
const DEFAULT_TITLE = "VIBS Sarees — Luxury Banarasi Sarees from Varanasi";
const DEFAULT_DESCRIPTION =
  "Discover luxury Indian Banarasi sarees rooted in Varanasi's textile heritage at VIBS Sarees.";

const RAW_SITE_URL = (process.env.REACT_APP_SITE_URL || "").trim().replace(/\/+$/, "");
export const SITE_URL =
  RAW_SITE_URL.startsWith("https://") || RAW_SITE_URL.startsWith("http://")
    ? RAW_SITE_URL
    : "";

export function buildCanonicalUrl(pathname) {
  if (!SITE_URL) return "";
  const cleanPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${SITE_URL}${cleanPath}`;
}

function upsertMeta(attrName, attrValue, content) {
  const selector = `meta[${attrName}="${attrValue}"]`;
  const existing = document.head.querySelector(selector);
  if (!content) {
    if (existing) existing.remove();
    return;
  }
  const el = existing || document.createElement("meta");
  el.setAttribute(attrName, attrValue);
  el.setAttribute("content", content);
  if (!existing) document.head.appendChild(el);
}

function upsertCanonical(href) {
  const existing = document.head.querySelector('link[rel="canonical"]');
  if (!href) {
    if (existing) existing.remove();
    return;
  }
  const el = existing || document.createElement("link");
  el.setAttribute("rel", "canonical");
  el.setAttribute("href", href);
  if (!existing) document.head.appendChild(el);
}

function upsertJsonLd(data) {
  const selector = 'script[type="application/ld+json"][data-vibs-seo="jsonld"]';
  const existing = document.head.querySelector(selector);
  if (!data) {
    if (existing) existing.remove();
    return;
  }
  const el = existing || document.createElement("script");
  el.setAttribute("type", "application/ld+json");
  el.setAttribute("data-vibs-seo", "jsonld");
  el.textContent = JSON.stringify(data);
  if (!existing) document.head.appendChild(el);
}

/**
 * Dynamically updates document title, meta description, robots directives,
 * Open Graph & Twitter tags, canonical link (when REACT_APP_SITE_URL is set),
 * and structured data (JSON-LD) during client-side navigation.
 */
export function usePageMeta({
  title,
  description,
  path,
  image = "",
  type = "website",
  noindex = false,
  productMeta = null,
  jsonLd = null,
}) {
  const jsonLdSerialized = jsonLd ? JSON.stringify(jsonLd) : "";
  const priceAmount = productMeta?.priceAmount || "";
  const priceCurrency = productMeta?.priceCurrency || "";
  const availability = productMeta?.availability || "";

  useEffect(() => {
    const resolvedTitle = title || DEFAULT_TITLE;
    const resolvedDescription = description || DEFAULT_DESCRIPTION;
    const canonical = !noindex && path ? buildCanonicalUrl(path) : "";

    document.title = resolvedTitle;
    upsertMeta("name", "description", resolvedDescription);
    upsertMeta("name", "robots", noindex ? "noindex, nofollow" : "index, follow");

    // Open Graph
    upsertMeta("property", "og:site_name", SITE_NAME);
    upsertMeta("property", "og:type", type);
    upsertMeta("property", "og:title", resolvedTitle);
    upsertMeta("property", "og:description", resolvedDescription);
    upsertMeta("property", "og:image", image);
    upsertMeta("property", "og:url", canonical);

    // Twitter / X preview
    upsertMeta("name", "twitter:card", image ? "summary_large_image" : "summary");
    upsertMeta("name", "twitter:title", resolvedTitle);
    upsertMeta("name", "twitter:description", resolvedDescription);
    upsertMeta("name", "twitter:image", image);

    // Optional product Open Graph fields (removed on non-product routes)
    upsertMeta("property", "product:price:amount", priceAmount);
    upsertMeta("property", "product:price:currency", priceCurrency);
    upsertMeta("property", "product:availability", availability);

    // Canonical URL (emitted only when verified REACT_APP_SITE_URL is configured)
    upsertCanonical(canonical);

    // Structured data
    upsertJsonLd(jsonLdSerialized ? JSON.parse(jsonLdSerialized) : null);

    return () => {
      // Clear route-specific structured data & product OG tags on unmount
      upsertJsonLd(null);
      upsertMeta("property", "product:price:amount", "");
      upsertMeta("property", "product:price:currency", "");
      upsertMeta("property", "product:availability", "");
    };
  }, [
    title,
    description,
    path,
    image,
    type,
    noindex,
    priceAmount,
    priceCurrency,
    availability,
    jsonLdSerialized,
  ]);
}
