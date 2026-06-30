import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Instagram, Facebook, Youtube } from "lucide-react";
import { toast } from "sonner";
import Logo from "@/components/Logo";
import { api } from "@/lib/api";

export default function Footer() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const location = useLocation();

  if (location.pathname.startsWith("/admin")) return null;

  const subscribe = async (e) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    try {
      await api.post("/newsletter", { email });
      toast.success("Welcome to the VIBS atelier.");
      setEmail("");
    } catch {
      toast.error("Please enter a valid email.");
    }
    setLoading(false);
  };

  return (
    <footer data-testid="site-footer" className="relative mt-32 bg-[var(--vibs-black-2)]">
      {/* Temple-arch top + gold wave */}
      <div className="relative">
        <div
          className="absolute -top-12 left-1/2 -translate-x-1/2 w-[120%] h-24 bg-[var(--vibs-black-2)] temple-arch-top"
          aria-hidden
        />
      </div>
      <div className="relative max-w-[1400px] mx-auto px-6 md:px-12 pt-32 pb-16">
        <div className="wave-divider mb-16" aria-hidden />
        <div className="flex flex-col items-center text-center mb-16">
          <Logo size="md" />
          <p className="font-serif italic text-[var(--vibs-ivory)]/70 mt-8 max-w-md leading-relaxed">
            "Where the loom remembers the river, and the river remembers the weaver."
          </p>
        </div>

        <div className="gold-line mb-16" />

        <div className="grid md:grid-cols-4 gap-12 mb-16">
          <div>
            <h4 className="label-tracked text-[var(--vibs-gold)] mb-6">Explore</h4>
            <ul className="space-y-3 text-sm text-[var(--vibs-ivory)]/70">
              <li><Link to="/shop" className="hover:text-[var(--vibs-gold)] transition-colors">Collection</Link></li>
              <li><Link to="/story" className="hover:text-[var(--vibs-gold)] transition-colors">Heritage</Link></li>
              <li><Link to="/craft" className="hover:text-[var(--vibs-gold)] transition-colors">Artisans</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="label-tracked text-[var(--vibs-gold)] mb-6">Atelier</h4>
            <ul className="space-y-3 text-sm text-[var(--vibs-ivory)]/70">
              <li>Varanasi</li>
              <li>Uttar Pradesh 221001</li>
              <li>By appointment only</li>
            </ul>
          </div>
          <div>
            <h4 className="label-tracked text-[var(--vibs-gold)] mb-6">Contact</h4>
            <ul className="space-y-3 text-sm text-[var(--vibs-ivory)]/70">
              <li>care@vibssaree.in</li>
              <li>
                <a href="https://wa.me/919451588774" target="_blank" rel="noreferrer" className="hover:text-[var(--vibs-gold)] transition-colors" data-testid="footer-whatsapp-link">
                  +91 94515 88774
                </a>
              </li>
              <li>Tues — Sun, 11am — 7pm</li>
            </ul>
          </div>
          <div>
            <h4 className="label-tracked text-[var(--vibs-gold)] mb-6">The Letters</h4>
            <p className="text-sm text-[var(--vibs-ivory)]/60 mb-4 leading-relaxed">
              Slow notes from our loom, four times a year.
            </p>
            <form onSubmit={subscribe} className="flex flex-col gap-3" data-testid="newsletter-form">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your@email.com"
                data-testid="newsletter-email-input"
                className="bg-transparent border-b border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] outline-none py-2 text-sm text-[var(--vibs-ivory)] placeholder:text-[var(--vibs-muted)] transition-colors"
              />
              <button
                type="submit"
                disabled={loading}
                data-testid="newsletter-submit-btn"
                className="label-tracked text-[var(--vibs-gold)] hover:text-[var(--vibs-gold-hover)] self-start mt-2"
              >
                {loading ? "Sending…" : "Subscribe →"}
              </button>
            </form>
          </div>
        </div>

        <div className="gold-line mb-10" />

        <div className="flex flex-col md:flex-row justify-between items-center gap-6">
          <p className="text-xs text-[var(--vibs-muted)]">
            © {new Date().getFullYear()} VIBS Saree. Hand-woven in Kashi.
          </p>
          <div className="flex items-center gap-6">
            <a href="https://instagram.com" target="_blank" rel="noreferrer" className="text-[var(--vibs-gold)]/80 hover:text-[var(--vibs-gold)]" data-testid="social-instagram">
              <Instagram size={18} strokeWidth={1} />
            </a>
            <a href="https://facebook.com" target="_blank" rel="noreferrer" className="text-[var(--vibs-gold)]/80 hover:text-[var(--vibs-gold)]" data-testid="social-facebook">
              <Facebook size={18} strokeWidth={1} />
            </a>
            <a href="https://youtube.com" target="_blank" rel="noreferrer" className="text-[var(--vibs-gold)]/80 hover:text-[var(--vibs-gold)]" data-testid="social-youtube">
              <Youtube size={18} strokeWidth={1} />
            </a>
          </div>
          <Link to="/admin/login" className="text-[10px] tracking-[0.3em] uppercase text-[var(--vibs-muted)]/50 hover:text-[var(--vibs-gold)]" data-testid="admin-login-link">
            Atelier Login
          </Link>
        </div>
      </div>
    </footer>
  );
}
