import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import FadeIn from "@/components/FadeIn";

const formatINR = (n) => `₹ ${n.toLocaleString("en-IN")}`;

const FILTER_KEYS = ["weave", "color", "occasion"];

export default function Shop() {
  const [products, setProducts] = useState([]);
  const [filters, setFilters] = useState({ weave: "All", color: "All", occasion: "All" });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/products").then((r) => {
      setProducts(r.data);
      setLoading(false);
    });
  }, []);

  const options = useMemo(() => {
    const opts = { weave: new Set(), color: new Set(), occasion: new Set() };
    products.forEach((p) => {
      opts.weave.add(p.weave);
      opts.color.add(p.color);
      opts.occasion.add(p.occasion);
    });
    return {
      weave: ["All", ...Array.from(opts.weave)],
      color: ["All", ...Array.from(opts.color)],
      occasion: ["All", ...Array.from(opts.occasion)],
    };
  }, [products]);

  const filtered = products.filter((p) =>
    FILTER_KEYS.every((k) => filters[k] === "All" || p[k] === filters[k])
  );

  return (
    <main data-testid="shop-page" className="bg-[var(--vibs-black)] pt-32">
      <section className="max-w-[1500px] mx-auto px-6 md:px-12">
        {/* Header */}
        <FadeIn className="text-center mb-20">
          <p className="label-tracked text-[var(--vibs-gold)] mb-6">The Collection</p>
          <h1 className="font-serif text-5xl md:text-7xl text-[var(--vibs-ivory)] leading-[1.05]">
            Every saree, a season<br />of patient handwork
          </h1>
          <div className="gold-divider mx-auto mt-10" />
        </FadeIn>

        {/* Filters */}
        <div className="border-t border-b border-[var(--vibs-border)] py-8 mb-24" data-testid="filters-bar">
          <div className="flex flex-col gap-8 md:flex-row md:gap-12 md:justify-center md:items-center">
            {FILTER_KEYS.map((key) => (
              <div key={key} className="flex flex-col md:flex-row md:items-center gap-3">
                <span className="label-tracked text-[var(--vibs-muted)] md:mr-4 capitalize">{key}</span>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {options[key].map((opt) => (
                    <button
                      key={opt}
                      onClick={() => setFilters((f) => ({ ...f, [key]: opt }))}
                      data-testid={`filter-${key}-${opt.toLowerCase().replace(/\s+/g, "-")}`}
                      className={`label-tracked transition-colors duration-300 pb-1 ${
                        filters[key] === opt
                          ? "text-[var(--vibs-gold)] border-b border-[var(--vibs-gold)]"
                          : "text-[var(--vibs-ivory)]/60 hover:text-[var(--vibs-ivory)]"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <p className="text-center label-tracked text-[var(--vibs-muted)] py-32">Loading the atelier…</p>
        ) : filtered.length === 0 ? (
          <p className="text-center font-serif italic text-[var(--vibs-ivory)]/60 py-32 text-xl">
            No sarees match this edit. Adjust the filters above.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-16 gap-y-28 pb-32">
            {filtered.map((p, idx) => (
              <FadeIn key={p.id} delay={(idx % 4) * 100}>
                <Link to={`/product/${p.id}`} className="block group" data-testid={`product-card-${p.id}`}>
                  <div className="zoom-on-hover overflow-hidden aspect-[3/4] bg-[var(--vibs-surface)]">
                    {p.images?.[0] && (
                      <img src={p.images[0]} alt={p.name} className="w-full h-full object-cover" loading="lazy" />
                    )}
                  </div>
                  <div className="mt-8 flex justify-between items-baseline">
                    <div>
                      <p className="label-tracked text-[var(--vibs-muted)]">{p.weave} · {p.occasion}</p>
                      <h3 className="font-serif text-2xl text-[var(--vibs-ivory)] mt-2 group-hover:text-[var(--vibs-gold)] transition-colors duration-500">{p.name}</h3>
                    </div>
                    <span className="font-serif text-lg text-[var(--vibs-gold)]">{formatINR(p.price)}</span>
                  </div>
                </Link>
              </FadeIn>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
