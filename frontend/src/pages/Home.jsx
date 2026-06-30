import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { api } from "@/lib/api";
import Logo from "@/components/Logo";
import FadeIn from "@/components/FadeIn";

const HERO_VIDEO = "https://cdn.pixabay.com/video/2023/10/22/186105-877717462_large.mp4";
const HERO_POSTER = "https://images.pexels.com/photos/8112519/pexels-photo-8112519.jpeg";

const formatINR = (n) => `₹ ${n.toLocaleString("en-IN")}`;

export default function Home() {
  const [featured, setFeatured] = useState([]);

  useEffect(() => {
    api.get("/products", { params: { featured: true } })
      .then((r) => setFeatured(r.data.slice(0, 4)))
      .catch(() => {});
  }, []);

  return (
    <main data-testid="home-page" className="bg-[var(--vibs-black)]">
      {/* HERO */}
      <section className="relative h-screen w-full overflow-hidden" data-testid="hero-section">
        <video
          autoPlay
          muted
          loop
          playsInline
          poster={HERO_POSTER}
          className="absolute inset-0 w-full h-full object-cover"
          data-testid="hero-video"
        >
          <source src={HERO_VIDEO} type="video/mp4" />
        </video>
        <div className="absolute inset-0 hero-overlay" />
        <div className="relative z-10 h-full flex flex-col items-center justify-center px-6 text-center">
          <FadeIn delay={200}>
            <p className="label-tracked text-[var(--vibs-gold)] mb-8" data-testid="hero-overline">An Atelier of Kashi</p>
          </FadeIn>
          <FadeIn delay={400}>
            <Logo size="xl" />
          </FadeIn>
          <FadeIn delay={900} className="mt-12 max-w-2xl">
            <p className="font-serif italic text-2xl md:text-3xl text-[var(--vibs-ivory)] leading-relaxed" data-testid="hero-tagline">
              Where the loom remembers the river,<br />and the river remembers the weaver.
            </p>
          </FadeIn>
          <FadeIn delay={1400}>
            <Link to="/shop" className="btn-gold mt-14 inline-flex" data-testid="hero-cta-shop">
              Discover the Collection
            </Link>
          </FadeIn>
        </div>
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-3 animate-pulse">
          <span className="label-tracked text-[var(--vibs-ivory)]/60 text-[10px]">Scroll</span>
          <ChevronDown size={18} className="text-[var(--vibs-gold)]" strokeWidth={1} />
        </div>
      </section>

      {/* BRAND STORY */}
      <section className="py-32 md:py-48 px-6 md:px-12 max-w-[1400px] mx-auto" data-testid="brand-story-section">
        <div className="grid md:grid-cols-12 gap-12 md:gap-20 items-center">
          <FadeIn className="md:col-span-6">
            <div className="aspect-[4/5] overflow-hidden">
              <img
                src="https://images.pexels.com/photos/8112519/pexels-photo-8112519.jpeg"
                alt="Varanasi ghats at dusk"
                className="w-full h-full object-cover"
                loading="lazy"
              />
            </div>
          </FadeIn>
          <FadeIn delay={250} className="md:col-span-6 md:pl-8">
            <p className="label-tracked text-[var(--vibs-gold)] mb-8">Our Beginning</p>
            <h2 className="font-serif text-5xl md:text-6xl text-[var(--vibs-ivory)] leading-[1.1] mb-10">
              Born of the<br />ghats and the loom
            </h2>
            <div className="gold-line w-24 mb-10" />
            <div className="space-y-6 text-[var(--vibs-ivory)]/75 leading-loose max-w-lg">
              <p>
                VIBS is rooted in the narrow lanes of Madanpura — where every morning a thousand looms begin to breathe at once,
                and the air carries the soft percussion of shuttle on warp.
              </p>
              <p>
                Each saree we make begins with a single karigar, an unspun thought, and the patience of the Ganga.
                Forty, sixty, sometimes ninety days later, an heirloom is folded into ivory paper, blessed at the Vishwanath temple, and sent to you.
              </p>
            </div>
            <Link to="/story" className="btn-gold mt-12 inline-flex" data-testid="story-cta">
              Read the Heritage
            </Link>
          </FadeIn>
        </div>
      </section>

      <div className="wave-divider" aria-hidden />

      {/* FEATURED COLLECTION */}
      <section className="py-32 md:py-40 px-6 md:px-12 max-w-[1500px] mx-auto" data-testid="featured-section">
        <FadeIn className="text-center mb-24">
          <p className="label-tracked text-[var(--vibs-gold)] mb-6">The Edit · Spring</p>
          <h2 className="font-serif text-5xl md:text-6xl text-[var(--vibs-ivory)] leading-tight">
            Four sarees<br />for the season of slow light
          </h2>
          <div className="gold-divider mx-auto mt-10" />
        </FadeIn>

        <div className="grid md:grid-cols-2 gap-x-16 gap-y-32">
          {featured.map((p, idx) => (
            <FadeIn key={p.id} delay={idx * 120}>
              <Link to={`/product/${p.id}`} className="block group" data-testid={`featured-product-${p.id}`}>
                <div className={`zoom-on-hover overflow-hidden aspect-[3/4] bg-[var(--vibs-surface)] ${idx % 2 ? "md:mt-24" : ""}`}>
                  {p.images?.[0] && (
                    <img src={p.images[0]} alt={p.name} className="w-full h-full object-cover" loading="lazy" />
                  )}
                </div>
                <div className="mt-8 flex justify-between items-baseline">
                  <div>
                    <p className="label-tracked text-[var(--vibs-muted)]">{p.weave}</p>
                    <h3 className="font-serif text-2xl text-[var(--vibs-ivory)] mt-2 group-hover:text-[var(--vibs-gold)] transition-colors duration-500">{p.name}</h3>
                  </div>
                  <span className="font-serif text-lg text-[var(--vibs-gold)]">{formatINR(p.price)}</span>
                </div>
              </Link>
            </FadeIn>
          ))}
        </div>

        <FadeIn className="text-center mt-32">
          <Link to="/shop" className="btn-gold inline-flex" data-testid="view-collection-cta">View the full collection</Link>
        </FadeIn>
      </section>

      <div className="wave-divider" aria-hidden />

      {/* CRAFTSMANSHIP TEASER */}
      <section className="py-32 md:py-40 px-6 md:px-12 max-w-[1400px] mx-auto" data-testid="craft-teaser-section">
        <div className="grid md:grid-cols-12 gap-12 md:gap-20 items-center">
          <FadeIn className="md:col-span-6 md:order-2">
            <div className="aspect-[4/5] overflow-hidden temple-arch-top">
              <img
                src="https://images.unsplash.com/photo-1597371140946-cfd3dd5a76b9?w=1600&q=85"
                alt="Weaver's hands at loom"
                className="w-full h-full object-cover"
                loading="lazy"
              />
            </div>
          </FadeIn>
          <FadeIn delay={250} className="md:col-span-6 md:order-1 md:pr-8">
            <p className="label-tracked text-[var(--vibs-gold)] mb-8">The Hands Behind</p>
            <h2 className="font-serif text-5xl md:text-6xl text-[var(--vibs-ivory)] leading-[1.1] mb-10">
              Forty hands.<br />Eighty days. One saree.
            </h2>
            <div className="gold-line w-24 mb-10" />
            <p className="text-[var(--vibs-ivory)]/75 leading-loose max-w-lg mb-12">
              From the dyer in Lallapura to the kadhwa karigar in Madanpura to the finisher who folds the saree in ivory tissue —
              every VIBS saree is a quiet collaboration between generations of craftsmen whose names rarely leave the lane.
              We name them here.
            </p>
            <Link to="/craft" className="btn-gold inline-flex" data-testid="craft-cta">
              Meet the karigars
            </Link>
          </FadeIn>
        </div>
      </section>
    </main>
  );
}
