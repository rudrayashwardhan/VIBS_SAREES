import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { buildWhatsAppLink } from "@/lib/api";
import { useProducts, useStoreConfig } from "@/lib/queries";
import { startRazorpayCheckout } from "@/lib/razorpay";
import SareeImage from "@/components/SareeImage";

const formatINR = (n) => `₹ ${Number(n || 0).toLocaleString("en-IN")}`;

export default function CartDrawer() {
  const {
    items,
    availableItems,
    unavailableCount,
    removeItem,
    setQty,
    syncWithProducts,
    total,
    open,
    setOpen,
    clear,
    restoreItems,
  } = useCart();
  const [confirmClear, setConfirmClear] = useState(false);
  const { whatsapp: waNumber, razorpayEnabled } = useStoreConfig();
  const { products } = useProducts({ enabled: open && items.length > 0 });

  useEffect(() => {
    if (!open || items.length === 0) setConfirmClear(false);
  }, [open, items.length]);

  useEffect(() => {
    if (!open || items.length === 0 || products.length === 0) return;
    syncWithProducts(products);
  }, [open, items.length, products, syncWithProducts]);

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

  const enquire = () => {
    if (availableItems.length === 0) return;
    const lines = availableItems.map((i) =>
      `• ${i.name}${i.weave ? ` (${i.weave})` : ""} × ${i.qty}  — ${formatINR(i.price * i.qty)}`
    );
    const msg =
      `Namaste VIBS Saree atelier,\n\nI would like to enquire about the following:\n\n${lines.join("\n")}\n\nSubtotal: ${formatINR(total)}\n\nPlease share availability and next steps.`;
    window.open(buildWhatsAppLink(waNumber, msg), "_blank", "noopener,noreferrer");
  };

  const payAndReserve = () => {
    if (availableItems.length === 0) return;
    startRazorpayCheckout({
      items: availableItems.map((i) => ({
        product_id: i.id,
        name: i.name,
        price: i.price,
        qty: i.qty,
      })),
      onSuccess: () => {
        clear();
        setOpen(false);
      },
    });
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-testid="cart-backdrop"
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[var(--z-drawer)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-300 motion-reduce:animate-none"
        />
        <DialogPrimitive.Content
          data-testid="cart-drawer"
          className="fixed top-0 right-0 h-dvh-full w-full sm:w-[480px] bg-[var(--vibs-black-2)] z-[var(--z-drawer)] border-l border-[var(--vibs-border)] focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right data-[state=open]:duration-300 data-[state=closed]:duration-200 motion-reduce:animate-none"
        >
          <div className="h-full flex flex-col">
            <div className="flex items-center justify-between px-6 sm:px-8 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-6 border-b border-[var(--vibs-border)]">
              <DialogPrimitive.Title className="font-serif text-2xl text-[var(--vibs-ivory)]">
                Your Cart
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="sr-only">
                Review your selected sarees, adjust quantities, or enquire on WhatsApp.
              </DialogPrimitive.Description>
              <DialogPrimitive.Close asChild>
                <button
                  type="button"
                  data-testid="close-cart-btn"
                  aria-label="Close cart"
                  className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center text-[var(--vibs-ivory)] hover:text-[var(--vibs-gold)] transition-colors"
                >
                  <X size={22} strokeWidth={1} aria-hidden="true" />
                </button>
              </DialogPrimitive.Close>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-6 sm:px-8 py-6">
              {items.length === 0 ? (
                <div className="text-center py-24">
                  <p className="font-serif italic text-[var(--vibs-ivory)]/75 text-lg">Your cart is empty.</p>
                  <p className="label-tracked text-[var(--vibs-muted)] mt-4">Explore the VIBS Sarees collection.</p>
                  <Link
                    to="/shop"
                    onClick={() => setOpen(false)}
                    className="btn-gold mt-8 inline-flex"
                  >
                    Discover the Collection
                  </Link>
                </div>
              ) : (
                <ul className="space-y-8">
                  {items.map((i) => {
                    const isUnavailable = i.in_stock === false;
                    return (
                      <li
                        key={i.id}
                        className={`flex gap-4 sm:gap-5 ${isUnavailable ? "opacity-70" : ""}`}
                        data-testid={`cart-item-${i.id}`}
                      >
                        <Link
                          to={`/product/${i.id}`}
                          onClick={() => setOpen(false)}
                          className="w-20 sm:w-24 h-28 sm:h-32 overflow-hidden flex-shrink-0 bg-[var(--vibs-surface)] block"
                        >
                          {i.image ? (
                            <SareeImage
                              src={i.image}
                              variant="cart"
                              alt={i.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center px-2 text-center">
                              <span className="text-[9px] uppercase tracking-[0.15em] text-[var(--vibs-muted)]">
                                No photo
                              </span>
                            </div>
                          )}
                        </Link>
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <p className="label-tracked text-[var(--vibs-muted)] truncate">
                              {[i.weave, i.color].filter(Boolean).join(" · ")}
                            </p>
                            <Link
                              to={`/product/${i.id}`}
                              onClick={() => setOpen(false)}
                              className="font-serif text-lg text-[var(--vibs-ivory)] hover:text-[var(--vibs-gold)] transition-colors mt-1 block truncate"
                            >
                              {i.name}
                            </Link>
                            <div className="flex items-baseline justify-between gap-2 mt-1.5 tabular-nums">
                              <p className="text-sm text-[var(--vibs-gold)]">
                                {formatINR(i.price * i.qty)}
                              </p>
                              {i.qty > 1 && (
                                <span className="text-xs text-[var(--vibs-muted)]">
                                  {formatINR(i.price)} × {i.qty}
                                </span>
                              )}
                            </div>
                            {isUnavailable && (
                              <p className="text-[10px] uppercase tracking-[0.18em] text-[var(--vibs-ivory)]/75 border-l-2 border-[var(--vibs-gold)]/60 pl-2 mt-1.5">
                                {i.unavailableReason || "Currently unavailable"}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center justify-between mt-3">
                            <div className="flex items-center border border-[var(--vibs-border)]" role="group" aria-label={`Quantity for ${i.name}`}>
                              <button
                                type="button"
                                onClick={() => setQty(i.id, i.qty - 1)}
                                aria-label={`Decrease quantity of ${i.name}`}
                                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--vibs-ivory)]/75 hover:text-[var(--vibs-gold)]"
                                data-testid={`cart-dec-${i.id}`}
                              >
                                <Minus size={12} aria-hidden="true" />
                              </button>
                              <span className="text-sm text-[var(--vibs-ivory)] min-w-[2.5ch] text-center tabular-nums">
                                {i.qty}
                              </span>
                              <button
                                type="button"
                                disabled={isUnavailable}
                                onClick={() => setQty(i.id, i.qty + 1)}
                                aria-label={`Increase quantity of ${i.name}`}
                                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--vibs-ivory)]/75 hover:text-[var(--vibs-gold)] disabled:opacity-30 disabled:cursor-not-allowed"
                                data-testid={`cart-inc-${i.id}`}
                              >
                                <Plus size={12} aria-hidden="true" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(i)}
                              aria-label={`Remove ${i.name} from cart`}
                              className="label-tracked min-h-[44px] inline-flex items-center px-2 text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)]"
                              data-testid={`cart-remove-${i.id}`}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {items.length > 0 && (
              <div className="border-t border-[var(--vibs-border)] px-6 sm:px-8 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-4">
                {unavailableCount > 0 && (
                  <p className="text-xs text-[var(--vibs-ivory)]/75 border border-[var(--vibs-border)] bg-[var(--vibs-surface)]/70 px-3 py-2 leading-relaxed">
                    Unavailable items are excluded from the subtotal.
                  </p>
                )}
                <div className="flex justify-between items-baseline">
                  <span className="label-tracked text-[var(--vibs-muted)]">Subtotal</span>
                  <span className="font-serif text-2xl text-[var(--vibs-gold)] tabular-nums" data-testid="cart-total">
                    {formatINR(total)}
                  </span>
                </div>
                <p className="text-xs text-[var(--vibs-muted)] leading-relaxed">
                  Connect with our atelier on WhatsApp to confirm availability and next steps.
                </p>
                <Link
                  to="/cart"
                  onClick={() => setOpen(false)}
                  className="btn-gold w-full"
                  data-testid="drawer-view-cart-btn"
                >
                  View Full Cart
                </Link>
                <button
                  type="button"
                  disabled={availableItems.length === 0}
                  onClick={enquire}
                  className="btn-gold-solid w-full disabled:opacity-40 disabled:cursor-not-allowed"
                  data-testid="whatsapp-enquire-button"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.817 11.817 0 018.413 3.488 11.824 11.824 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24z" />
                  </svg>
                  Enquire on WhatsApp
                </button>
                {razorpayEnabled && (
                  <button
                    type="button"
                    disabled={availableItems.length === 0}
                    onClick={payAndReserve}
                    className="btn-gold w-full disabled:opacity-40 disabled:cursor-not-allowed"
                    data-testid="cart-pay-reserve-btn"
                  >
                    Pay &amp; Reserve · {formatINR(total)}
                  </button>
                )}
                {confirmClear ? (
                  <div
                    role="region"
                    aria-label="Confirm clearing cart"
                    data-testid="clear-cart-confirm"
                    className="border border-[var(--vibs-border)] bg-[var(--vibs-surface)] px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <span className="text-xs text-[var(--vibs-ivory)]/85">Clear all sarees?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmClear}
                        data-testid="clear-cart-confirm-btn"
                        className="label-tracked min-h-[36px] px-3 border border-[var(--vibs-gold)] text-[var(--vibs-gold)] hover:bg-[var(--vibs-gold)]/10 transition-colors"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        data-testid="clear-cart-cancel-btn"
                        className="label-tracked min-h-[36px] px-2.5 text-[var(--vibs-muted)] hover:text-[var(--vibs-ivory)] transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="label-tracked min-h-[44px] inline-flex items-center justify-center text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] w-full transition-colors"
                    data-testid="clear-cart-btn"
                  >
                    Clear All
                  </button>
                )}
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
