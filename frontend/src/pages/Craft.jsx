import FadeIn from "@/components/FadeIn";

const KARIGARS = [
  {
    name: "Mohammad Ishtiyaq",
    role: "Master Weaver · Kadhwa",
    years: 42,
    quote: "I learned the loom at nine. My grandfather's loom. I have not left it since.",
    image: "https://images.unsplash.com/photo-1597371140946-cfd3dd5a76b9?w=1200&q=85",
  },
  {
    name: "Shabbir Ansari",
    role: "Naqsha — Pattern Designer",
    years: 36,
    quote: "Every saree begins as a drawing on graph paper. Twelve thousand squares for one pallu.",
    image: "https://images.unsplash.com/photo-1583391733956-6c78276477e1?w=1200&q=85",
  },
  {
    name: "Rashida Begum",
    role: "Zari Finisher",
    years: 28,
    quote: "I trim the loose ends. I check every motif. I am the last hand before it leaves us.",
    image: "https://images.unsplash.com/photo-1610030181087-540017dc9d61?w=1200&q=85",
  },
];

export default function Craft() {
  return (
    <main data-testid="craft-page" className="bg-[var(--vibs-black)] pt-32">
      <section className="max-w-[1200px] mx-auto px-6 md:px-12 text-center pb-16">
        <FadeIn>
          <p className="label-tracked text-[var(--vibs-gold)] mb-6">The Karigars</p>
          <h1 className="font-serif text-5xl md:text-7xl text-[var(--vibs-ivory)] leading-[1.05]">
            The hands<br />we owe everything to
          </h1>
          <div className="gold-divider mx-auto mt-12" />
        </FadeIn>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-12 py-16 space-y-32">
        {KARIGARS.map((k, idx) => (
          <FadeIn key={k.name}>
            <div className={`grid md:grid-cols-12 gap-12 md:gap-20 items-center ${idx % 2 ? "md:[&>*:first-child]:order-2" : ""}`}>
              <div className="md:col-span-6">
                <div className="aspect-[4/5] overflow-hidden">
                  <img src={k.image} alt={k.name} className="w-full h-full object-cover" loading="lazy" />
                </div>
              </div>
              <div className="md:col-span-6">
                <p className="label-tracked text-[var(--vibs-gold)] mb-6">{k.role}</p>
                <h2 className="font-serif text-4xl md:text-5xl text-[var(--vibs-ivory)] mb-4">{k.name}</h2>
                <p className="label-tracked text-[var(--vibs-muted)] mb-10">{k.years} years on the loom</p>
                <div className="gold-line w-16 mb-10" />
                <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/85 leading-relaxed max-w-lg">
                  "{k.quote}"
                </p>
              </div>
            </div>
          </FadeIn>
        ))}
      </section>

      <section className="max-w-[1100px] mx-auto px-6 md:px-12 py-32 text-center">
        <FadeIn>
          <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/75 leading-relaxed max-w-2xl mx-auto">
            Twelve families. Forty karigars. One small lane in Varanasi. Every VIBS saree is a thank-you note to them.
          </p>
        </FadeIn>
      </section>
    </main>
  );
}
