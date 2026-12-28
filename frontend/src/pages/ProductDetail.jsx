import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Mail,
  Minus,
  Plus,
  Share2,
  ShoppingBag,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api, buildWhatsAppLink } from "@/lib/api";
import { useProduct, useProducts, useStoreConfig } from "@/lib/queries";
import { buildCanonicalUrl, usePageMeta } from "@/lib/seo";
import { useCart } from "@/lib/cart";
import { startRazorpayCheckout } from "@/lib/razorpay";
import { toast } from "sonner";
import FadeIn from "@/components/FadeIn";
import SareeImage from "@/components/SareeImage";

const formatINR = (n) => `₹ ${Number(n || 0).toLocaleString("en-IN")}`;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ProductDetail() {
  const { id } = useParams();
  const { product, isNotFound: notFound, isError: loadError, refetch: refetchProduct } = useProduct(id);
  const { products: allProducts } = useProducts();
  const { whatsapp: waNumber, razorpayEnabled } = useStoreConfig();
  const [activeImg, setActiveImg] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [copiedShare, setCopiedShare] = useState(false);

  // Lightbox & zoom state
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const [mainImgLoaded, setMainImgLoaded] = useState(false);

  // Touch swipe & native scroll-snap refs
  const galleryTrackRef = useRef(null);
  const thumbRefs = useRef([]);
  const lightboxTouchRef = useRef(null);
  const mainCtaRef = useRef(null);

  // Sticky mobile CTA & coarse pointer detection
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [isCoarsePointer, setIsCoarsePointer] = useState(() =>
    typeof window !== "undefined" &&
    Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)
  );

  // Private Enquiry Modal state (uses existing POST /api/enquiries)
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [enquiryForm, setEnquiryForm] = useState({
    name: "",
    phone: "",
    email: "",
    message: "",
  });
  const [enquiryErrors, setEnquiryErrors] = useState({});
  const [enquirySubmitting, setEnquirySubmitting] = useState(false);
  const [enquirySent, setEnquirySent] = useState(false);

  const { items, addItem, open: cartOpen } = useCart();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    setActiveImg(0);
    setQuantity(1);
    setLightboxOpen(false);
    setZoomed(false);
    setEnquiryOpen(false);
    setEnquirySent(false);
    setEnquiryErrors({});
  }, [id]);

  const images = useMemo(
    () => (Array.isArray(product?.images) ? product.images.filter(Boolean) : []),
    [product]
  );

  useEffect(() => {
    setMainImgLoaded(false);
  }, [id, activeImg]);

  // After the active primary photograph finishes loading, gently warm only the next image
  // (skipped when Save-Data is enabled) so gallery navigation feels instant without hurting LCP.
  useEffect(() => {
    if (!mainImgLoaded || images.length <= 1) return;
    if (typeof window === "undefined") return;
    if (navigator.connection && navigator.connection.saveData) return;

    const nextUrl = images[(activeImg + 1) % images.length];
    if (!nextUrl) return;
    const preloader = new window.Image();
    preloader.decoding = "async";
    preloader.src = nextUrl;
  }, [mainImgLoaded, images, activeImg]);

  const scrollToSlide = useCallback(
    (index) => {
      if (images.length === 0) return;
      const clamped = ((index % images.length) + images.length) % images.length;
      setActiveImg(clamped);
      setZoomed(false);

      const track = galleryTrackRef.current;
      if (track && track.clientWidth > 0) {
        const reducedMotion = Boolean(
          window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
        );
        track.scrollTo({
          left: clamped * track.clientWidth,
          behavior: reducedMotion ? "auto" : "smooth",
        });
      }
    },
    [images.length]
  );

  const goPrev = useCallback(() => {
    if (images.length <= 1) return;
    scrollToSlide(activeImg - 1);
  }, [images.length, activeImg, scrollToSlide]);

  const goNext = useCallback(() => {
    if (images.length <= 1) return;
    scrollToSlide(activeImg + 1);
  }, [images.length, activeImg, scrollToSlide]);

  // Reset gallery scroll position when switching products
  useEffect(() => {
    const track = galleryTrackRef.current;
    if (track) track.scrollTo({ left: 0, behavior: "auto" });
  }, [id]);

  // Keep active thumbnail centered smoothly in horizontal strip on mobile
  useEffect(() => {
    const thumbEl = thumbRefs.current[activeImg];
    if (thumbEl && typeof thumbEl.scrollIntoView === "function") {
      const reducedMotion = Boolean(
        window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
      thumbEl.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, [activeImg]);

  // Detect coarse pointer changes (e.g. tablet attaching keyboard/mouse)
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(pointer: coarse)");
    const sync = (e) => setIsCoarsePointer(Boolean(e.matches));
    if (mq.addEventListener) {
      mq.addEventListener("change", sync);
      return () => mq.removeEventListener("change", sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  // Show collision-free sticky mobile CTA only when main CTA is scrolled past and footer is off-screen
  useEffect(() => {
    if (!product || typeof IntersectionObserver === "undefined") {
      setShowStickyBar(false);
      return;
    }
    const ctaEl = mainCtaRef.current;
    if (!ctaEl) return;

    let ctaVisible = true;
    let footerVisible = false;
    const update = () => setShowStickyBar(!ctaVisible && !footerVisible);

    const ctaObs = new IntersectionObserver(
      (entries) => {
        ctaVisible = Boolean(entries[0]?.isIntersecting);
        update();
      },
      { threshold: 0.1 }
    );
    ctaObs.observe(ctaEl);

    const footerEl = document.querySelector('[data-testid="site-footer"]');
    let footerObs = null;
    if (footerEl) {
      footerObs = new IntersectionObserver(
        (entries) => {
          footerVisible = Boolean(entries[0]?.isIntersecting);
          update();
        },
        { threshold: 0.05 }
      );
      footerObs.observe(footerEl);
    }

    return () => {
      ctaObs.disconnect();
      if (footerObs) footerObs.disconnect();
    };
  }, [product]);

  useEffect(() => {
    if (!lightboxOpen) return;

    const onKeyDown = (e) => {
      if (e.key === "ArrowLeft") {
        goPrev();
      } else if (e.key === "ArrowRight") {
        goNext();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightboxOpen, goPrev, goNext]);

  const related = useMemo(() => {
    if (!product || allProducts.length === 0) return [];
    return allProducts
      .filter((p) => p.id !== product.id)
      .map((p) => {
        let score = 0;
        if (p.weave && p.weave === product.weave) score += 3;
        if (p.occasion && p.occasion === product.occasion) score += 2;
        if (p.color && p.color === product.color) score += 1;
        if (p.in_stock !== false) score += 1;
        return { item: p, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((entry) => entry.item);
  }, [allProducts, product]);

  const cartItem = useMemo(
    () => (product ? items.find((i) => i.id === product.id) : null),
    [items, product]
  );

  // Build verified-only SEO metadata & Product JSON-LD (zero invented claims/reviews/policies)
  const seoConfig = useMemo(() => {
    if (notFound) {
      return {
        title: "Saree Not Found — VIBS Sarees",
        description: "The requested saree could not be found in the VIBS Sarees collection.",
        path: `/product/${id}`,
        noindex: true,
        type: "website",
        image: "",
        productMeta: null,
        jsonLd: null,
      };
    }

    if (!product) {
      return {
        title: "VIBS Sarees — Collection",
        description: "Explore luxury Banarasi sarees at VIBS Sarees.",
        path: `/product/${id}`,
        noindex: false,
        type: "website",
        image: "",
        productMeta: null,
        jsonLd: null,
      };
    }

    const inStock = product.in_stock !== false;
    const summaryParts = [
      product.weave,
      product.color,
      product.occasion,
      formatINR(product.price),
      inStock ? "Available" : "Currently Unavailable",
    ].filter(Boolean);

    const rawDesc = (product.short_description || product.fabric_story || "").trim();
    const description = rawDesc
      ? `${rawDesc} ${summaryParts.join(" · ")}.`.slice(0, 160)
      : `${product.name} — ${summaryParts.join(" · ")} at VIBS Sarees.`;

    const canonical = buildCanonicalUrl(`/product/${product.id}`);
    const offer = {
      "@type": "Offer",
      priceCurrency: "INR",
      price: String(Number(product.price) || 0),
      availability: inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    };
    if (canonical) offer.url = canonical;

    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description,
      brand: {
        "@type": "Brand",
        name: "VIBS Sarees",
      },
      offers: offer,
    };
    if (images.length > 0) jsonLd.image = images;
    if (product.weave) {
      jsonLd.category = product.weave;
      jsonLd.material = product.weave;
    }
    if (product.color) jsonLd.color = product.color;

    return {
      title: `${product.name} — VIBS Sarees`,
      description,
      path: `/product/${product.id}`,
      image: images[0] || "",
      type: "product",
      noindex: false,
      productMeta: {
        priceAmount: String(Number(product.price) || 0),
        priceCurrency: "INR",
        availability: inStock ? "in stock" : "out of stock",
      },
      jsonLd,
    };
  }, [id, product, notFound, images]);

  usePageMeta(seoConfig);

  if (notFound) {
    return (
      <main id="main-content" tabIndex={-1} className="pt-32 min-h-dvh flex flex-col items-center justify-center gap-6 px-6 text-center bg-[var(--vibs-black)] focus:outline-none">
        <p className="label-tracked text-[var(--vibs-gold)]">404</p>
        <h1 className="font-serif italic text-3xl sm:text-4xl text-[var(--vibs-ivory)]">
          This saree could not be found.
        </h1>
        <p className="text-sm text-[var(--vibs-muted)] max-w-md leading-relaxed">
          It may have been archived or moved. Explore our current collection below.
        </p>
        <Link to="/shop" className="btn-gold mt-2">
          Return to Collection
        </Link>
      </main>
    );
  }

  if (loadError) {
    return (
      <main id="main-content" tabIndex={-1} className="pt-32 min-h-dvh flex flex-col items-center justify-center gap-6 px-6 text-center bg-[var(--vibs-black)] focus:outline-none">
        <div role="alert" className="max-w-md space-y-4">
          <h1 className="font-serif italic text-3xl text-[var(--vibs-ivory)]">
            Unable to load this saree right now.
          </h1>
          <p className="text-sm text-[var(--vibs-muted)] leading-relaxed">
            Please check your connection and try again, or return to the full collection.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 mt-2">
          <button type="button" onClick={() => refetchProduct()} className="btn-gold-solid">
            Try Again
          </button>
          <Link to="/shop" className="btn-gold">
            Return to Collection
          </Link>
        </div>
      </main>
    );
  }

  if (!product) {
    return (
      <main id="main-content" tabIndex={-1} role="status" aria-live="polite" className="pt-32 min-h-dvh flex items-center justify-center bg-[var(--vibs-black)] focus:outline-none">
        <p className="label-tracked text-[var(--vibs-muted)]">Loading…</p>
      </main>
    );
  }

  const isInStock = product.in_stock !== false;
  const activeSrc = images[activeImg] || "";
  const hasVerifiedWhatsApp = Boolean(waNumber);

  const openLightbox = () => {
    if (!activeSrc) return;
    setZoomed(false);
    setZoomOrigin({ x: 50, y: 50 });
    setLightboxOpen(true);
  };

  const handleGalleryScroll = (e) => {
    const el = e.currentTarget;
    if (!el.clientWidth || images.length <= 1) return;
    const nextIndex = Math.round(el.scrollLeft / el.clientWidth);
    if (nextIndex >= 0 && nextIndex < images.length && nextIndex !== activeImg) {
      setActiveImg(nextIndex);
    }
  };

  const handleLightboxTouchStart = (e) => {
    if (zoomed || images.length <= 1) return;
    const t = e.touches?.[0];
    if (!t) return;
    lightboxTouchRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleLightboxTouchEnd = (e) => {
    if (zoomed || images.length <= 1 || !lightboxTouchRef.current) return;
    const t = e.changedTouches?.[0];
    const start = lightboxTouchRef.current;
    lightboxTouchRef.current = null;
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx > 0) goPrev();
    else goNext();
  };

  const handleZoomPointerMove = (e) => {
    if (!zoomed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  };

  const toggleLightboxZoom = (e) => {
    if (!zoomed && e?.currentTarget) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width && rect.height) {
        const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
        const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
        setZoomOrigin({ x, y });
      }
    }
    setZoomed((z) => !z);
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareTitle = `${product.name} — VIBS Sarees`;
    const shareText = [product.name, product.weave, formatINR(product.price)]
      .filter(Boolean)
      .join(" · ");

    if (navigator.share) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
        return;
      } catch {
        // User cancelled share sheet or browser declined
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      toast.success("Saree link copied.");
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      toast.error("Could not copy link.");
    }
  };

  const openEnquiryModal = () => {
    const details = [product.weave, product.color].filter(Boolean).join(" · ");
    const defaultMsg = isInStock
      ? `I would like to enquire about "${product.name}"${details ? ` (${details})` : ""} — ${formatINR(product.price)}. Please share drape, blouse piece, care, and delivery details.`
      : `I noticed "${product.name}"${details ? ` (${details})` : ""} is currently unavailable. Please let me know if it may return or if a similar weave is available.`;

    setEnquiryForm((prev) => ({
      name: prev.name,
      phone: prev.phone,
      email: prev.email,
      message: prev.message || defaultMsg,
    }));
    setEnquiryErrors({});
    setEnquirySent(false);
    setEnquiryOpen(true);
  };

  const updateEnquiryField = (field, value) => {
    setEnquiryForm((prev) => ({ ...prev, [field]: value }));
    setEnquiryErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const submitEnquiry = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    const name = enquiryForm.name.trim();
    const phone = enquiryForm.phone.trim();
    const email = enquiryForm.email.trim();
    const message = enquiryForm.message.trim();

    if (!name) nextErrors.name = "Please enter your name.";
    if (!phone || phone.replace(/\D/g, "").length < 7) {
      nextErrors.phone = "Please enter a valid phone number.";
    }
    if (email && !EMAIL_RE.test(email)) {
      nextErrors.email = "Please enter a valid email address or leave it blank.";
    }
    if (!message) nextErrors.message = "Please include your enquiry message.";

    if (Object.keys(nextErrors).length > 0) {
      setEnquiryErrors(nextErrors);
      const firstKey = ["name", "phone", "email", "message"].find((k) => nextErrors[k]);
      if (firstKey) {
        document.getElementById(`enquiry-${firstKey}`)?.focus();
      }
      return;
    }

    setEnquirySubmitting(true);
    try {
      const summaryPrefix = `[${product.name} · ${formatINR(product.price)}] `;
      const formattedMessage = message.includes(product.name)
        ? message
        : `${summaryPrefix}${message}`;

      await api.post("/enquiries", {
        name,
        phone,
        email: email || null,
        message: formattedMessage,
        product_ids: [product.id],
      });

      setEnquirySent(true);
      setEnquiryForm((prev) => ({ ...prev, message: "" }));
      toast.success("Enquiry sent to the VIBS atelier.");
    } catch (err) {
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;
      if (status === 429) {
        toast.error(
          typeof detail === "string"
            ? detail
            : "Too many enquiries sent. Please wait a moment and try again."
        );
      } else if (typeof detail === "string" && detail.trim()) {
        toast.error(detail);
      } else {
        toast.error("Unable to send enquiry right now. Please try again shortly.");
      }
    } finally {
      setEnquirySubmitting(false);
    }
  };

  const enquireWhatsApp = () => {
    if (!hasVerifiedWhatsApp) return;
    const details = [product.weave, product.color].filter(Boolean).join(" · ");
    const availabilityNote = isInStock
      ? "Kindly share availability and details."
      : "I noticed this piece is currently unavailable — kindly share if a similar weave is available.";
    const msg = `Namaste VIBS Saree atelier,\n\nI would like to enquire about "${product.name}"${details ? ` (${details})` : ""} — ${formatINR(product.price)}.\n\n${availabilityNote}`;
    window.open(buildWhatsAppLink(waNumber, msg), "_blank", "noopener,noreferrer");
  };

  const addToBag = () => {
    if (!isInStock) {
      toast.error("This saree is currently unavailable.");
      return;
    }
    const added = addItem(product, quantity);
    if (added) {
      toast.success(
        quantity > 1
          ? `${quantity} × ${product.name} added to your cart.`
          : `${product.name} added to your cart.`
      );
    }
  };

  const payAndReserve = () => {
    if (!isInStock) return;
    startRazorpayCheckout({
      items: [
        {
          product_id: product.id,
          name: product.name,
          price: product.price,
          qty: quantity,
        },
      ],
    });
  };

  const attributes = [
    { label: "Weave", value: product.weave },
    { label: "Colour", value: product.color },
    { label: "Occasion", value: product.occasion },
    { label: "Availability", value: isInStock ? "Available" : "Currently Unavailable" },
  ].filter((attr) => Boolean(attr.value));

  return (
    <main id="main-content" tabIndex={-1} data-testid="product-detail-page" className="bg-[var(--vibs-black)] pt-20 sm:pt-24 md:pt-28 focus:outline-none">
      <section className="max-w-[1500px] mx-auto px-4 sm:px-8 md:px-12 py-6 sm:py-10 md:py-16 lg:py-20">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="mb-6 md:mb-12 flex flex-wrap items-center gap-2 text-xs">
          <Link
            to="/shop"
            className="label-tracked min-h-[36px] inline-flex items-center text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] transition-colors"
            data-testid="breadcrumb-collection"
          >
            Collection
          </Link>
          {product.weave && (
            <>
              <span aria-hidden="true" className="text-[var(--vibs-border)]">/</span>
              <Link
                to="/shop"
                state={{ weave: product.weave }}
                className="label-tracked min-h-[36px] inline-flex items-center text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] transition-colors"
              >
                {product.weave}
              </Link>
            </>
          )}
          <span aria-hidden="true" className="text-[var(--vibs-border)]">/</span>
          <span aria-current="page" className="label-tracked text-[var(--vibs-gold)] truncate max-w-[240px] sm:max-w-none">
            {product.name}
          </span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 md:gap-14 lg:gap-20">
          {/* Gallery */}
          <div className="lg:col-span-7" data-testid="product-gallery">
            <div className="relative aspect-[3/4] overflow-hidden bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/70 group">
              {images.length > 0 ? (
                <div
                  ref={galleryTrackRef}
                  onScroll={handleGalleryScroll}
                  data-testid="gallery-scroll-track"
                  className="flex h-full w-full overflow-x-auto snap-x snap-mandatory scrollbar-none"
                >
                  {images.map((src, idx) => {
                    const isActive = idx === activeImg;
                    return (
                      <button
                        key={`slide-${src}-${idx}`}
                        type="button"
                        onClick={openLightbox}
                        tabIndex={isActive ? 0 : -1}
                        aria-hidden={!isActive}
                        data-testid={isActive ? "product-main-image-btn" : `product-slide-btn-${idx}`}
                        aria-label={`Open enlarged photograph ${idx + 1} of ${images.length}`}
                        className="w-full h-full shrink-0 snap-start block cursor-zoom-in"
                      >
                        <SareeImage
                          src={src}
                          variant="pdp-main"
                          loading={idx === 0 ? "eager" : "lazy"}
                          fetchPriority={idx === 0 ? "high" : "low"}
                          alt={`${product.name} — view ${idx + 1}`}
                          data-testid={isActive ? "product-main-image" : `product-slide-image-${idx}`}
                          onLoad={isActive ? () => setMainImgLoaded(true) : undefined}
                          className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center">
                  <p className="font-serif italic text-xl text-[var(--vibs-ivory)]/75">
                    Atelier photographs coming soon
                  </p>
                  <p className="label-tracked text-[var(--vibs-muted)] mt-3">
                    Send an enquiry for private viewing
                  </p>
                </div>
              )}

              {!isInStock && (
                <span
                  data-testid="product-gallery-unavailable-badge"
                  className="absolute top-4 left-4 bg-black/80 backdrop-blur-sm border border-[var(--vibs-border)] px-3 py-1.5 label-tracked text-[var(--vibs-ivory)]/90 text-[10px]"
                >
                  Unavailable
                </span>
              )}

              {activeSrc && (
                <button
                  type="button"
                  onClick={openLightbox}
                  data-testid="open-lightbox-btn"
                  aria-label="Inspect photograph in full screen"
                  className="absolute bottom-4 right-4 inline-flex items-center gap-2 min-h-[44px] bg-black/75 backdrop-blur-sm border border-white/15 px-3.5 py-2 text-[11px] uppercase tracking-[0.2em] text-[var(--vibs-ivory)] hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
                >
                  <ZoomIn size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span className="hidden sm:inline">Inspect</span>
                </button>
              )}

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous photograph"
                    data-testid="gallery-prev-btn"
                    className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 items-center justify-center bg-black/70 backdrop-blur-sm border border-white/10 text-[var(--vibs-ivory)] hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
                  >
                    <ChevronLeft size={18} strokeWidth={1.25} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Next photograph"
                    data-testid="gallery-next-btn"
                    className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 items-center justify-center bg-black/70 backdrop-blur-sm border border-white/10 text-[var(--vibs-ivory)] hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
                  >
                    <ChevronRight size={18} strokeWidth={1.25} aria-hidden="true" />
                  </button>
                  <span
                    data-testid="gallery-counter"
                    className="absolute bottom-4 left-4 bg-black/75 backdrop-blur-sm border border-white/10 px-3 py-1.5 text-[11px] tracking-[0.2em] text-[var(--vibs-ivory)]/90"
                  >
                    {activeImg + 1} / {images.length}
                  </span>
                </>
              )}
            </div>

            {/* Mobile swipe pagination indicator bars */}
            {images.length > 1 && (
              <div
                aria-hidden="true"
                className="sm:hidden mt-3 flex items-center justify-center gap-1.5"
              >
                {images.map((_, i) => (
                  <span
                    key={`dot-${i}`}
                    className={`h-0.5 transition-all duration-300 ${
                      i === activeImg
                        ? "w-6 bg-[var(--vibs-gold)]"
                        : "w-2 bg-[var(--vibs-border)]"
                    }`}
                  />
                ))}
              </div>
            )}

            {images.length > 1 && (
              <div
                data-testid="gallery-thumbnails"
                className="mt-3 sm:mt-4 flex gap-3 overflow-x-auto touch-pan-x scrollbar-none pb-1 sm:grid sm:grid-cols-4 md:grid-cols-5 sm:overflow-visible sm:pb-0"
              >
                {images.map((src, i) => (
                  <button
                    key={`${src}-${i}`}
                    ref={(el) => {
                      thumbRefs.current[i] = el;
                    }}
                    type="button"
                    onClick={() => scrollToSlide(i)}
                    aria-label={`View photograph ${i + 1}`}
                    aria-pressed={i === activeImg}
                    data-testid={`gallery-thumb-${i}`}
                    className={`relative shrink-0 w-20 sm:w-auto aspect-[3/4] overflow-hidden border transition-opacity duration-200 bg-[var(--vibs-surface)] ${
                      i === activeImg
                        ? "border-[var(--vibs-gold)] opacity-100"
                        : "border-[var(--vibs-border)] opacity-60 hover:opacity-100"
                    }`}
                  >
                    <SareeImage
                      src={src}
                      variant="thumb"
                      alt={`${product.name} thumbnail ${i + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Details */}
          <div className="lg:col-span-5 lg:sticky lg:top-28 lg:self-start">
            <FadeIn>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <p className="label-tracked text-[var(--vibs-gold)]">
                  {[product.weave, product.occasion].filter(Boolean).join(" · ")}
                </p>
                <div className="flex items-center gap-2">
                  <span
                    data-testid="product-stock-status"
                    className={`inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] px-3 py-1 border ${
                      isInStock
                        ? "border-[var(--vibs-gold)]/40 text-[var(--vibs-gold)] bg-[var(--vibs-gold)]/5"
                        : "border-[var(--vibs-border)] text-[var(--vibs-ivory)]/75 bg-[var(--vibs-surface)]"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isInStock ? "bg-[var(--vibs-gold)]" : "bg-[var(--vibs-muted)]"
                      }`}
                    />
                    {isInStock ? "In Stock" : "Unavailable"}
                  </span>
                  <button
                    type="button"
                    onClick={handleShare}
                    aria-label="Share this saree"
                    data-testid="product-share-btn"
                    className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center border border-[var(--vibs-border)] text-[var(--vibs-ivory)]/75 hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
                  >
                    {copiedShare ? (
                      <Check size={15} strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <Share2 size={15} strokeWidth={1.5} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <h1
                className="font-serif text-3xl sm:text-4xl lg:text-5xl text-[var(--vibs-ivory)] leading-[1.08]"
                data-testid="product-name"
              >
                {product.name}
              </h1>

              <p
                className="font-serif text-2xl sm:text-3xl text-[var(--vibs-gold)] mt-4"
                data-testid="product-price"
              >
                {formatINR(product.price)}
              </p>

              <div className="gold-line w-24 my-7" />

              {product.short_description && (
                <p
                  className="text-[var(--vibs-ivory)]/85 italic font-serif text-lg leading-relaxed mb-7"
                  data-testid="product-short-desc"
                >
                  {product.short_description}
                </p>
              )}

              {/* Verified Product Attributes from Supabase */}
              <div
                data-testid="product-attributes"
                className="grid grid-cols-2 gap-x-6 gap-y-4 py-5 mb-7 border-t border-b border-[var(--vibs-border)]"
              >
                {attributes.map((attr) => (
                  <div key={attr.label}>
                    <p className="label-tracked text-[var(--vibs-muted)] text-[10px] mb-1">
                      {attr.label}
                    </p>
                    <p className="text-sm text-[var(--vibs-ivory)]">{attr.value}</p>
                  </div>
                ))}
              </div>

              {/* Purchase & Enquiry CTA Hierarchy */}
              <div ref={mainCtaRef} className="space-y-3.5">
                {isInStock ? (
                  <>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div
                        role="group"
                        className="inline-flex items-center justify-between sm:justify-center border border-[var(--vibs-border)] bg-[var(--vibs-black-2)]"
                        aria-label="Select quantity"
                      >
                        <button
                          type="button"
                          disabled={quantity <= 1}
                          onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                          aria-label="Decrease quantity"
                          data-testid="product-qty-dec"
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center px-3 text-[var(--vibs-ivory)]/75 hover:text-[var(--vibs-gold)] transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                        >
                          <Minus size={14} aria-hidden="true" />
                        </button>
                        <span
                          aria-live="polite"
                          data-testid="product-qty-value"
                          className="px-4 text-sm text-[var(--vibs-ivory)] min-w-[3ch] text-center tabular-nums"
                        >
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => setQuantity((q) => q + 1)}
                          aria-label="Increase quantity"
                          data-testid="product-qty-inc"
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center px-3 text-[var(--vibs-ivory)]/75 hover:text-[var(--vibs-gold)] transition-colors"
                        >
                          <Plus size={14} aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={addToBag}
                        className="btn-gold-solid flex-1"
                        data-testid="add-to-bag-btn"
                      >
                        <ShoppingBag size={14} strokeWidth={1.75} aria-hidden="true" />
                        Add to Cart
                      </button>
                    </div>

                    {cartItem && (
                      <div className="flex items-center justify-between text-xs border border-[var(--vibs-border)] bg-[var(--vibs-surface)]/50 px-4 py-3">
                        <span className="text-[var(--vibs-ivory)]/80">
                          {cartItem.qty} {cartItem.qty === 1 ? "piece" : "pieces"} currently in your cart
                        </span>
                        <Link
                          to="/cart"
                          data-testid="product-view-cart-link"
                          className="label-tracked text-[var(--vibs-gold)] hover:text-[var(--vibs-gold-hover)]"
                        >
                          View Cart →
                        </Link>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled
                      data-testid="add-to-bag-btn"
                      className="btn-gold w-full opacity-45 cursor-not-allowed"
                    >
                      Currently Unavailable
                    </button>
                    <p className="text-xs text-[var(--vibs-muted)] leading-relaxed">
                      This saree is currently unavailable. Send an enquiry to ask about future availability or similar weaves.
                    </p>
                  </div>
                )}

                {/* Direct Atelier Enquiry & Verified WhatsApp */}
                <div
                  className={
                    hasVerifiedWhatsApp
                      ? "grid grid-cols-1 sm:grid-cols-2 gap-3"
                      : "grid grid-cols-1 gap-3"
                  }
                >
                  <button
                    type="button"
                    onClick={openEnquiryModal}
                    className={isInStock ? "btn-gold w-full px-5" : "btn-gold-solid w-full px-5"}
                    data-testid="open-enquiry-btn"
                  >
                    <Mail size={14} strokeWidth={1.5} aria-hidden="true" />
                    Send Enquiry
                  </button>

                  {hasVerifiedWhatsApp && (
                    <button
                      type="button"
                      onClick={enquireWhatsApp}
                      className="btn-gold w-full px-5"
                      data-testid="product-whatsapp-btn"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.817 11.817 0 018.413 3.488 11.824 11.824 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24z" />
                      </svg>
                      WhatsApp
                    </button>
                  )}
                </div>

                {isInStock && razorpayEnabled && (
                  <button
                    type="button"
                    onClick={payAndReserve}
                    className="btn-gold w-full"
                    data-testid="product-pay-reserve-btn"
                  >
                    Pay &amp; Reserve · {formatINR(product.price * quantity)}
                  </button>
                )}
              </div>

              {/* Fabric Story (only when actual data exists) */}
              {product.fabric_story && (
                <div className="mt-9 pt-8 border-t border-[var(--vibs-border)]">
                  <h2 className="label-tracked text-[var(--vibs-gold)] mb-4">Fabric &amp; Craft Story</h2>
                  <p
                    className="text-[var(--vibs-ivory)]/75 leading-loose text-sm"
                    data-testid="product-fabric-story"
                  >
                    {product.fabric_story}
                  </p>
                </div>
              )}

              {/* Factual Atelier Assistance Note (no invented shipping/return guarantees) */}
              <div
                data-testid="product-atelier-guidance"
                className="mt-8 pt-6 border-t border-[var(--vibs-border)] space-y-2.5 text-xs text-[var(--vibs-ivory)]/65 leading-relaxed"
              >
                <p className="label-tracked text-[var(--vibs-gold)]">Private Atelier Assistance</p>
                <p>
                  Have questions on drape dimensions, blouse piece details, fabric care, or delivery timelines? Use <strong className="font-normal text-[var(--vibs-ivory)]/90">Send Enquiry</strong>{hasVerifiedWhatsApp ? " or WhatsApp" : ""} to connect directly with the VIBS Sarees atelier before placing your order.
                </p>
              </div>
            </FadeIn>
          </div>
        </div>
      </section>

      {/* Related Products */}
      {related.length > 0 && (
        <section
          data-testid="related-products-section"
          className="max-w-[1500px] mx-auto px-5 sm:px-8 md:px-12 py-20 md:py-28 border-t border-[var(--vibs-border)]"
        >
          <p className="label-tracked text-[var(--vibs-gold)] mb-4 text-center">You may also love</p>
          <h2 className="font-serif text-3xl sm:text-4xl text-[var(--vibs-ivory)] text-center mb-14 md:mb-16">
            From the Atelier
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-14">
            {related.map((p) => (
              <Link
                key={p.id}
                to={`/product/${p.id}`}
                className="group block"
                data-testid={`related-product-${p.id}`}
              >
                <div className="relative zoom-on-hover overflow-hidden aspect-[3/4] bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/50">
                  {p.images?.[0] ? (
                    <SareeImage
                      src={p.images[0]}
                      variant="related"
                      alt={p.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center px-6 text-center">
                      <span className="label-tracked text-[var(--vibs-muted)] text-[10px]">
                        Photograph coming soon
                      </span>
                    </div>
                  )}
                  {p.in_stock === false && (
                    <span className="absolute top-3 left-3 bg-black/80 border border-[var(--vibs-border)] px-2.5 py-1 label-tracked text-[10px] text-[var(--vibs-ivory)]/80">
                      Unavailable
                    </span>
                  )}
                </div>
                <div className="mt-5 flex justify-between items-baseline gap-4">
                  <div className="min-w-0">
                    <p className="label-tracked text-[var(--vibs-muted)] text-[10px] truncate">
                      {[p.weave, p.occasion].filter(Boolean).join(" · ")}
                    </p>
                    <h3 className="font-serif text-xl text-[var(--vibs-ivory)] mt-1.5 group-hover:text-[var(--vibs-gold)] transition-colors truncate">
                      {p.name}
                    </h3>
                  </div>
                  <span className="text-sm text-[var(--vibs-gold)] shrink-0">
                    {formatINR(p.price)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Fullscreen Lightbox & Zoom Modal (Radix Dialog) */}
      <DialogPrimitive.Root
        open={lightboxOpen && Boolean(activeSrc)}
        onOpenChange={(nextOpen) => {
          setLightboxOpen(nextOpen);
          if (!nextOpen) setZoomed(false);
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal)] bg-black/95 backdrop-blur-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-200 motion-reduce:animate-none" />
          <DialogPrimitive.Content
            data-testid="image-lightbox"
            className="fixed inset-0 h-dvh-full z-[var(--z-modal)] flex flex-col overscroll-contain focus:outline-none"
          >
            {/* Top toolbar */}
            <div className="flex items-center justify-between px-5 sm:px-8 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-4 border-b border-white/10">
              <div className="flex items-center gap-4 min-w-0">
                <DialogPrimitive.Title className="font-serif text-base sm:text-lg text-[var(--vibs-ivory)] truncate">
                  {product.name}
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="sr-only">
                  Enlarged photograph viewer. Use left and right arrow keys to navigate photographs, or toggle zoom to inspect weave detail.
                </DialogPrimitive.Description>
                {images.length > 1 && (
                  <span className="label-tracked text-[var(--vibs-muted)] shrink-0">
                    {activeImg + 1} / {images.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  aria-label={zoomed ? "Reset image zoom" : "Zoom in on photograph"}
                  aria-pressed={zoomed}
                  data-testid="lightbox-zoom-toggle"
                  className="inline-flex items-center justify-center gap-2 min-w-[44px] min-h-[44px] px-3 border border-white/15 text-[11px] uppercase tracking-[0.2em] text-[var(--vibs-ivory)] hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
                >
                  {zoomed ? (
                    <ZoomOut size={15} aria-hidden="true" />
                  ) : (
                    <ZoomIn size={15} aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">{zoomed ? "Reset" : "Zoom"}</span>
                </button>
                <DialogPrimitive.Close asChild>
                  <button
                    type="button"
                    aria-label="Close enlarged viewer"
                    data-testid="lightbox-close-btn"
                    className="w-11 h-11 flex items-center justify-center border border-white/15 text-[var(--vibs-ivory)] hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
                  >
                    <X size={18} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </DialogPrimitive.Close>
              </div>
            </div>

            {/* Image stage */}
            <div
              onTouchStart={handleLightboxTouchStart}
              onTouchEnd={handleLightboxTouchEnd}
              className={`relative flex-1 flex items-center justify-center p-4 sm:p-8 select-none ${
                zoomed && isCoarsePointer
                  ? "overflow-auto overscroll-contain items-start justify-start"
                  : "overflow-hidden"
              }`}
            >
              {images.length > 1 && !zoomed && (
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous photograph"
                  data-testid="lightbox-prev-btn"
                  className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 flex items-center justify-center bg-black/75 border border-white/15 text-[var(--vibs-ivory)] hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
                >
                  <ChevronLeft size={20} strokeWidth={1.25} aria-hidden="true" />
                </button>
              )}

              {zoomed && isCoarsePointer ? (
                <button
                  type="button"
                  onClick={() => setZoomed(false)}
                  aria-label="Reset image zoom"
                  aria-pressed={true}
                  className="block w-[185vw] max-w-none p-2 border-0 bg-transparent cursor-zoom-out"
                >
                  <SareeImage
                    src={activeSrc}
                    variant="pdp-lightbox"
                    alt={`${product.name} zoomed view ${activeImg + 1}`}
                    data-testid="lightbox-image"
                    className="w-full h-auto object-contain"
                    draggable={false}
                  />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={toggleLightboxZoom}
                  onMouseMove={handleZoomPointerMove}
                  aria-label={zoomed ? "Reset image zoom" : "Zoom in on photograph"}
                  aria-pressed={zoomed}
                  className={`relative max-h-full max-w-full overflow-hidden border-0 bg-transparent p-0 ${
                    zoomed ? "cursor-zoom-out" : "cursor-zoom-in"
                  }`}
                >
                  <SareeImage
                    src={activeSrc}
                    variant="pdp-lightbox"
                    alt={`${product.name} enlarged view ${activeImg + 1}`}
                    data-testid="lightbox-image"
                    style={{
                      transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                      transform: zoomed ? "scale(2.1)" : "scale(1)",
                    }}
                    className="max-h-[76vh] max-w-[90vw] w-auto h-auto object-contain transition-transform duration-300 ease-out"
                    draggable={false}
                  />
                </button>
              )}

              {images.length > 1 && !zoomed && (
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next photograph"
                  data-testid="lightbox-next-btn"
                  className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 flex items-center justify-center bg-black/75 border border-white/15 text-[var(--vibs-ivory)] hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
                >
                  <ChevronRight size={20} strokeWidth={1.25} aria-hidden="true" />
                </button>
              )}
            </div>

            {isCoarsePointer && (
              <p className="text-center text-[10px] uppercase tracking-[0.2em] text-[var(--vibs-muted)] pb-2">
                {zoomed ? "Drag to pan · Tap to reset" : "Tap Zoom to inspect · Swipe for more angles"}
              </p>
            )}

            {/* Bottom thumbnails */}
            {images.length > 1 && (
              <div className="px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] border-t border-white/10 flex justify-start sm:justify-center gap-2.5 overflow-x-auto touch-pan-x scrollbar-none">
                {images.map((src, i) => (
                  <button
                    key={`lb-${src}-${i}`}
                    type="button"
                    onClick={() => scrollToSlide(i)}
                    aria-label={`Inspect photograph ${i + 1}`}
                    aria-pressed={i === activeImg}
                    className={`w-12 h-16 shrink-0 overflow-hidden border transition-opacity ${
                      i === activeImg
                        ? "border-[var(--vibs-gold)] opacity-100"
                        : "border-white/15 opacity-50 hover:opacity-90"
                    }`}
                  >
                    <SareeImage src={src} variant="thumb" alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Private Atelier Enquiry Modal (Radix Dialog -> POST /api/enquiries) */}
      <DialogPrimitive.Root open={enquiryOpen} onOpenChange={setEnquiryOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            data-testid="product-enquiry-backdrop"
            className="fixed inset-0 z-[var(--z-modal)] bg-black/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-200 motion-reduce:animate-none"
          />
          <DialogPrimitive.Content
            data-testid="product-enquiry-modal"
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[var(--z-modal)] w-[calc(100%-2rem)] max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain bg-[var(--vibs-black-2)] border border-[var(--vibs-border)] p-6 sm:p-8 focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-200 motion-reduce:animate-none"
          >
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-[var(--vibs-border)]">
              <div>
                <p className="label-tracked text-[var(--vibs-gold)] mb-2">Atelier Enquiry</p>
                <DialogPrimitive.Title className="font-serif text-2xl text-[var(--vibs-ivory)]">
                  {product.name}
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="text-xs text-[var(--vibs-muted)] mt-1">
                  {[product.weave, product.color, formatINR(product.price)].filter(Boolean).join(" · ")}
                </DialogPrimitive.Description>
              </div>
              <DialogPrimitive.Close asChild>
                <button
                  type="button"
                  aria-label="Close enquiry form"
                  data-testid="enquiry-close-btn"
                  className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 inline-flex items-center justify-center text-[var(--vibs-ivory)]/80 hover:text-[var(--vibs-gold)]"
                >
                  <X size={20} strokeWidth={1.25} aria-hidden="true" />
                </button>
              </DialogPrimitive.Close>
            </div>

            {enquirySent ? (
              <div data-testid="enquiry-success-state" className="py-10 text-center space-y-5">
                <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]">
                  Your enquiry has been received.
                </p>
                <p className="text-sm text-[var(--vibs-muted)] leading-relaxed max-w-sm mx-auto">
                  Our Varanasi atelier team will respond on your preferred phone or email with details for <span className="text-[var(--vibs-ivory)]">{product.name}</span>.
                </p>
                <DialogPrimitive.Close asChild>
                  <button type="button" className="btn-gold mt-2">
                    Return to Saree
                  </button>
                </DialogPrimitive.Close>
              </div>
            ) : (
              <form onSubmit={submitEnquiry} noValidate className="pt-6 space-y-5">
                <div>
                  <label
                    htmlFor="enquiry-name"
                    className="label-tracked text-[var(--vibs-gold)] block mb-2"
                  >
                    Your Name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="enquiry-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={enquiryForm.name}
                    onChange={(e) => updateEnquiryField("name", e.target.value)}
                    aria-invalid={Boolean(enquiryErrors.name)}
                    aria-describedby={enquiryErrors.name ? "enquiry-name-error" : undefined}
                    data-testid="enquiry-name-input"
                    placeholder="Full name"
                    className="w-full min-h-[44px] bg-[var(--vibs-black)] border border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] px-3.5 py-2.5 text-sm text-[var(--vibs-ivory)] placeholder:text-[var(--vibs-muted)]"
                  />
                  {enquiryErrors.name && (
                    <p id="enquiry-name-error" className="text-xs text-[var(--vibs-gold)] mt-1.5" role="alert">
                      {enquiryErrors.name}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="enquiry-phone"
                      className="label-tracked text-[var(--vibs-gold)] block mb-2"
                    >
                      Phone <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="enquiry-phone"
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      value={enquiryForm.phone}
                      onChange={(e) => updateEnquiryField("phone", e.target.value)}
                      aria-invalid={Boolean(enquiryErrors.phone)}
                      aria-describedby={enquiryErrors.phone ? "enquiry-phone-error" : undefined}
                      data-testid="enquiry-phone-input"
                      placeholder="+91 98765 43210"
                      className="w-full min-h-[44px] bg-[var(--vibs-black)] border border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] px-3.5 py-2.5 text-sm text-[var(--vibs-ivory)] placeholder:text-[var(--vibs-muted)]"
                    />
                    {enquiryErrors.phone && (
                      <p id="enquiry-phone-error" className="text-xs text-[var(--vibs-gold)] mt-1.5" role="alert">
                        {enquiryErrors.phone}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="enquiry-email"
                      className="label-tracked text-[var(--vibs-muted)] block mb-2"
                    >
                      Email (Optional)
                    </label>
                    <input
                      id="enquiry-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      spellCheck={false}
                      value={enquiryForm.email}
                      onChange={(e) => updateEnquiryField("email", e.target.value)}
                      aria-invalid={Boolean(enquiryErrors.email)}
                      aria-describedby={enquiryErrors.email ? "enquiry-email-error" : undefined}
                      data-testid="enquiry-email-input"
                      placeholder="you@example.com"
                      className="w-full min-h-[44px] bg-[var(--vibs-black)] border border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] px-3.5 py-2.5 text-sm text-[var(--vibs-ivory)] placeholder:text-[var(--vibs-muted)]"
                    />
                    {enquiryErrors.email && (
                      <p id="enquiry-email-error" className="text-xs text-[var(--vibs-gold)] mt-1.5" role="alert">
                        {enquiryErrors.email}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="enquiry-message"
                    className="label-tracked text-[var(--vibs-gold)] block mb-2"
                  >
                    Message <span aria-hidden="true">*</span>
                  </label>
                  <textarea
                    id="enquiry-message"
                    name="message"
                    rows={4}
                    required
                    value={enquiryForm.message}
                    onChange={(e) => updateEnquiryField("message", e.target.value)}
                    aria-invalid={Boolean(enquiryErrors.message)}
                    aria-describedby={enquiryErrors.message ? "enquiry-message-error" : undefined}
                    data-testid="enquiry-message-input"
                    className="w-full bg-[var(--vibs-black)] border border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] p-3.5 text-sm text-[var(--vibs-ivory)] leading-relaxed placeholder:text-[var(--vibs-muted)]"
                  />
                  {enquiryErrors.message && (
                    <p id="enquiry-message-error" className="text-xs text-[var(--vibs-gold)] mt-1.5" role="alert">
                      {enquiryErrors.message}
                    </p>
                  )}
                </div>

                <div className="pt-2 flex flex-col-reverse sm:flex-row gap-3">
                  <DialogPrimitive.Close asChild>
                    <button type="button" disabled={enquirySubmitting} className="btn-gold sm:w-auto">
                      Cancel
                    </button>
                  </DialogPrimitive.Close>
                  <button
                    type="submit"
                    disabled={enquirySubmitting}
                    data-testid="enquiry-submit-btn"
                    className="btn-gold-solid flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {enquirySubmitting ? "Sending…" : "Submit Enquiry"}
                  </button>
                </div>
              </form>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
      {/* Collision-free Mobile Sticky Purchase Bar (leaves 16px gap right of left-5 MusicPlayer; hidden over footer & open modals) */}
      {showStickyBar && !lightboxOpen && !enquiryOpen && !cartOpen && (
        <div
          data-testid="mobile-sticky-cta"
          className="lg:hidden fixed left-[5.25rem] right-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] z-[var(--z-floating)] bg-[var(--vibs-black-2)]/95 backdrop-blur-md border border-[var(--vibs-gold)]/45 px-3.5 py-2 flex items-center justify-between gap-3 shadow-2xl"
        >
          <div className="min-w-0">
            <p className="font-serif text-sm text-[var(--vibs-ivory)] truncate">
              {product.name}
            </p>
            <p className="font-serif text-xs text-[var(--vibs-gold)]">
              {formatINR(product.price)}
            </p>
          </div>
          {isInStock ? (
            <button
              type="button"
              onClick={addToBag}
              data-testid="mobile-sticky-add-btn"
              className="btn-gold-solid px-4 py-2.5 shrink-0 text-[10px]"
            >
              Add to Cart
            </button>
          ) : (
            <button
              type="button"
              onClick={openEnquiryModal}
              data-testid="mobile-sticky-enquire-btn"
              className="btn-gold px-4 py-2.5 shrink-0 text-[10px]"
            >
              Enquire
            </button>
          )}
        </div>
      )}
    </main>
  );
}
