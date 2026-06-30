import FadeIn from "@/components/FadeIn";
import { Link } from "react-router-dom";

export default function Story() {
  return (
    <main data-testid="story-page" className="bg-[var(--vibs-black)] pt-32">
      <section className="max-w-[1200px] mx-auto px-6 md:px-12 py-16 md:py-24 text-center">
        <FadeIn>
          <p className="label-tracked text-[var(--vibs-gold)] mb-6">Our Heritage</p>
          <h1 className="font-serif text-5xl md:text-7xl text-[var(--vibs-ivory)] leading-[1.05]">
            A river. A loom.<br />A city that does not forget.
          </h1>
          <div className="gold-divider mx-auto mt-12" />
        </FadeIn>
      </section>

      <section className="max-w-[1100px] mx-auto px-6 md:px-12 py-16 grid md:grid-cols-2 gap-12 items-center">
        <FadeIn>
          <div className="aspect-[4/5] overflow-hidden">
            <img src="https://images.pexels.com/photos/8112519/pexels-photo-8112519.jpeg" alt="Varanasi ghats" className="w-full h-full object-cover" />
          </div>
        </FadeIn>
        <FadeIn delay={200}>
          <p className="font-serif italic text-2xl text-[var(--vibs-ivory)] leading-relaxed mb-8">
            "Kashi has been weaving for a thousand years. We simply listen."
          </p>
          <div className="space-y-6 text-[var(--vibs-ivory)]/75 leading-loose">
            <p>
              The first Banarasi looms are said to have arrived with the Mughal weavers in the sixteenth century — drawn to the city by the river, the silk routes, and a stillness that suited their trade.
            </p>
            <p>
              Today, the lanes of Madanpura, Lallapura and Alaipura still resound with the soft beat of the pit-loom — a sound that has not changed in four hundred years.
            </p>
          </div>
        </FadeIn>
      </section>

      <div className="wave-divider my-24" aria-hidden />

      <section className="max-w-[1100px] mx-auto px-6 md:px-12 py-16 grid md:grid-cols-2 gap-12 items-center">
        <FadeIn className="md:order-2">
          <div className="aspect-[4/5] overflow-hidden temple-arch-top">
            <img src="https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=1600&q=85" alt="Banarasi silk" className="w-full h-full object-cover" />
          </div>
        </FadeIn>
        <FadeIn delay={200} className="md:order-1">
          <p className="label-tracked text-[var(--vibs-gold)] mb-6">The VIBS Way</p>
          <h2 className="font-serif text-4xl text-[var(--vibs-ivory)] leading-tight mb-8">
            Slow, sworn, single-loom
          </h2>
          <div className="space-y-6 text-[var(--vibs-ivory)]/75 leading-loose">
            <p>
              We do not weave for season. We weave by commission, by request, by quiet preference. Each saree is signed at the back of its pallu with the karigar's initials and the date of the last shuttle.
            </p>
            <p>
              Real silver-gilt zari. Pure katan warp. No power loom, no shortcut, no compromise. If a saree takes ninety days, it takes ninety days.
            </p>
          </div>
        </FadeIn>
      </section>

      <section className="text-center py-32">
        <FadeIn>
          <Link to="/shop" className="btn-gold inline-flex" data-testid="story-shop-cta">Enter the Collection</Link>
        </FadeIn>
      </section>
    </main>
  );
}
