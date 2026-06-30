import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ShoppingBag, Menu, X } from "lucide-react";
import Logo from "@/components/Logo";
import { useCart } from "@/lib/cart";
import CartDrawer from "@/components/CartDrawer";

const NAV_LINKS = [
  { to: "/", label: "Home" },
  { to: "/shop", label: "Collection" },
  { to: "/story", label: "Heritage" },
  { to: "/craft", label: "Artisans" },
];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { count, setOpen } = useCart();
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    onScroll();
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  const isAdmin = location.pathname.startsWith("/admin");
  if (isAdmin) return null;

  return (
    <>
      <header
        data-testid="main-nav"
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-700 ${
          scrolled
            ? "bg-black/80 backdrop-blur-xl border-b border-white/5"
            : "bg-transparent"
        }`}
      >
        <div className="max-w-[1600px] mx-auto px-6 md:px-12 h-20 flex items-center justify-between">
          <Link to="/" data-testid="nav-home-logo" className="flex items-center">
            <Logo size="sm" />
          </Link>

          <nav className="hidden md:flex items-center gap-12">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                data-testid={`nav-link-${l.label.toLowerCase()}`}
                className="label-tracked text-[var(--vibs-ivory)]/80 hover:text-[var(--vibs-gold)] transition-colors duration-500"
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-6">
            <button
              data-testid="open-cart-btn"
              onClick={() => setOpen(true)}
              className="relative text-[var(--vibs-ivory)] hover:text-[var(--vibs-gold)] transition-colors duration-500"
              aria-label="Open cart"
            >
              <ShoppingBag size={20} strokeWidth={1} />
              {count > 0 && (
                <span
                  data-testid="cart-count"
                  className="absolute -top-2 -right-2 text-[10px] w-4 h-4 flex items-center justify-center rounded-full"
                  style={{ background: "var(--vibs-gold)", color: "var(--vibs-black)" }}
                >
                  {count}
                </span>
              )}
            </button>
            <button
              data-testid="mobile-menu-btn"
              className="md:hidden text-[var(--vibs-ivory)]"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X size={22} strokeWidth={1} /> : <Menu size={22} strokeWidth={1} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div data-testid="mobile-menu" className="md:hidden bg-black/95 backdrop-blur-xl border-t border-white/5">
            <nav className="flex flex-col px-6 py-8 gap-6">
              {NAV_LINKS.map((l) => (
                <Link
                  key={l.to}
                  to={l.to}
                  className="label-tracked text-[var(--vibs-ivory)]/80 hover:text-[var(--vibs-gold)]"
                >
                  {l.label}
                </Link>
              ))}
            </nav>
          </div>
        )}
      </header>
      <CartDrawer />
    </>
  );
}
