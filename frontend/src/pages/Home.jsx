import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ArrowRight } from "lucide-react";
import { useProducts } from "@/lib/queries";
import { SITE_URL, usePageMeta } from "@/lib/seo";
import Logo from "@/components/Logo";
import FadeIn from "@/components/FadeIn";
import SareeImage from "@/components/SareeImage";

// Temporarily disabled while awaiting a self-hosted VIBS brand film;
// the previous external Pixabay URL returned HTTP 404.
const HERO_VIDEO = "";
const HERO_POSTER = "https://images.pexels.com/photos/8112519/pexels-photo-8112519.jpeg?auto=compress&cs=tinysrgb&w=1600";

const formatINR = (n) => `₹ ${Number(n || 0).toLocaleString("en-IN")}`;

const shouldSkipHeroVideo = () => {
  if (!HERO_VIDEO) return true;
  if (typeof window === "undefined") return false;
  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const saveData = Boolean(navigator.connection && navigator.connection.saveData);
  return reducedMotion || saveData;
};

export default function Home() {
  const { products, isLoading: loadingProducts, isError: productsError, refetch: refetchProducts } = useProducts();
  const [skipVideo, setSkipVideo] = useState(shouldSkipHeroVideo);

  useEffect(() => {
    if (!HERO_VIDEO || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setSkipVideo(shouldSkipHeroVideo());
    if (mq.addEventListener) {
      mq.addEventListener("change", sync);
      return () => mq.removeEventListener("change", sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  // Dynamically prioritize available featured sarees, then available recent sarees,
  // falling back to remaining catalog entries only if none are in stock.
  const featured = useMemo(() => {
    if (!products.length) return [];
    const availableFeatured = products.filter((p) => p.featured && p.in_stock !== false);
    const availableOther = products.filter((p) => !p.featured && p.in_stock !== false);
    const unavailable = products.filter((p) => p.in_stock === false);
    return [...availableFeatured, ...availableOther, ...unavailable].slice(0, 4);
  }, [products]);

  // Dynamic weave & occasion shortcuts derived strictly from live Supabase inventory
  const liveWeaves = useMemo(() => {
    const seen = new Set();
    products.forEach((p) => {
      if (p.weave && p.in_stock !== false) seen.add(p.weave);
    });
    return Array.from(seen).slice(0, 5);
  }, [products]);

  const liveOccasions = useMemo(() => {
    const seen = new Set();
    products.forEach((p) => {
      if (p.occasion && p.in_stock !== false) seen.add(p.occasion);
    });
    return Array.from(seen).slice(0, 4);
  }, [products]);

  // Use authentic saree photography from live inventory for the editorial sections
  // instead of duplicating the Hero poster or showing generic stock imagery.
  const editorialShowcase = useMemo(() => {
    const gallery = [];
    products.forEach((p) => {
      (p.images || []).forEach((url, imgIdx) => {
        if (url && !gallery.some((g) => g.url === url)) {
          gallery.push({
            url,
            productId: p.id,
            name: p.name,
            weave: p.weave,
            isSecondaryAngle: imgIdx > 0,
          });
        }
      });
    });

    // Prefer a secondary angle or a saree not already occupying the first featured slot
    const leadPrimaryUrl = featured[0]?.images?.[0] || "";
    const distinct = gallery.filter((g) => g.url !== leadPrimaryUrl);
    const storyPhoto = distinct[0] || gallery[0] || null;
    const craftPhoto = distinct[1] || distinct[0] || gallery[1] || gallery[0] || null;
    return { storyPhoto, craftPhoto };
  }, [products, featured]);

  const isSingleFeatured = featured.length === 1;
  const isThreeFeatured = featured.length === 3;

  const homeJsonLd = useMemo(() => {
    const org = {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "VIBS Sarees",
      description:
        "Luxury Indian Banarasi sarees rooted in Varanasi's textile heritage.",
    };
    if (SITE_URL) {
      org.url = SITE_URL;
      org.logo = `${SITE_URL}/assets/vibs-temple-icon.png`;
    }
    return org;
  }, []);

  usePageMeta({
    title: "VIBS Sarees — Luxury Banarasi Sarees from Varanasi",
    description:
      "Discover curated Banarasi silk, katan, organza, georgette, and tissue sarees rooted in Varanasi's textile heritage at VIBS Sarees.",
    path: "/",
    image: featured[0]?.images?.[0] || HERO_POSTER,
    type: "website",
    jsonLd: homeJsonLd,
  });

  return (
    <main id="main-content" tabIndex={-1} data-testid="home-page" className="bg-[var(--vibs-black)] focus:outline-none">
      {/* HERO */}
      <section className="relative h-hero w-full overflow-hidden" data-testid="hero-section">
        {skipVideo || !HERO_VIDEO ? (
          <SareeImage
            src={HERO_POSTER}
            variant="hero"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover"
            data-testid="hero-poster"
          />
        ) : (
          <video
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            poster={HERO_POSTER}
            className="absolute inset-0 w-full h-full object-cover"
            data-testid="hero-video"
          >
            <source src={HERO_VIDEO} type="video/mp4" />
          </video>
        )}
        <div className="absolute inset-0 hero-overlay" />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[var(--vibs-black)] via-[var(--vibs-black)]/55 to-transparent"
        />

        <div className="relative z-10 h-full flex flex-col items-center justify-center px-6 py-24 text-center">
          <FadeIn delay={0}>
            <p className="label-tracked text-[var(--vibs-gold)] mb-6 sm:mb-8" data-testid="hero-overline">
              An Atelier of Kashi
            </p>
          </FadeIn>
          <FadeIn delay={120}>
            <Logo size="xl" />
          </FadeIn>
          <FadeIn delay={260} className="mt-8 sm:mt-10 max-w-2xl">
            <h1
              className="font-serif italic text-2xl sm:text-3xl md:text-4xl text-[var(--vibs-ivory)] leading-relaxed font-normal"
              data-testid="hero-tagline"
            >
              Where the loom remembers the river,<br className="hidden sm:inline" /> and the river remembers the weaver.
            </h1>
          </FadeIn>
          <FadeIn delay={400} className="mt-10 sm:mt-12 flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto">
            <Link to="/shop" className="btn-gold-solid w-full sm:w-auto" data-testid="hero-cta-shop">
              Discover the Collection
            </Link>
            <Link to="/story" className="btn-gold w-full sm:w-auto" data-testid="hero-cta-story">
              Our Heritage
            </Link>
          </FadeIn>
        </div>

        <div
          aria-hidden="true"
          className="absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2 animate-pulse motion-reduce:animate-none"
        >
          <span className="label-tracked text-[var(--vibs-ivory)]/60 text-[10px]">Scroll</span>
          <ChevronDown size={16} className="text-[var(--vibs-gold)]" strokeWidth={1} />
        </div>
      </section>

      {/* FEATURED COLLECTION — Live Inventory First */}
      <section
        className="py-20 sm:py-28 md:py-36 px-5 sm:px-8 md:px-12 max-w-[1500px] mx-auto"
        data-testid="featured-section"
      >
        <FadeIn className="text-center mb-14 sm:mb-20">
          <p className="label-tracked text-[var(--vibs-gold)] mb-4">The Curated Edit</p>
          <h2 className="font-serif text-4xl sm:text-5xl md:text-6xl text-[var(--vibs-ivory)] leading-[1.08]">
            Handpicked from the Atelier
          </h2>
          <div className="gold-divider mx-auto mt-8" />
        </FadeIn>

        {/* Dynamic collection shortcuts derived strictly from available live products */}
        {(liveWeaves.length > 1 || liveOccasions.length > 1) && (
          <div
            data-testid="home-collection-shortcuts"
            className="mb-14 sm:mb-20 flex flex-wrap items-center justify-center gap-3"
          >
            {liveWeaves.map((weave) => (
              <Link
                key={`weave-${weave}`}
                to="/shop"
                state={{ weave }}
                className="label-tracked min-h-[40px] px-4 inline-flex items-center border border-[var(--vibs-border)] text-[var(--vibs-ivory)]/80 hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
              >
                {weave}
              </Link>
            ))}
            {liveOccasions.map((occasion) => (
              <Link
                key={`occ-${occasion}`}
                to="/shop"
                state={{ occasion }}
                className="label-tracked min-h-[40px] px-4 inline-flex items-center border border-[var(--vibs-border)]/70 bg-[var(--vibs-black-2)] text-[var(--vibs-ivory)]/70 hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
              >
                {occasion}
              </Link>
            ))}
          </div>
        )}

        {loadingProducts ? (
          <div
            role="status"
            aria-label="Loading curated sarees"
            className="grid grid-cols-1 md:grid-cols-2 gap-x-12 lg:gap-x-16 gap-y-16"
          >
            {[0, 1].map((slot) => (
              <div key={slot} className="space-y-5" aria-hidden="true">
                <div className="aspect-[3/4] bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/40" />
                <div className="h-4 w-32 bg-[var(--vibs-surface)]" />
                <div className="h-6 w-56 bg-[var(--vibs-surface)]" />
              </div>
            ))}
          </div>
        ) : productsError ? (
          <div
            role="alert"
            data-testid="featured-error-state"
            className="max-w-xl mx-auto text-center border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] px-8 py-16"
          >
            <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/80">
              Unable to reach the atelier right now.
            </p>
            <p className="text-sm text-[var(--vibs-muted)] mt-4 leading-relaxed">
              Please check your connection and try loading our sarees again.
            </p>
            <button
              type="button"
              onClick={() => refetchProducts()}
              className="btn-gold mt-8 inline-flex"
            >
              Try Again
            </button>
          </div>
        ) : featured.length === 0 ? (
          <div
            data-testid="featured-empty-state"
            className="max-w-xl mx-auto text-center border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] px-8 py-16"
          >
            <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/80">
              Our newest weaves are currently being prepared for viewing.
            </p>
            <p className="text-sm text-[var(--vibs-muted)] mt-4 leading-relaxed">
              Visit the collection page or reach our atelier directly for private assistance.
            </p>
            <Link to="/shop" className="btn-gold mt-8 inline-flex">
              Visit the Collection
            </Link>
          </div>
        ) : isSingleFeatured ? (
          /* Single-piece magazine showcase when 1 saree is live */
          (() => {
            const piece = featured[0];
            return (
              <FadeIn>
                <div
                  data-testid={`featured-product-${piece.id}`}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center border border-[var(--vibs-border)]/70 bg-[var(--vibs-black-2)] p-6 sm:p-10 lg:p-12"
                >
                  <Link
                    to={`/product/${piece.id}`}
                    className="lg:col-span-6 block group"
                  >
                    <div className="relative zoom-on-hover overflow-hidden aspect-[3/4] bg-[var(--vibs-surface)]">
                      {piece.images?.[0] ? (
                        <SareeImage
                          src={piece.images[0]}
                          variant="card"
                          alt={piece.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center px-6 text-center">
                          <span className="label-tracked text-[var(--vibs-muted)] text-[10px]">
                            Photograph coming soon
                          </span>
                        </div>
                      )}
                      {piece.in_stock === false && (
                        <span className="absolute top-4 left-4 bg-black/80 border border-[var(--vibs-border)] px-3 py-1.5 label-tracked text-[10px] text-[var(--vibs-ivory)]/85">
                          Unavailable
                        </span>
                      )}
                    </div>
                  </Link>
                  <div className="lg:col-span-6 space-y-6">
                    <p className="label-tracked text-[var(--vibs-gold)]">
                      {[piece.weave, piece.color, piece.occasion].filter(Boolean).join(" · ")}
                    </p>
                    <h3 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-[var(--vibs-ivory)] leading-[1.1]">
                      {piece.name}
                    </h3>
                    <p className="font-serif text-2xl text-[var(--vibs-gold)]">
                      {formatINR(piece.price)}
                    </p>
                    <div className="gold-line w-20" />
                    {piece.short_description && (
                      <p className="font-serif italic text-lg text-[var(--vibs-ivory)]/80 leading-relaxed">
                        {piece.short_description}
                      </p>
                    )}
                    <div className="pt-2 flex flex-col sm:flex-row gap-4">
                      <Link to={`/product/${piece.id}`} className="btn-gold-solid">
                        Inspect Saree
                      </Link>
                      <Link to="/shop" className="btn-gold">
                        Full Collection
                      </Link>
                    </div>
                  </div>
                </div>
              </FadeIn>
            );
          })()
        ) : (
          <div
            className={
              isThreeFeatured
                ? "grid grid-cols-1 md:grid-cols-3 gap-x-10 gap-y-16"
                : "grid grid-cols-1 md:grid-cols-2 gap-x-12 lg:gap-x-16 gap-y-20 md:gap-y-28"
            }
          >
            {featured.map((p, idx) => (
              <FadeIn key={p.id} delay={idx * 100}>
                <Link to={`/product/${p.id}`} className="block group" data-testid={`featured-product-${p.id}`}>
                  <div
                    className={`relative zoom-on-hover overflow-hidden aspect-[3/4] bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/40 ${
                      !isThreeFeatured && idx % 2 ? "md:mt-20" : ""
                    }`}
                  >
                    {p.images?.[0] ? (
                      <SareeImage
                        src={p.images[0]}
                        variant={isThreeFeatured ? "related" : "card"}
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
                      <span className="absolute top-4 left-4 bg-black/80 border border-[var(--vibs-border)] px-3 py-1.5 label-tracked text-[10px] text-[var(--vibs-ivory)]/85">
                        Unavailable
                      </span>
                    )}
                  </div>
                  <div className="mt-6 sm:mt-8 flex justify-between items-baseline gap-4">
                    <div className="min-w-0">
                      <p className="label-tracked text-[var(--vibs-muted)] truncate">
                        {[p.weave, p.color, p.occasion].filter(Boolean).join(" · ")}
                      </p>
                      <h3 className="font-serif text-2xl text-[var(--vibs-ivory)] mt-2 group-hover:text-[var(--vibs-gold)] transition-colors duration-300 truncate">
                        {p.name}
                      </h3>
                    </div>
                    <span className="font-serif text-lg text-[var(--vibs-gold)] shrink-0">
                      {formatINR(p.price)}
                    </span>
                  </div>
                </Link>
              </FadeIn>
            ))}
          </div>
        )}

        <FadeIn className="text-center mt-16 sm:mt-24">
          <Link to="/shop" className="btn-gold inline-flex" data-testid="view-collection-cta">
            View the Full Collection
            <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </FadeIn>
      </section>

      <div className="wave-divider" aria-hidden="true" />

      {/* BRAND STORY — Grounded Indian Heritage Storytelling */}
      <section
        className="py-20 sm:py-28 md:py-36 px-5 sm:px-8 md:px-12 max-w-[1400px] mx-auto"
        data-testid="brand-story-section"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-12 md:gap-16 lg:gap-20 items-center">
          <FadeIn className="md:col-span-6">
            {editorialShowcase.storyPhoto ? (
              <Link
                to={`/product/${editorialShowcase.storyPhoto.productId}`}
                className="block group"
              >
                <div className="aspect-[4/5] overflow-hidden bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/50 zoom-on-hover">
                  <SareeImage
                    src={editorialShowcase.storyPhoto.url}
                    variant="editorial"
                    alt={editorialShowcase.storyPhoto.name || "VIBS Sarees drape detail"}
                    className="w-full h-full object-cover"
                  />
                </div>
                {editorialShowcase.storyPhoto.name && (
                  <p className="label-tracked text-[var(--vibs-muted)] mt-4">
                    Featured detail · {editorialShowcase.storyPhoto.name}
                  </p>
                )}
              </Link>
            ) : (
              <div className="aspect-[4/5] border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] flex flex-col items-center justify-center p-10 text-center">
                <Logo size="md" />
                <div className="gold-line w-20 my-8" />
                <p className="font-serif italic text-xl text-[var(--vibs-ivory)]/75 max-w-xs leading-relaxed">
                  Rooted in the weaving traditions of Kashi.
                </p>
              </div>
            )}
          </FadeIn>

          <FadeIn delay={180} className="md:col-span-6 md:pl-4 lg:pl-8">
            <p className="label-tracked text-[var(--vibs-gold)] mb-6">Our Heritage</p>
            <h2 className="font-serif text-4xl sm:text-5xl md:text-6xl text-[var(--vibs-ivory)] leading-[1.1] mb-8">
              Born of the<br />ghats and the loom
            </h2>
            <div className="gold-line w-24 mb-8" />
            <div className="space-y-5 text-[var(--vibs-ivory)]/75 leading-loose max-w-lg text-sm sm:text-base">
              <p>
                VIBS Sarees draws inspiration from the enduring weaving traditions of Varanasi — where silk, zari, and unhurried handwork have shaped heirloom Indian textiles for generations.
              </p>
              <p>
                Every saree in our collection is chosen for the weight of its drape, the clarity of its motifs, and its quiet presence across bridal, festive, and intimate celebrations.
              </p>
            </div>
            <Link to="/story" className="btn-gold mt-10 inline-flex" data-testid="story-cta">
              Read the Heritage
            </Link>
          </FadeIn>
        </div>
      </section>

      <div className="wave-divider" aria-hidden="true" />

      {/* CRAFTSMANSHIP TEASER */}
      <section
        className="py-20 sm:py-28 md:py-36 px-5 sm:px-8 md:px-12 max-w-[1400px] mx-auto"
        data-testid="craft-teaser-section"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-12 md:gap-16 lg:gap-20 items-center">
          <FadeIn className="md:col-span-6 md:order-2">
            <div className="aspect-[4/5] overflow-hidden temple-arch-top bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/50">
              {editorialShowcase.craftPhoto ? (
                <SareeImage
                  src={editorialShowcase.craftPhoto.url}
                  variant="editorial"
                  alt={
                    editorialShowcase.craftPhoto.name
                      ? `${editorialShowcase.craftPhoto.name} weave detail`
                      : "Banarasi saree weave detail"
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-10 text-center bg-[var(--vibs-black-2)]">
                  <p className="label-tracked text-[var(--vibs-gold)] mb-4">Kashi Craft</p>
                  <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/80 max-w-xs leading-relaxed">
                    Silk, zari, and the stillness of traditional Indian handcraft.
                  </p>
                </div>
              )}
            </div>
          </FadeIn>

          <FadeIn delay={180} className="md:col-span-6 md:order-1 md:pr-4 lg:pr-8">
            <p className="label-tracked text-[var(--vibs-gold)] mb-6">The Craft</p>
            <h2 className="font-serif text-4xl sm:text-5xl md:text-6xl text-[var(--vibs-ivory)] leading-[1.1] mb-8">
              Woven to be kept,<br />worn, and remembered
            </h2>
            <div className="gold-line w-24 mb-8" />
            <p className="text-[var(--vibs-ivory)]/75 leading-loose max-w-lg mb-10 text-sm sm:text-base">
              From the richness of Banarasi silk and katan to the whisper of organza and tissue, Indian saree craft honours patience in every border and pallu. Explore the weaves that define our atelier or connect with us for personal styling guidance.
            </p>
            <div className="flex flex-col sm:flex-row gap-4">
              <Link to="/craft" className="btn-gold inline-flex" data-testid="craft-cta">
                Explore the Craft
              </Link>
              <Link to="/shop" className="btn-gold-solid inline-flex">
                Shop Sarees
              </Link>
            </div>
          </FadeIn>
        </div>
      </section>
    </main>
  );
}
