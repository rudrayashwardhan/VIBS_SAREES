import "@/App.css";
import { Component, Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Link, useLocation } from "react-router-dom";
import { CartProvider } from "@/lib/cart";
import { usePageMeta } from "@/lib/seo";
import { Toaster } from "@/components/ui/sonner";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import MusicPlayer from "@/components/MusicPlayer";
import Home from "@/pages/Home";

// Route-level code splitting: keep Home eager for instant landing load,
// and split secondary storefront & admin routes into dedicated chunks.
const Shop = lazy(() => import(/* webpackChunkName: "shop" */ "@/pages/Shop"));
const ProductDetail = lazy(
  () => import(/* webpackChunkName: "product-detail" */ "@/pages/ProductDetail")
);
const Cart = lazy(() => import(/* webpackChunkName: "cart" */ "@/pages/Cart"));
const Story = lazy(() => import(/* webpackChunkName: "story" */ "@/pages/Story"));
const Craft = lazy(() => import(/* webpackChunkName: "craft" */ "@/pages/Craft"));
const AdminLogin = lazy(
  () => import(/* webpackChunkName: "admin-login" */ "@/pages/AdminLogin")
);
const AdminDashboard = lazy(
  () => import(/* webpackChunkName: "admin-dashboard" */ "@/pages/AdminDashboard")
);

const RouteFallback = () => (
  <main
    id="main-content"
    tabIndex={-1}
    role="status"
    aria-live="polite"
    className="min-h-dvh bg-[var(--vibs-black)] pt-32 flex flex-col items-center justify-center gap-6 px-6 focus:outline-none"
  >
    <div className="gold-divider" aria-hidden="true" />
    <p className="label-tracked text-[var(--vibs-muted)]">Loading…</p>
  </main>
);

class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main
          id="main-content"
          tabIndex={-1}
          className="min-h-dvh bg-[var(--vibs-black)] pt-32 flex flex-col items-center justify-center gap-6 px-6 text-center focus:outline-none"
        >
          <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/80">
            This page could not be loaded.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-gold"
          >
            Reload Page
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

const MusicGate = () => {
  const { pathname } = useLocation();
  if (pathname.startsWith("/admin")) return null;
  return <MusicPlayer />;
};

const NotFound = () => {
  usePageMeta({
    title: "Page Not Found — VIBS Sarees",
    description: "The page you requested could not be found on VIBS Sarees.",
    noindex: true,
  });

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-testid="not-found-page"
      className="min-h-dvh bg-[var(--vibs-black)] pt-32 flex flex-col items-center justify-center gap-6 px-6 text-center focus:outline-none"
    >
      <p className="label-tracked text-[var(--vibs-gold)]">404</p>
      <h1 className="font-serif text-4xl sm:text-5xl text-[var(--vibs-ivory)]">
        This page could not be found
      </h1>
      <p className="text-sm text-[var(--vibs-muted)] max-w-md leading-relaxed">
        The link may have moved or is no longer available. Explore our current saree collection below.
      </p>
      <div className="mt-4 flex flex-col sm:flex-row gap-4">
        <Link to="/shop" className="btn-gold-solid">
          Discover the Collection
        </Link>
        <Link to="/" className="btn-gold">
          Return Home
        </Link>
      </div>
    </main>
  );
};

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <CartProvider>
          <Navbar />
          <RouteErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/shop" element={<Shop />} />
                <Route path="/product/:id" element={<ProductDetail />} />
                <Route path="/cart" element={<Cart />} />
                <Route path="/story" element={<Story />} />
                <Route path="/craft" element={<Craft />} />
                <Route path="/admin/login" element={<AdminLogin />} />
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </RouteErrorBoundary>
          <Footer />
          <MusicGate />
          <Toaster theme="dark" position="bottom-right" />
        </CartProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
