#!/usr/bin/env node
/**
 * Generate frontend/public/sitemap.xml (and optionally append Sitemap to robots.txt)
 * once the verified production domain is configured in REACT_APP_SITE_URL.
 *
 * Usage:
 *   REACT_APP_SITE_URL=https://your-verified-domain.com \
 *   REACT_APP_BACKEND_URL=https://api.your-verified-domain.com \
 *   node frontend/scripts/generate-sitemap.js
 */

const fs = require("fs");
const path = require("path");

const siteUrl = (process.env.REACT_APP_SITE_URL || "").trim().replace(/\/+$/, "");
const backendUrl = (process.env.REACT_APP_BACKEND_URL || "").trim().replace(/\/+$/, "");

if (!siteUrl || (!siteUrl.startsWith("https://") && !siteUrl.startsWith("http://"))) {
  console.error(
    "Error: Set REACT_APP_SITE_URL to your verified production domain (e.g. https://vibssaree.in) before generating sitemap.xml."
  );
  process.exit(1);
}

const PUBLIC_DIR = path.resolve(__dirname, "..", "public");
const STATIC_ROUTES = [
  { loc: "/", changefreq: "weekly", priority: "1.0" },
  { loc: "/shop", changefreq: "daily", priority: "0.9" },
  { loc: "/story", changefreq: "monthly", priority: "0.7" },
  { loc: "/craft", changefreq: "monthly", priority: "0.7" },
];

const escapeXml = (str) =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

async function fetchProductRoutes() {
  if (!backendUrl) return [];
  try {
    const res = await fetch(`${backendUrl}/api/products`);
    if (!res.ok) return [];
    const products = await res.json();
    if (!Array.isArray(products)) return [];
    return products
      .filter((p) => p && p.id)
      .map((p) => ({
        loc: `/product/${encodeURIComponent(p.id)}`,
        lastmod: p.created_at ? String(p.created_at).slice(0, 10) : undefined,
        changefreq: "weekly",
        priority: "0.8",
      }));
  } catch (err) {
    console.warn("Warning: Could not fetch product routes from backend; emitting static routes only.", err.message);
    return [];
  }
}

async function main() {
  const productRoutes = await fetchProductRoutes();
  const entries = [...STATIC_ROUTES, ...productRoutes];

  const urlsXml = entries
    .map((entry) => {
      const lines = [
        "  <url>",
        `    <loc>${escapeXml(`${siteUrl}${entry.loc}`)}</loc>`,
      ];
      if (entry.lastmod) lines.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`);
      if (entry.changefreq) lines.push(`    <changefreq>${entry.changefreq}</changefreq>`);
      if (entry.priority) lines.push(`    <priority>${entry.priority}</priority>`);
      lines.push("  </url>");
      return lines.join("\n");
    })
    .join("\n");

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    `${urlsXml}\n` +
    `</urlset>\n`;

  fs.writeFileSync(path.join(PUBLIC_DIR, "sitemap.xml"), xml, "utf8");
  console.log(`Generated ${path.join(PUBLIC_DIR, "sitemap.xml")} with ${entries.length} URLs.`);
}

main();
