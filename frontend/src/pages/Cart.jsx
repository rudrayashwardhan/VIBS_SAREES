import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Minus, Plus, Trash2, ShoppingBag, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { buildWhatsAppLink } from "@/lib/api";
import { useProducts, useStoreConfig } from "@/lib/queries";
import { usePageMeta } from "@/lib/seo";
import FadeIn from "@/components/FadeIn";
import SareeImage from "@/components/SareeImage";

const formatINR = (n) => `₹ ${Number(n || 0).toLocaleString("en-IN")}`;

export default function Cart() {
  const {
    items,
    availableItems,
    unavailableCount,
    removeItem,
    setQty,
    clear,
    restoreItems,
    syncWithProducts,
    total,
    count,
  } = useCart();
  const [confirmClear, setConfirmClear] = useState(false);
  const { whatsapp: waNumber } = useStoreConfig();
  const { products, isLoading: syncing } = useProducts({ enabled: items.length > 0 });

  usePageMeta({
    title: "Your Cart — VIBS Sarees",
    description: "Review your selected sarees in your VIBS Sarees cart.",
    path: "/cart",
    noindex: true,
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  useEffect(() => {
    if (items.length === 0) setConfirmClear(false);
  }, [items.length]);

  useEffect(() => {
    if (items.length === 0 || products.length === 0) return;
    syncWithProducts(products);
  }, [items.length, products, syncWithProducts]);

  const handleRemoveItem = (item) => {
    const snapshot = [...items];
    removeItem(item.id);
    toast(`Removed ${item.name}.`, {
      action: {
        label: "Undo",
        onClick: () => restoreItems(snapshot),
      },
    });
  };

  const handleConfirmClear = () => {
    const snapshot = [...items];
    clear();
    setConfirmClear(false);
    toast("Cart cleared.", {
      action: {
        label: "Undo",
        onClick: () => restoreItems(snapshot),
      },
    });
  };

  const availableQty = availableItems.reduce((acc, i) => acc + i.qty, 0);

  const enquireOnWhatsApp = () => {
    if (availableItems.length === 0) return;
    const lines = availableItems.map((i) => {
      const details = [i.weave, i.color].filter(Boolean).join(" · ");
      return `• ${i.name}${details ? ` (${details})` : ""} × ${i.qty} — ${formatINR(i.price * i.qty)}`;
    });
    const msg =
      `Namaste VIBS Saree atelier,\n\nI would like to enquire about my selections:\n\n${lines.join("\n")}\n\nSubtotal: ${formatINR(total)}\n\nPlease share availability and next steps.`;
    window.open(buildWhatsAppLink(waNumber, msg), "_blank", "noopener,noreferrer");
  };

  return (
    <main id="main-content" tabIndex={-1} data-testid="cart-page" className="bg-[var(--vibs-black)] pt-28 md:pt-32 min-h-dvh focus:outline-none">
      <section className="max-w-[1400px] mx-auto px-5 sm:px-8 md:px-12 py-10 md:py-16">
        <div className="mb-10">
          <Link
            to="/shop"
            className="inline-flex items-center gap-2 label-tracked text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] transition-colors"
            data-testid="cart-continue-link"
          >
            <ArrowLeft size={14} strokeWidth={1.25} aria-hidden="true" /> Continue Browsing
          </Link>
        </div>

        <FadeIn className="mb-12 md:mb-16">
          <p className="label-tracked text-[var(--vibs-gold)] mb-4">VIBS Sarees</p>
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl text-[var(--vibs-ivory)] leading-[1.08]">
              Your Cart
            </h1>
            {items.length > 0 && (
              <p className="label-tracked text-[var(--vibs-muted)]" data-testid="cart-item-count">
                {count} {count === 1 ? "Saree" : "Sarees"}
              </p>
            )}
          </div>
          <div className="gold-line w-24 mt-8" />
        </FadeIn>

        {unavailableCount > 0 && (
          <div
            data-testid="cart-unavailable-banner"
            className="mb-8 border border-[var(--vibs-gold)]/40 bg-[var(--vibs-surface)] px-5 py-4 flex items-start gap-3 text-sm text-[var(--vibs-ivory)]/85"
          >
            <AlertCircle size={18} strokeWidth={1.5} className="text-[var(--vibs-gold)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-medium text-[var(--vibs-ivory)]">
                {unavailableCount === 1
                  ? "One saree in your selections is currently unavailable."
                  : `${unavailableCount} sarees in your selections are currently unavailable.`}
              </p>
              <p className="text-xs text-[var(--vibs-muted)] mt-1">
                Unavailable items are excluded from your subtotal. You may remove them or enquire on WhatsApp for a custom weave.
              </p>
            </div>
          </div>
        )}

        {items.length === 0 ? (
          <div
            data-testid="cart-empty-state"
            className="border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] py-20 sm:py-28 px-6 text-center"
          >
            <ShoppingBag size={30} strokeWidth={1} className="mx-auto text-[var(--vibs-gold)] mb-6" aria-hidden="true" />
            <p className="font-serif italic text-2xl sm:text-3xl text-[var(--vibs-ivory)]/80">
              Your cart is currently empty.
            </p>
            <p className="text-sm text-[var(--vibs-muted)] mt-4 max-w-md mx-auto leading-relaxed">
              Explore our Banarasi saree collection and add your favourite pieces to review them here.
            </p>
            <Link to="/shop" className="btn-gold mt-10 inline-flex" data-testid="cart-explore-btn">
              Discover the Collection
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">
            {/* Items Column */}
            <div className="lg:col-span-8">
              <ul className="divide-y divide-[var(--vibs-border)] border-t border-b border-[var(--vibs-border)]">
                {items.map((item) => {
                  const isUnavailable = item.in_stock === false;
                  const metaParts = [item.weave, item.color, item.occasion].filter(Boolean);
                  return (
                    <li
                      key={item.id}
                      data-testid={`cart-page-item-${item.id}`}
                      className={`py-8 flex flex-col sm:flex-row gap-6 ${isUnavailable ? "opacity-75" : ""}`}
                    >
                      <Link
                        to={`/product/${item.id}`}
                        className="w-full sm:w-32 md:w-36 aspect-[3/4] overflow-hidden bg-[var(--vibs-surface)] shrink-0 block group"
                      >
                        {item.image ? (
                          <SareeImage
                            src={item.image}
                            variant="cart"
                            alt={item.name}
                            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center px-3 text-center">
                            <span className="label-tracked text-[var(--vibs-muted)] text-[10px]">
                              Photograph coming soon
                            </span>
                          </div>
                        )}
                      </Link>

                      <div className="flex-1 flex flex-col justify-between gap-5">
                        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                          <div>
                            {metaParts.length > 0 && (
                              <p className="label-tracked text-[var(--vibs-muted)]">
                                {metaParts.join(" · ")}
                              </p>
                            )}
                            <Link
                              to={`/product/${item.id}`}
                              className="font-serif text-2xl text-[var(--vibs-ivory)] hover:text-[var(--vibs-gold)] transition-colors mt-1.5 inline-block"
                            >
                              {item.name}
                            </Link>
                            <p className="text-sm text-[var(--vibs-ivory)]/70 mt-2">
                              {formatINR(item.price)} <span className="text-[var(--vibs-muted)]">each</span>
                            </p>
                            {isUnavailable && (
                              <p
                                data-testid={`cart-page-unavailable-${item.id}`}
                                className="inline-flex items-center gap-1.5 mt-3 text-xs uppercase tracking-[0.2em] text-[var(--vibs-ivory)]/80 border border-[var(--vibs-border)] bg-[var(--vibs-surface)] px-2.5 py-1"
                              >
                                {item.unavailableReason || "Currently unavailable"}
                              </p>
                            )}
                          </div>

                          <div className="sm:text-right">
                            <p className="label-tracked text-[var(--vibs-muted)] sm:mb-1">Item Subtotal</p>
                            <p
                              data-testid={`cart-page-line-total-${item.id}`}
                              className={`font-serif text-xl tabular-nums ${
                                isUnavailable
                                  ? "text-[var(--vibs-muted)] line-through"
                                  : "text-[var(--vibs-gold)]"
                              }`}
                            >
                              {formatINR(item.price * item.qty)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                          <div
                            role="group"
                            aria-label={`Quantity for ${item.name}`}
                            className="inline-flex items-center border border-[var(--vibs-border)] bg-[var(--vibs-black-2)]"
                          >
                            <button
                              type="button"
                              onClick={() => setQty(item.id, item.qty - 1)}
                              aria-label={`Decrease quantity of ${item.name}`}
                              data-testid={`cart-page-dec-${item.id}`}
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--vibs-ivory)]/75 hover:text-[var(--vibs-gold)] transition-colors"
                            >
                              <Minus size={13} aria-hidden="true" />
                            </button>
                            <span
                              data-testid={`cart-page-qty-${item.id}`}
                              className="px-4 text-sm text-[var(--vibs-ivory)] min-w-[3ch] text-center tabular-nums"
                            >
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              disabled={isUnavailable}
                              onClick={() => setQty(item.id, item.qty + 1)}
                              aria-label={`Increase quantity of ${item.name}`}
                              data-testid={`cart-page-inc-${item.id}`}
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--vibs-ivory)]/75 hover:text-[var(--vibs-gold)] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <Plus size={13} aria-hidden="true" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item)}
                            aria-label={`Remove ${item.name} from cart`}
                            data-testid={`cart-page-remove-${item.id}`}
                            className="inline-flex items-center gap-2 min-h-[44px] px-2 label-tracked text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] transition-colors"
                          >
                            <Trash2 size={13} strokeWidth={1.25} aria-hidden="true" /> Remove
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                <span aria-live="polite" className="text-xs text-[var(--vibs-muted)]">
                  {syncing ? "Verifying live atelier availability…" : "Selections are saved automatically in your browser."}
                </span>
                {confirmClear ? (
                  <div
                    role="region"
                    aria-label="Confirm clearing cart"
                    data-testid="cart-page-clear-confirm"
                    className="inline-flex items-center gap-3 border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] px-3.5 py-1.5"
                  >
                    <span className="text-xs text-[var(--vibs-ivory)]/85">Clear all sarees?</span>
                    <button
                      type="button"
                      onClick={handleConfirmClear}
                      data-testid="cart-page-clear-confirm-btn"
                      className="label-tracked min-h-[36px] px-3 border border-[var(--vibs-gold)] text-[var(--vibs-gold)] hover:bg-[var(--vibs-gold)]/10 transition-colors"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      data-testid="cart-page-clear-cancel-btn"
                      className="label-tracked min-h-[36px] px-2 text-[var(--vibs-muted)] hover:text-[var(--vibs-ivory)] transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    data-testid="cart-page-clear-btn"
                    className="label-tracked min-h-[44px] inline-flex items-center px-2 text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] transition-colors"
                  >
                    Clear All
                  </button>
                )}
              </div>
            </div>

            {/* Sticky Order Summary */}
            <aside
              data-testid="cart-summary"
              className="lg:col-span-4 lg:sticky lg:top-28 border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] p-6 sm:p-8 space-y-6"
            >
              <h2 className="font-serif text-2xl text-[var(--vibs-ivory)]">Order Summary</h2>
              <div className="gold-line w-full" />

              <div className="space-y-3 text-sm">
                <div className="flex justify-between text-[var(--vibs-ivory)]/75">
                  <span>Available Sarees</span>
                  <span>{availableQty}</span>
                </div>
                {unavailableCount > 0 && (
                  <div className="flex justify-between text-[var(--vibs-muted)]">
                    <span>Unavailable Items</span>
                    <span className="text-[var(--vibs-ivory)]/80">{unavailableCount}</span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--vibs-ivory)]/75">
                  <span>Atelier Packaging</span>
                  <span className="text-[var(--vibs-gold)]">Complimentary</span>
                </div>
              </div>

              <div className="pt-5 border-t border-[var(--vibs-border)] flex justify-between items-baseline">
                <span className="label-tracked text-[var(--vibs-muted)]">Subtotal</span>
                <span
                  data-testid="cart-page-subtotal"
                  className="font-serif text-3xl text-[var(--vibs-gold)] tabular-nums"
                >
                  {formatINR(total)}
                </span>
              </div>

              <p className="text-xs text-[var(--vibs-muted)] leading-relaxed">
                Connect with the VIBS Sarees atelier on WhatsApp to confirm availability, drape preferences, and ordering next steps.
              </p>

              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  disabled={availableItems.length === 0}
                  onClick={enquireOnWhatsApp}
                  data-testid="cart-page-whatsapp-btn"
                  className="btn-gold-solid w-full disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.817 11.817 0 018.413 3.488 11.824 11.824 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24z" />
                  </svg>
                  Enquire on WhatsApp
                </button>
                <Link to="/shop" className="btn-gold w-full">
                  Continue Browsing
                </Link>
              </div>
            </aside>
          </div>
        )}
      </section>
    </main>
  );
}
