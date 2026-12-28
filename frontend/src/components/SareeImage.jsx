import { useEffect, useState } from "react";
import { getImageDeliveryProps } from "@/lib/imageDelivery";

/**
 * Shared responsive image renderer for VIBS Sarees.
 * - Preserves full-resolution original URLs for Supabase Storage & Lightbox zoom.
 * - Applies explicit intrinsic width/height (prevents CLS), decoding="async",
 *   and disciplined loading + fetchPriority rules (never mixes high priority with lazy).
 * - Automatically falls back to the untouched original URL if any transformed URL fails.
 */
export default function SareeImage({
  src,
  alt = "",
  variant = "card",
  loading: loadingOverride,
  fetchPriority: priorityOverride,
  className = "",
  onLoad,
  onError,
  ...rest
}) {
  const delivery = getImageDeliveryProps(src, variant);
  const [useFallback, setUseFallback] = useState(false);

  useEffect(() => {
    setUseFallback(false);
  }, [src, variant]);

  if (!src) return null;

  const effectiveLoading =
    priorityOverride === "high"
      ? "eager"
      : loadingOverride || delivery.loading;

  const effectivePriority =
    effectiveLoading === "lazy" && (priorityOverride || delivery.fetchPriority) === "high"
      ? "auto"
      : priorityOverride || delivery.fetchPriority;

  const activeSrc = useFallback ? delivery.fallbackSrc : delivery.src;
  const activeSrcSet = useFallback ? undefined : delivery.srcSet;

  const handleError = (e) => {
    if (!useFallback && delivery.src !== delivery.fallbackSrc) {
      setUseFallback(true);
      return;
    }
    if (onError) onError(e);
  };

  return (
    <img
      src={activeSrc}
      srcSet={activeSrcSet}
      sizes={activeSrcSet ? delivery.sizes : undefined}
      width={delivery.width}
      height={delivery.height}
      alt={alt}
      loading={effectiveLoading}
      decoding="async"
      fetchPriority={effectivePriority !== "auto" ? effectivePriority : undefined}
      onLoad={onLoad}
      onError={handleError}
      className={className}
      {...rest}
    />
  );
}
