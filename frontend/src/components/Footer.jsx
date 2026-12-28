import { useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Instagram, Facebook, Youtube } from "lucide-react";
import { toast } from "sonner";
import Logo from "@/components/Logo";
import { api, formatWhatsAppDisplay } from "@/lib/api";
import { useStoreConfig } from "@/lib/queries";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Only render social links when verified brand URLs are explicitly configured.
const VERIFIED_SOCIALS = [
  {
    id: "instagram",
    label: "VIBS Sarees on Instagram",
    href: (process.env.REACT_APP_INSTAGRAM_URL || "").trim(),
    Icon: Instagram,
  },
  {
    id: "facebook",
    label: "VIBS Sarees on Facebook",
    href: (process.env.REACT_APP_FACEBOOK_URL || "").trim(),
    Icon: Facebook,
  },
  {
    id: "youtube",
    label: "VIBS Sarees on YouTube",
    href: (process.env.REACT_APP_YOUTUBE_URL || "").trim(),
    Icon: Youtube,
  },
].filter((item) => item.href.startsWith("https://") || item.href.startsWith("http://"));

export default function Footer() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [loading, setLoading] = useState(false);
  const emailInputRef = useRef(null);
  const { whatsapp: waNumber } = useStoreConfig();
  const location = useLocation();

  if (location.pathname.startsWith("/admin")) return null;

  const subscribe = async (e) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !EMAIL_RE.test(trimmed)) {
      setEmailError("Please enter a valid email address.");
      emailInputRef.current?.focus();
      return;
    }
    setEmailError("");
    setLoading(true);
    try {
      await api.post("/newsletter", { email: trimmed });
      toast.success("Welcome to the VIBS Sarees atelier.");
      setEmail("");
    } catch {
      const msg = "Please enter a valid email address.";
      setEmailError(msg);
      toast.error(msg);
      emailInputRef.current?.focus();
    }
    setLoading(false);
  };

  return (
    <footer data-testid="site-footer" className="relative mt-24 md:mt-32 bg-[var(--vibs-black-2)] overflow-x-clip">
      {/* Temple-arch top + gold wave */}
      <div className="relative">
        <div
          className="absolute -top-12 left-1/2 -translate-x-1/2 w-[120%] h-24 bg-[var(--vibs-black-2)] temple-arch-top"
          aria-hidden="true"
        />
      </div>
      <div className="relative max-w-[1400px] mx-auto px-6 md:px-12 pt-28 md:pt-32 pb-[calc(4rem+env(safe-area-inset-bottom,0px))]">
        <div className="wave-divider mb-16" aria-hidden="true" />
        <div className="flex flex-col items-center text-center mb-16">
          <Logo size="md" />
          <p className="font-serif italic text-[var(--vibs-ivory)]/75 mt-8 max-w-md leading-relaxed">
            “Where the loom remembers the river, and the river remembers the weaver.”
          </p>
        </div>

        <div className="gold-line mb-16" />

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-12 mb-16">
          <div>
            <h2 className="label-tracked text-[var(--vibs-gold)] mb-6">Explore</h2>
            <ul className="space-y-3 text-sm text-[var(--vibs-ivory)]/75">
              <li>
                <Link to="/shop" className="hover:text-[var(--vibs-gold)] transition-colors">
                  Collection
                </Link>
              </li>
              <li>
                <Link to="/story" className="hover:text-[var(--vibs-gold)] transition-colors">
                  Heritage
                </Link>
              </li>
              <li>
                <Link to="/craft" className="hover:text-[var(--vibs-gold)] transition-colors">
                  Craft
                </Link>
              </li>
              <li>
                <Link to="/cart" className="hover:text-[var(--vibs-gold)] transition-colors">
                  Cart
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="label-tracked text-[var(--vibs-gold)] mb-6">Atelier</h2>
            <ul className="space-y-3 text-sm text-[var(--vibs-ivory)]/75">
              <li>Varanasi</li>
              <li>Uttar Pradesh, India</li>
              <li>Private enquiries welcome</li>
            </ul>
          </div>

          <div>
            <h2 className="label-tracked text-[var(--vibs-gold)] mb-6">Contact</h2>
            <ul className="space-y-3 text-sm text-[var(--vibs-ivory)]/75">
              <li>
                <a
                  href="mailto:care@vibssaree.in"
                  className="hover:text-[var(--vibs-gold)] transition-colors"
                >
                  care@vibssaree.in
                </a>
              </li>
              {waNumber && (
                <li>
                  <a
                    href={`https://wa.me/${waNumber}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[var(--vibs-gold)] transition-colors"
                    data-testid="footer-whatsapp-link"
                  >
                    {formatWhatsAppDisplay(waNumber)}
                  </a>
                </li>
              )}
              <li>
                <Link to="/shop" className="hover:text-[var(--vibs-gold)] transition-colors">
                  Enquire on any saree page
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="label-tracked text-[var(--vibs-gold)] mb-6">The Letters</h2>
            <p className="text-sm text-[var(--vibs-ivory)]/65 mb-4 leading-relaxed">
              Quiet notes from our atelier when new sarees arrive.
            </p>
            <form onSubmit={subscribe} noValidate className="flex flex-col gap-3" data-testid="newsletter-form">
              <label htmlFor="footer-newsletter-email" className="sr-only">
                Email address for atelier letters
              </label>
              <input
                ref={emailInputRef}
                id="footer-newsletter-email"
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError("");
                }}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? "footer-newsletter-error" : undefined}
                placeholder="your@email.com"
                data-testid="newsletter-email-input"
                className={`bg-transparent border-b py-2 text-sm text-[var(--vibs-ivory)] placeholder:text-[var(--vibs-muted)] transition-colors ${
                  emailError
                    ? "border-[var(--vibs-gold)]"
                    : "border-[var(--vibs-border)] focus:border-[var(--vibs-gold)]"
                }`}
              />
              {emailError && (
                <p
                  id="footer-newsletter-error"
                  role="alert"
                  className="text-xs text-[var(--vibs-gold)]"
                >
                  {emailError}
                </p>
              )}
              <button
                type="submit"
                disabled={loading}
                data-testid="newsletter-submit-btn"
                className="label-tracked min-h-[44px] inline-flex items-center text-[var(--vibs-gold)] hover:text-[var(--vibs-gold-hover)] self-start mt-1 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Sending…" : "Subscribe"}
              </button>
            </form>
          </div>
        </div>

        <div className="gold-line mb-10" />

        <div className="flex flex-col md:flex-row justify-between items-center gap-6">
          <p className="text-xs text-[var(--vibs-muted)]">
            © {new Date().getFullYear()} VIBS Sarees. Varanasi.
          </p>

          {VERIFIED_SOCIALS.length > 0 && (
            <div className="flex items-center gap-2">
              {VERIFIED_SOCIALS.map(({ id, label, href, Icon }) => (
                <a
                  key={id}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--vibs-gold)]/80 hover:text-[var(--vibs-gold)]"
                  data-testid={`social-${id}`}
                >
                  <Icon size={18} strokeWidth={1} aria-hidden="true" />
                </a>
              ))}
            </div>
          )}

          <Link
            to="/admin/login"
            className="min-h-[44px] inline-flex items-center px-2 text-[11px] tracking-[0.26em] uppercase text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] transition-colors"
            data-testid="admin-login-link"
          >
            Atelier Login
          </Link>
        </div>
      </div>
    </footer>
  );
}
