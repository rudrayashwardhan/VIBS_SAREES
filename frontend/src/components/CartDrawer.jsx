import { useEffect, useState } from "react";
import { X, Minus, Plus } from "lucide-react";
import { useCart } from "@/lib/cart";
import { api, buildWhatsAppLink } from "@/lib/api";
import { startRazorpayCheckout } from "@/lib/razorpay";

const formatINR = (n) => `₹ ${n.toLocaleString("en-IN")}`;

export default function CartDrawer() {
  const { items, removeItem, setQty, total, open, setOpen, clear } = useCart();
  const [waNumber, setWaNumber] = useState("");

  useEffect(() => {
    api.get("/config").then((r) => setWaNumber(r.data.whatsapp)).catch(() => {});
  }, []);

  const enquire = () => {
    if (items.length === 0) return;
    const lines = items.map((i) =>
      `• ${i.name} (${i.weave}) × ${i.qty}  — ${formatINR(i.price * i.qty)}`
    );
    const msg =
      `Namaste VIBS Saree atelier,\n\nI would like to enquire about the following:\n\n${lines.join("\n")}\n\nTotal: ${formatINR(total)}\n\nPlease share availability and next steps.`;
    window.open(buildWhatsAppLink(waNumber, msg), "_blank");
  };

  const payAndReserve = () => {
    startRazorpayCheckout({
      items: items.map((i) => ({
        product_id: i.id, name: i.name, price: i.price, qty: i.qty,
      })),
      onSuccess: () => { clear(); setOpen(false); },
    });
  };

  return (
    <>
      {/* backdrop */}
      <div
        onClick={() => setOpen(false)}
        className={`fixed inset-0 bg-black/70 backdrop-blur-sm z-50 transition-opacity duration-500 ${open ? "opacity-100" : "opacity-0 pointer-events-none"}`}
        data-testid="cart-backdrop"
      />
      {/* panel */}
      <aside
        data-testid="cart-drawer"
        className={`fixed top-0 right-0 h-full w-full sm:w-[480px] bg-[var(--vibs-black-2)] z-50 border-l border-[var(--vibs-border)] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${open ? "translate-x-0" : "translate-x-full"}`}
      >
        <div className="h-full flex flex-col">
          <div className="flex items-center justify-between px-8 py-6 border-b border-[var(--vibs-border)]">
            <h3 className="font-serif text-2xl text-[var(--vibs-ivory)]">Your Selections</h3>
            <button data-testid="close-cart-btn" onClick={() => setOpen(false)} aria-label="Close cart">
              <X size={22} strokeWidth={1} className="text-[var(--vibs-ivory)]" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-8 py-6">
            {items.length === 0 ? (
              <div className="text-center py-24">
                <p className="font-serif italic text-[var(--vibs-ivory)]/60 text-lg">Your edit is empty.</p>
                <p className="label-tracked text-[var(--vibs-muted)] mt-4">Begin with our heritage collection.</p>
              </div>
            ) : (
              <ul className="space-y-8">
                {items.map((i) => (
                  <li key={i.id} className="flex gap-5" data-testid={`cart-item-${i.id}`}>
                    <div className="w-24 h-32 overflow-hidden flex-shrink-0 bg-[var(--vibs-surface)]">
                      {i.image && <img src={i.image} alt={i.name} className="w-full h-full object-cover" />}
                    </div>
                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <p className="label-tracked text-[var(--vibs-muted)]">{i.weave}</p>
                        <p className="font-serif text-lg text-[var(--vibs-ivory)] mt-1">{i.name}</p>
                        <p className="text-sm text-[var(--vibs-gold)] mt-2">{formatINR(i.price)}</p>
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <div className="flex items-center gap-3 border border-[var(--vibs-border)]">
                          <button onClick={() => setQty(i.id, i.qty - 1)} className="px-2 py-1 text-[var(--vibs-ivory)]/70 hover:text-[var(--vibs-gold)]" data-testid={`cart-dec-${i.id}`}>
                            <Minus size={12} />
                          </button>
                          <span className="text-sm text-[var(--vibs-ivory)] min-w-[1ch] text-center">{i.qty}</span>
                          <button onClick={() => setQty(i.id, i.qty + 1)} className="px-2 py-1 text-[var(--vibs-ivory)]/70 hover:text-[var(--vibs-gold)]" data-testid={`cart-inc-${i.id}`}>
                            <Plus size={12} />
                          </button>
                        </div>
                        <button onClick={() => removeItem(i.id)} className="label-tracked text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)]" data-testid={`cart-remove-${i.id}`}>
                          Remove
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {items.length > 0 && (
            <div className="border-t border-[var(--vibs-border)] px-8 py-6 space-y-5">
              <div className="flex justify-between items-baseline">
                <span className="label-tracked text-[var(--vibs-muted)]">Subtotal</span>
                <span className="font-serif text-2xl text-[var(--vibs-gold)]" data-testid="cart-total">{formatINR(total)}</span>
              </div>
              <p className="text-xs text-[var(--vibs-muted)] leading-relaxed">
                Each saree is a private commission. We confirm availability, drape preferences and delivery on WhatsApp.
              </p>
              <button onClick={enquire} className="btn-gold-solid w-full" data-testid="whatsapp-enquire-button">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.817 11.817 0 018.413 3.488 11.824 11.824 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24z"/></svg>
                Enquire on WhatsApp
              </button>
              <button onClick={payAndReserve} className="btn-gold w-full" data-testid="cart-pay-reserve-btn">
                Pay &amp; Reserve · {formatINR(total)}
              </button>
              <button onClick={clear} className="label-tracked text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] w-full text-center" data-testid="clear-cart-btn">
                Clear all
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
