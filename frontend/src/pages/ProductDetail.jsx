import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api, buildWhatsAppLink } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { startRazorpayCheckout } from "@/lib/razorpay";
import { toast } from "sonner";
import FadeIn from "@/components/FadeIn";

const formatINR = (n) => `₹ ${n.toLocaleString("en-IN")}`;

export default function ProductDetail() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [activeImg, setActiveImg] = useState(0);
  const [waNumber, setWaNumber] = useState("");
  const [related, setRelated] = useState([]);
  const { addItem } = useCart();

  useEffect(() => {
    api.get(`/products/${id}`).then((r) => {
      setProduct(r.data);
      setActiveImg(0);
    });
    api.get("/config").then((r) => setWaNumber(r.data.whatsapp)).catch(() => {});
    api.get("/products").then((r) => setRelated(r.data.filter((p) => p.id !== id).slice(0, 3)));
  }, [id]);

  if (!product) {
    return <main className="pt-32 min-h-screen flex items-center justify-center"><p className="label-tracked text-[var(--vibs-muted)]">Loading…</p></main>;
  }

  const enquireSingle = () => {
    const msg = `Namaste VIBS Saree atelier,\n\nI would like to enquire about "${product.name}" (${product.weave}) — ${formatINR(product.price)}.\n\nKindly share availability and details.`;
    window.open(buildWhatsAppLink(waNumber, msg), "_blank");
  };

  const addToBag = () => {
    addItem(product);
    toast.success(`${product.name} added to your selections.`);
  };

  const payAndReserve = () => {
    startRazorpayCheckout({
      items: [{
        product_id: product.id,
        name: product.name,
        price: product.price,
        qty: 1,
      }],
    });
  };

  const images = product.images?.length ? product.images : [];

  return (
    <main data-testid="product-detail-page" className="bg-[var(--vibs-black)] pt-28">
      <section className="max-w-[1500px] mx-auto px-6 md:px-12 py-16 md:py-24">
        <div className="grid md:grid-cols-12 gap-12 md:gap-20">
          {/* Gallery */}
          <div className="md:col-span-7" data-testid="product-gallery">
            <div className="aspect-[3/4] overflow-hidden bg-[var(--vibs-surface)] mb-6">
              {images[activeImg] && (
                <img src={images[activeImg]} alt={product.name} className="w-full h-full object-cover" />
              )}
            </div>
            {images.length > 1 && (
              <div className="grid grid-cols-4 gap-4">
                {images.map((src, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveImg(i)}
                    data-testid={`gallery-thumb-${i}`}
                    className={`aspect-square overflow-hidden border ${i === activeImg ? "border-[var(--vibs-gold)]" : "border-transparent"}`}
                  >
                    <img src={src} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Details */}
          <div className="md:col-span-5 md:sticky md:top-32 md:self-start">
            <FadeIn>
              <p className="label-tracked text-[var(--vibs-gold)] mb-4">{product.weave} · {product.occasion}</p>
              <h1 className="font-serif text-5xl text-[var(--vibs-ivory)] leading-[1.05]" data-testid="product-name">{product.name}</h1>
              <p className="font-serif text-2xl text-[var(--vibs-gold)] mt-6" data-testid="product-price">{formatINR(product.price)}</p>
              <div className="gold-line w-24 my-10" />
              <p className="text-[var(--vibs-ivory)]/80 italic font-serif text-lg leading-relaxed mb-8" data-testid="product-short-desc">
                {product.short_description}
              </p>
              <p className="text-[var(--vibs-ivory)]/70 leading-loose text-sm mb-10" data-testid="product-fabric-story">
                {product.fabric_story}
              </p>

              <div className="space-y-4">
                <button onClick={enquireSingle} className="btn-gold-solid w-full" data-testid="product-whatsapp-btn">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.817 11.817 0 018.413 3.488 11.824 11.824 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24z"/></svg>
                  Enquire on WhatsApp
                </button>
                <button onClick={payAndReserve} className="btn-gold w-full" data-testid="product-pay-reserve-btn">
                  Pay &amp; Reserve · {formatINR(product.price)}
                </button>
                <button onClick={addToBag} className="label-tracked text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] w-full text-center pt-2" data-testid="add-to-bag-btn">
                  Add to Selections →
                </button>
              </div>

              <div className="mt-12 pt-8 border-t border-[var(--vibs-border)] space-y-4 text-xs text-[var(--vibs-ivory)]/60 leading-relaxed">
                <p><span className="label-tracked text-[var(--vibs-gold)] mr-3">Length</span> 5.5 m saree + 0.8 m blouse piece</p>
                <p><span className="label-tracked text-[var(--vibs-gold)] mr-3">Care</span> Dry clean only · Store in muslin wrap</p>
                <p><span className="label-tracked text-[var(--vibs-gold)] mr-3">Lead Time</span> Dispatched in 5 — 7 working days</p>
              </div>
            </FadeIn>
          </div>
        </div>
      </section>

      {related.length > 0 && (
        <section className="max-w-[1500px] mx-auto px-6 md:px-12 py-32 border-t border-[var(--vibs-border)]">
          <p className="label-tracked text-[var(--vibs-gold)] mb-6 text-center">You may also love</p>
          <h2 className="font-serif text-4xl text-[var(--vibs-ivory)] text-center mb-20">From the same season</h2>
          <div className="grid md:grid-cols-3 gap-x-12 gap-y-16">
            {related.map((p) => (
              <Link key={p.id} to={`/product/${p.id}`} className="group block" data-testid={`related-product-${p.id}`}>
                <div className="zoom-on-hover overflow-hidden aspect-[3/4] bg-[var(--vibs-surface)]">
                  {p.images?.[0] && <img src={p.images[0]} alt={p.name} className="w-full h-full object-cover" />}
                </div>
                <div className="mt-6 flex justify-between items-baseline">
                  <h3 className="font-serif text-xl text-[var(--vibs-ivory)] group-hover:text-[var(--vibs-gold)] transition-colors">{p.name}</h3>
                  <span className="text-sm text-[var(--vibs-gold)]">{formatINR(p.price)}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
