import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ShoppingBag, Menu, X } from "lucide-react";
import Logo from "@/components/Logo";
import { useCart } from "@/lib/cart";
import CartDrawer from "@/components/CartDrawer";

const NAV_LINKS = [
  { to: "/", label: "Home", testid: "nav-link-home" },
  { to: "/shop", label: "Collection", testid: "nav-link-collection" },
  { to: "/story", label: "Heritage", testid: "nav-link-heritage" },
  { to: "/craft", label: "Craft", testid: "nav-link-craft" },
];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileBtnRef = useRef(null);
  const { count, open, setOpen } = useCart();
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    onScroll();
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        mobileBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const isAdmin = location.pathname.startsWith("/admin");
  if (isAdmin) return null;

  const isCurrentPath = (to) => {
    if (to === "/") return location.pathname === "/";
    if (to === "/shop") {
      return location.pathname === "/shop" || location.pathname.startsWith("/product/");
    }
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  };

  return (
    <>
      <header
        data-testid="main-nav"
        className={`fixed top-0 left-0 right-0 z-[var(--z-nav)] pt-[env(safe-area-inset-top,0px)] transition-colors duration-500 ${
          scrolled || mobileOpen
            ? "bg-black/90 backdrop-blur-xl border-b border-[var(--vibs-border)]/70"
            : "bg-transparent"
        }`}
      >
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <div className="max-w-[1600px] mx-auto px-5 sm:px-6 md:px-12 h-20 flex items-center justify-between">
          <Link
            to="/"
            data-testid="nav-home-logo"
            aria-label="VIBS Sarees — Home"
            onClick={() => {
              if (location.pathname === "/") {
                window.scrollTo({ top: 0, behavior: "smooth" });
              }
            }}
            className="flex items-center"
          >
            <Logo size="sm" />
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-12">
            {NAV_LINKS.map((l) => {
              const current = isCurrentPath(l.to);
              return (
                <Link
                  key={l.to}
                  to={l.to}
                  aria-current={current ? "page" : undefined}
                  data-testid={l.testid}
                  className={`label-tracked pb-1 border-b transition-colors duration-300 ${
                    current
                      ? "text-[var(--vibs-gold)] border-[var(--vibs-gold)]"
                      : "text-[var(--vibs-ivory)]/80 border-transparent hover:text-[var(--vibs-gold)]"
                  }`}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-4">
            <button
              type="button"
              data-testid="open-cart-btn"
              onClick={() => setOpen(true)}
              className="relative min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--vibs-ivory)] hover:text-[var(--vibs-gold)] transition-colors duration-300"
              aria-label={
                count > 0
                  ? `Open cart, ${count} ${count === 1 ? "item" : "items"}`
                  : "Open cart"
              }
              aria-expanded={open}
            >
              <ShoppingBag size={20} strokeWidth={1} aria-hidden="true" />
              {count > 0 && (
                <span
                  data-testid="cart-count"
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 text-[10px] w-4 h-4 flex items-center justify-center rounded-full"
                  style={{ background: "var(--vibs-gold)", color: "var(--vibs-black)" }}
                >
                  {count}
                </span>
              )}
            </button>
            <span className="sr-only" aria-live="polite" aria-atomic="true">
              {count > 0
                ? `${count} ${count === 1 ? "item" : "items"} in your cart`
                : "Cart is empty"}
            </span>
            <button
              ref={mobileBtnRef}
              type="button"
              data-testid="mobile-menu-btn"
              className="md:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--vibs-ivory)]"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-menu"
            >
              {mobileOpen ? (
                <X size={22} strokeWidth={1} aria-hidden="true" />
              ) : (
                <Menu size={22} strokeWidth={1} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div
            id="mobile-nav-menu"
            data-testid="mobile-menu"
            className="md:hidden bg-[var(--vibs-black)]/98 backdrop-blur-xl border-t border-[var(--vibs-border)] max-h-[calc(100dvh-5rem-env(safe-area-inset-top,0px))] overflow-y-auto overscroll-contain"
          >
            <nav
              aria-label="Mobile"
              className="flex flex-col px-6 pt-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] gap-1.5"
            >
              {NAV_LINKS.map((l) => {
                const current = isCurrentPath(l.to);
                return (
                  <Link
                    key={l.to}
                    to={l.to}
                    aria-current={current ? "page" : undefined}
                    className={`label-tracked min-h-[44px] flex items-center pl-3 border-l-2 transition-colors ${
                      current
                        ? "text-[var(--vibs-gold)] border-[var(--vibs-gold)]"
                        : "text-[var(--vibs-ivory)]/80 border-transparent hover:text-[var(--vibs-gold)]"
                    }`}
                  >
                    {l.label}
                  </Link>
                );
              })}
              <div className="gold-line my-3" />
              <Link
                to="/cart"
                aria-current={location.pathname === "/cart" ? "page" : undefined}
                data-testid="mobile-nav-cart"
                className={`label-tracked min-h-[44px] flex items-center pl-3 border-l-2 transition-colors ${
                  location.pathname === "/cart"
                    ? "text-[var(--vibs-gold)] border-[var(--vibs-gold)]"
                    : "text-[var(--vibs-gold)]/90 border-transparent hover:text-[var(--vibs-gold)]"
                }`}
              >
                Cart {count > 0 ? `(${count})` : ""}
              </Link>
            </nav>
          </div>
        )}
      </header>
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
          className="md:hidden fixed inset-0 z-[calc(var(--z-nav)-1)] bg-black/60 backdrop-blur-sm"
        />
      )}
      <CartDrawer />
    </>
  );
}
