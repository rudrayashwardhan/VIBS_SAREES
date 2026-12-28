import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import FadeIn from "@/components/FadeIn";
import Logo from "@/components/Logo";
import SareeImage from "@/components/SareeImage";
import { useProducts } from "@/lib/queries";
import { usePageMeta } from "@/lib/seo";

export default function Story() {
  const { products } = useProducts();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const showcasePhotos = useMemo(() => {
    const unique = [];
    products.forEach((p) => {
      (p.images || []).forEach((url) => {
        if (url && !unique.some((u) => u.url === url)) {
          unique.push({ url, name: p.name, productId: p.id });
        }
      });
    });
    return unique.slice(0, 2);
  }, [products]);

  const firstPhoto = showcasePhotos[0] || null;
  const secondPhoto = showcasePhotos[1] || showcasePhotos[0] || null;

  usePageMeta({
    title: "Our Heritage — VIBS Sarees",
    description:
      "Explore the Kashi textile heritage and philosophy behind VIBS Sarees — celebrating Indian silk, zari artistry, and timeless saree silhouettes.",
    path: "/story",
    image: firstPhoto?.url || "",
    type: "website",
  });

  return (
    <main id="main-content" tabIndex={-1} data-testid="story-page" className="bg-[var(--vibs-black)] pt-28 md:pt-32 focus:outline-none">
      <section className="max-w-[1200px] mx-auto px-5 sm:px-6 md:px-12 py-12 md:py-24 text-center">
        <FadeIn>
          <p className="label-tracked text-[var(--vibs-gold)] mb-5">Our Heritage</p>
          <h1 className="font-serif text-4xl sm:text-5xl md:text-7xl text-[var(--vibs-ivory)] leading-[1.06]">
            A river. A loom.<br />A living Indian textile tradition.
          </h1>
          <div className="gold-divider mx-auto mt-10" />
        </FadeIn>
      </section>

      <section className="max-w-[1100px] mx-auto px-5 sm:px-6 md:px-12 py-12 md:py-16 grid md:grid-cols-2 gap-12 items-center">
        <FadeIn>
          {firstPhoto ? (
            <Link to={`/product/${firstPhoto.productId}`} className="block group">
              <div className="aspect-[4/5] overflow-hidden bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/50 zoom-on-hover">
                <SareeImage
                  src={firstPhoto.url}
                  variant="editorial"
                  loading="eager"
                  fetchPriority="high"
                  alt={firstPhoto.name || "VIBS Sarees heritage drape"}
                  className="w-full h-full object-cover"
                />
              </div>
              {firstPhoto.name && (
                <p className="label-tracked text-[var(--vibs-muted)] mt-4">
                  From the collection · {firstPhoto.name}
                </p>
              )}
            </Link>
          ) : (
            <div className="aspect-[4/5] border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] flex flex-col items-center justify-center p-10 text-center">
              <Logo size="md" />
              <div className="gold-line w-20 my-8" />
              <p className="font-serif italic text-xl text-[var(--vibs-ivory)]/75 max-w-xs leading-relaxed">
                Inspired by the timeless silk and zari traditions of Kashi.
              </p>
            </div>
          )}
        </FadeIn>

        <FadeIn delay={160}>
          <p className="font-serif italic text-2xl sm:text-3xl text-[var(--vibs-ivory)] leading-relaxed mb-8">
            “Where the loom remembers the river, and the river remembers the weaver.”
          </p>
          <div className="space-y-6 text-[var(--vibs-ivory)]/75 leading-loose text-sm sm:text-base">
            <p>
              Varanasi has long stood at the heart of India’s ceremonial weaving heritage — celebrated for luminous silks, intricate zari motifs, and drapes designed to be treasured across generations.
            </p>
            <p>
              VIBS Sarees honours that visual language with a quiet, deliberate sensibility: deep obsidian tones, antique gold highlights, and curated silhouettes suited to bridal, festive, and intimate gatherings.
            </p>
          </div>
        </FadeIn>
      </section>

      <div className="wave-divider my-16 md:my-24" aria-hidden="true" />

      <section className="max-w-[1100px] mx-auto px-5 sm:px-6 md:px-12 py-12 md:py-16 grid md:grid-cols-2 gap-12 items-center">
        <FadeIn className="md:order-2">
          {secondPhoto ? (
            <div className="aspect-[4/5] overflow-hidden temple-arch-top bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/50">
              <SareeImage
                src={secondPhoto.url}
                variant="editorial"
                alt={secondPhoto.name ? `${secondPhoto.name} detail` : "VIBS Sarees silk detail"}
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="aspect-[4/5] temple-arch-top border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] flex flex-col items-center justify-center p-10 text-center">
              <p className="label-tracked text-[var(--vibs-gold)] mb-4">VIBS Sarees</p>
              <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/80 max-w-xs leading-relaxed">
                Curated with patience for celebrations that endure.
              </p>
            </div>
          )}
        </FadeIn>

        <FadeIn delay={160} className="md:order-1">
          <p className="label-tracked text-[var(--vibs-gold)] mb-5">Our Philosophy</p>
          <h2 className="font-serif text-3xl sm:text-4xl text-[var(--vibs-ivory)] leading-tight mb-8">
            Restraint, grace, and enduring presence
          </h2>
          <div className="space-y-6 text-[var(--vibs-ivory)]/75 leading-loose text-sm sm:text-base">
            <p>
              Rather than chasing fleeting seasonal trends, VIBS Sarees focuses on timeless Indian sarees — pieces chosen for the richness of their weave, the balance of colour, and the confidence of their drape.
            </p>
            <p>
              Whether you are selecting a bridal heirloom or a luminous evening saree, our atelier is available for personal enquiries to help you find the right piece.
            </p>
          </div>
        </FadeIn>
      </section>

      <section className="text-center py-20 md:py-28 px-5 flex flex-col sm:flex-row items-center justify-center gap-4">
        <FadeIn className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link to="/shop" className="btn-gold-solid inline-flex" data-testid="story-shop-cta">
            Discover the Collection
          </Link>
          <Link to="/craft" className="btn-gold inline-flex">
            Explore the Craft
          </Link>
        </FadeIn>
      </section>
    </main>
  );
}
