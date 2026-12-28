import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import FadeIn from "@/components/FadeIn";
import SareeImage from "@/components/SareeImage";
import { useProducts } from "@/lib/queries";
import { usePageMeta } from "@/lib/seo";

const CRAFT_PILLARS = [
  {
    overline: "Weave & Structure",
    title: "The architecture of the drape",
    body: "From structured Banarasi silks and pure katan to whisper-light organza, georgette, and luminous tissue, the character of a saree begins with how warp and weft meet. Weave density defines both silhouette and presence.",
  },
  {
    overline: "Motif & Zari",
    title: "Ornamentation with restraint",
    body: "Classic Indian motifs — floral vines, delicate buttis, and richly framed borders and pallus — give every saree its visual rhythm. Fine metallic zari work catches candlelight softly without overwhelming the silk beneath.",
  },
  {
    overline: "Occasion & Longevity",
    title: "Dressing for moments that stay",
    body: "A cherished saree moves effortlessly from ceremony to memory. Explore our live collection by weave, colour, and occasion, or reach out directly on any product page for personal drape and care guidance.",
  },
];

export default function Craft() {
  const { products } = useProducts();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const photos = useMemo(() => {
    const unique = [];
    products.forEach((p) => {
      (p.images || []).forEach((url) => {
        if (url && !unique.some((u) => u.url === url)) {
          unique.push({ url, name: p.name, productId: p.id });
        }
      });
    });
    return unique.slice(0, 3);
  }, [products]);

  usePageMeta({
    title: "The Craft — VIBS Sarees",
    description:
      "Discover the weaves, zari motifs, and drape artistry that define Indian Banarasi sarees at VIBS Sarees.",
    path: "/craft",
    image: photos[0]?.url || "",
    type: "website",
  });

  return (
    <main id="main-content" tabIndex={-1} data-testid="craft-page" className="bg-[var(--vibs-black)] pt-28 md:pt-32 focus:outline-none">
      <section className="max-w-[1200px] mx-auto px-5 sm:px-6 md:px-12 text-center py-12 md:py-20">
        <FadeIn>
          <p className="label-tracked text-[var(--vibs-gold)] mb-5">The Craft</p>
          <h1 className="font-serif text-4xl sm:text-5xl md:text-7xl text-[var(--vibs-ivory)] leading-[1.06]">
            The quiet details<br />that define a saree
          </h1>
          <div className="gold-divider mx-auto mt-10" />
        </FadeIn>
      </section>

      <section className="max-w-[1400px] mx-auto px-5 sm:px-6 md:px-12 py-12 md:py-16 space-y-24 md:space-y-32">
        {CRAFT_PILLARS.map((pillar, idx) => {
          const photo = photos[idx] || photos[0] || null;
          return (
            <FadeIn key={pillar.title}>
              <div
                className={`grid md:grid-cols-12 gap-10 md:gap-16 lg:gap-20 items-center ${
                  idx % 2 ? "md:[&>*:first-child]:order-2" : ""
                }`}
              >
                <div className="md:col-span-6">
                  {photo ? (
                    <Link to={`/product/${photo.productId}`} className="block group">
                      <div className="aspect-[4/5] overflow-hidden bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/50 zoom-on-hover">
                        <SareeImage
                          src={photo.url}
                          variant="editorial"
                          loading={idx === 0 ? "eager" : "lazy"}
                          fetchPriority={idx === 0 ? "high" : "auto"}
                          alt={photo.name ? `${photo.name} — ${pillar.overline}` : pillar.overline}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      {photo.name && (
                        <p className="label-tracked text-[var(--vibs-muted)] mt-4">
                          Seen in · {photo.name}
                        </p>
                      )}
                    </Link>
                  ) : (
                    <div className="aspect-[4/5] border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] flex flex-col items-center justify-center p-10 text-center">
                      <p className="label-tracked text-[var(--vibs-gold)] mb-4">{pillar.overline}</p>
                      <div className="gold-line w-16 my-4" />
                      <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/80 max-w-xs leading-relaxed">
                        {pillar.title}
                      </p>
                    </div>
                  )}
                </div>

                <div className="md:col-span-6">
                  <p className="label-tracked text-[var(--vibs-gold)] mb-5">{pillar.overline}</p>
                  <h2 className="font-serif text-3xl sm:text-4xl md:text-5xl text-[var(--vibs-ivory)] leading-[1.12] mb-8">
                    {pillar.title}
                  </h2>
                  <div className="gold-line w-16 mb-8" />
                  <p className="text-[var(--vibs-ivory)]/75 leading-loose max-w-lg text-sm sm:text-base">
                    {pillar.body}
                  </p>
                </div>
              </div>
            </FadeIn>
          );
        })}
      </section>

      <section className="max-w-[1100px] mx-auto px-5 sm:px-6 md:px-12 py-20 md:py-28 text-center">
        <FadeIn>
          <p className="font-serif italic text-xl sm:text-2xl text-[var(--vibs-ivory)]/80 leading-relaxed max-w-2xl mx-auto">
            Explore our current sarees to experience each weave and palette up close.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link to="/shop" className="btn-gold-solid inline-flex" data-testid="craft-shop-cta">
              Discover the Collection
            </Link>
            <Link to="/story" className="btn-gold inline-flex">
              Read Our Heritage
            </Link>
          </div>
        </FadeIn>
      </section>
    </main>
  );
}
