/**
 * Image delivery helpers for VIBS Sarees.
 *
 * Rules:
 * - Never rewrite Supabase Storage object URLs to `/render/image/public/` unless
 *   explicitly opted in via REACT_APP_SUPABASE_IMAGE_TRANSFORMS=true (Supabase
 *   Image Transformations requires a Pro+ plan and returns 403 FeatureNotEnabled
 *   on Free-tier projects).
 * - Generate responsive srcSet candidates for hosts with verified native resizing
 *   (Unsplash, Pexels) while always preserving untouched originals for zoom/lightbox.
 */

const SUPABASE_OBJECT_SEGMENT = "/storage/v1/object/public/";
const SUPABASE_RENDER_SEGMENT = "/storage/v1/render/image/public/";

const SUPABASE_TRANSFORMS_ENABLED =
  String(process.env.REACT_APP_SUPABASE_IMAGE_TRANSFORMS || "").toLowerCase() === "true";

export const IMAGE_PRESETS = {
  hero: {
    width: 1600,
    height: 900,
    widths: [640, 1024, 1600],
    sizes: "100vw",
    quality: 82,
    loading: "eager",
    fetchPriority: "high",
  },
  "pdp-main": {
    width: 900,
    height: 1200,
    widths: [640, 960, 1400],
    sizes: "(max-width: 1024px) 100vw, 58vw",
    quality: 85,
    loading: "eager",
    fetchPriority: "high",
  },
  "pdp-lightbox": {
    width: 1200,
    height: 1600,
    widths: [],
    sizes: "90vw",
    quality: 92,
    loading: "eager",
    fetchPriority: "high",
    preserveOriginal: true,
  },
  card: {
    width: 600,
    height: 800,
    widths: [400, 720, 1080],
    sizes: "(max-width: 768px) 100vw, 50vw",
    quality: 80,
    loading: "lazy",
    fetchPriority: "auto",
  },
  related: {
    width: 480,
    height: 640,
    widths: [360, 640, 960],
    sizes: "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw",
    quality: 80,
    loading: "lazy",
    fetchPriority: "low",
  },
  thumb: {
    width: 180,
    height: 240,
    widths: [160, 320],
    sizes: "(max-width: 640px) 80px, 140px",
    quality: 75,
    loading: "lazy",
    fetchPriority: "low",
  },
  cart: {
    width: 240,
    height: 320,
    widths: [180, 360],
    sizes: "(max-width: 640px) 96px, 144px",
    quality: 78,
    loading: "lazy",
    fetchPriority: "low",
  },
  editorial: {
    width: 800,
    height: 1000,
    widths: [480, 800, 1200],
    sizes: "(max-width: 768px) 100vw, 50vw",
    quality: 82,
    loading: "lazy",
    fetchPriority: "auto",
  },
};

function buildResizedUrl(rawUrl, width, quality) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();

    if (host === "images.unsplash.com") {
      parsed.searchParams.set("w", String(width));
      parsed.searchParams.set("q", String(quality));
      parsed.searchParams.set("auto", "format");
      parsed.searchParams.set("fit", "crop");
      return parsed.toString();
    }

    if (host === "images.pexels.com") {
      parsed.searchParams.set("auto", "compress");
      parsed.searchParams.set("cs", "tinysrgb");
      parsed.searchParams.set("w", String(width));
      return parsed.toString();
    }

    if (
      SUPABASE_TRANSFORMS_ENABLED &&
      host.endsWith(".supabase.co") &&
      parsed.pathname.includes(SUPABASE_OBJECT_SEGMENT)
    ) {
      parsed.pathname = parsed.pathname.replace(
        SUPABASE_OBJECT_SEGMENT,
        SUPABASE_RENDER_SEGMENT
      );
      parsed.searchParams.set("width", String(width));
      parsed.searchParams.set("quality", String(quality));
      parsed.searchParams.set("resize", "contain");
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

export function getImageDeliveryProps(rawUrl, variant = "card") {
  const preset = IMAGE_PRESETS[variant] || IMAGE_PRESETS.card;
  if (!rawUrl || typeof rawUrl !== "string") {
    return {
      src: "",
      fallbackSrc: "",
      srcSet: undefined,
      sizes: undefined,
      width: preset.width,
      height: preset.height,
      loading: preset.loading,
      fetchPriority: preset.fetchPriority,
    };
  }

  if (preset.preserveOriginal || !preset.widths.length) {
    return {
      src: rawUrl,
      fallbackSrc: rawUrl,
      srcSet: undefined,
      sizes: preset.sizes,
      width: preset.width,
      height: preset.height,
      loading: preset.loading,
      fetchPriority: preset.fetchPriority,
    };
  }

  const candidates = [];
  for (const w of preset.widths) {
    const resized = buildResizedUrl(rawUrl, w, preset.quality);
    if (resized) {
      candidates.push({ url: resized, w });
    }
  }

  if (candidates.length === 0) {
    return {
      src: rawUrl,
      fallbackSrc: rawUrl,
      srcSet: undefined,
      sizes: undefined,
      width: preset.width,
      height: preset.height,
      loading: preset.loading,
      fetchPriority: preset.fetchPriority,
    };
  }

  const defaultCandidate = candidates[candidates.length - 1];
  return {
    src: defaultCandidate.url,
    fallbackSrc: rawUrl,
    srcSet: candidates.map((c) => `${c.url} ${c.w}w`).join(", "),
    sizes: preset.sizes,
    width: preset.width,
    height: preset.height,
    loading: preset.loading,
    fetchPriority: preset.fetchPriority,
  };
}
