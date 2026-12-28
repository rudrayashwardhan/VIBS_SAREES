import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useProducts } from "@/lib/queries";
import { usePageMeta } from "@/lib/seo";
import FadeIn from "@/components/FadeIn";
import SareeImage from "@/components/SareeImage";

const formatINR = (n) => `₹ ${Number(n || 0).toLocaleString("en-IN")}`;

const FILTER_KEYS = ["weave", "color", "occasion"];

const SORT_OPTIONS = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
];

const VALID_SORT_VALUES = new Set(SORT_OPTIONS.map((o) => o.value));

const PRICE_RANGES = [
  { id: "under-40k", label: "Under ₹ 40,000", min: 0, max: 39999 },
  { id: "40k-75k", label: "₹ 40,000 – ₹ 75,000", min: 40000, max: 75000 },
  { id: "75k-120k", label: "₹ 75,000 – ₹ 1,20,000", min: 75001, max: 120000 },
  { id: "above-120k", label: "Above ₹ 1,20,000", min: 120001, max: Infinity },
];

const PRICE_RANGE_MAP = new Map(PRICE_RANGES.map((r) => [r.id, r]));

const parseTimestamp = (iso) => {
  if (!iso) return 0;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : 0;
};

export default function Shop() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { products, isLoading: loading, isError: error, refetch } = useProducts();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Sync homepage collection shortcut handoff (location.state) into URL query params
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (location.state?.weave || location.state?.color || location.state?.occasion) {
      const next = new URLSearchParams(searchParams);
      if (location.state.weave) next.set("weave", location.state.weave);
      else next.delete("weave");
      if (location.state.color) next.set("color", location.state.color);
      else next.delete("color");
      if (location.state.occasion) next.set("occasion", location.state.occasion);
      else next.delete("occasion");
      setSearchParams(next, { replace: true });
    }
  }, [location.state]); // eslint-disable-line react-hooks/exhaustive-deps

  // Derive active state directly from URL search params (falls back cleanly to defaults)
  const query = searchParams.get("q") || "";
  const filters = useMemo(
    () => ({
      weave: searchParams.get("weave") || "All",
      color: searchParams.get("color") || "All",
      occasion: searchParams.get("occasion") || "All",
    }),
    [searchParams]
  );
  const rawPriceId = searchParams.get("price") || "All";
  const priceFilter = PRICE_RANGE_MAP.has(rawPriceId) ? rawPriceId : "All";
  const inStockOnly = searchParams.get("in_stock") === "1";
  const rawSort = searchParams.get("sort") || "featured";
  const sortBy = VALID_SORT_VALUES.has(rawSort) ? rawSort : "featured";

  const updateParam = useCallback(
    (key, value, { replace = false } = {}) => {
      const next = new URLSearchParams(searchParams);
      if (!value || value === "All" || (key === "sort" && value === "featured")) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
      setSearchParams(next, { replace });
    },
    [searchParams, setSearchParams]
  );

  const clearAll = useCallback(() => {
    const next = new URLSearchParams();
    if (sortBy !== "featured") next.set("sort", sortBy);
    setSearchParams(next, { replace: true });
  }, [setSearchParams, sortBy]);

  // Dynamic options strictly from actual Supabase product data
  const options = useMemo(() => {
    const opts = { weave: new Set(), color: new Set(), occasion: new Set() };
    products.forEach((p) => {
      if (p.weave) opts.weave.add(p.weave);
      if (p.color) opts.color.add(p.color);
      if (p.occasion) opts.occasion.add(p.occasion);
    });
    return {
      weave: ["All", ...Array.from(opts.weave).sort((a, b) => a.localeCompare(b))],
      color: ["All", ...Array.from(opts.color).sort((a, b) => a.localeCompare(b))],
      occasion: ["All", ...Array.from(opts.occasion).sort((a, b) => a.localeCompare(b))],
    };
  }, [products]);

  // Only offer price brackets that actually have products in the catalog
  const availablePriceRanges = useMemo(() => {
    return PRICE_RANGES.filter((range) =>
      products.some((p) => {
        const price = Number(p.price) || 0;
        return price >= range.min && price <= range.max;
      })
    );
  }, [products]);

  const hasUnavailableProducts = useMemo(
    () => products.some((p) => p.in_stock === false),
    [products]
  );

  const hasReliableDates = useMemo(
    () => products.some((p) => parseTimestamp(p.created_at) > 0),
    [products]
  );

  const sortOptions = useMemo(
    () =>
      hasReliableDates
        ? SORT_OPTIONS
        : SORT_OPTIONS.filter((opt) => opt.value !== "newest"),
    [hasReliableDates]
  );

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    const activeRange = priceFilter !== "All" ? PRICE_RANGE_MAP.get(priceFilter) : null;

    const matching = products.filter((p) => {
      if (!FILTER_KEYS.every((k) => filters[k] === "All" || p[k] === filters[k])) {
        return false;
      }
      if (inStockOnly && p.in_stock === false) {
        return false;
      }
      if (activeRange) {
        const price = Number(p.price) || 0;
        if (price < activeRange.min || price > activeRange.max) return false;
      }
      if (q) {
        const haystack = [
          p.name,
          p.weave,
          p.color,
          p.occasion,
          p.short_description,
          p.fabric_story,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...matching];
    if (sortBy === "price_asc") {
      sorted.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    } else if (sortBy === "price_desc") {
      sorted.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    } else if (sortBy === "newest") {
      sorted.sort((a, b) => parseTimestamp(b.created_at) - parseTimestamp(a.created_at));
    } else {
      // Featured: featured first, then available first, then newest
      sorted.sort((a, b) => {
        const featDiff = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
        if (featDiff !== 0) return featDiff;
        const stockDiff = Number(b.in_stock !== false) - Number(a.in_stock !== false);
        if (stockDiff !== 0) return stockDiff;
        return parseTimestamp(b.created_at) - parseTimestamp(a.created_at);
      });
    }
    return sorted;
  }, [products, filters, inStockOnly, priceFilter, query, sortBy]);

  // Active filter chips for clear visibility and one-tap removal
  const activeChips = useMemo(() => {
    const chips = [];
    if (query.trim()) {
      chips.push({
        id: "q",
        label: `Search: “${query.trim()}”`,
        onRemove: () => updateParam("q", "", { replace: true }),
      });
    }
    FILTER_KEYS.forEach((key) => {
      if (filters[key] !== "All") {
        const prefix = key.charAt(0).toUpperCase() + key.slice(1);
        chips.push({
          id: key,
          label: `${prefix}: ${filters[key]}`,
          onRemove: () => updateParam(key, "All"),
        });
      }
    });
    if (priceFilter !== "All") {
      const range = PRICE_RANGE_MAP.get(priceFilter);
      if (range) {
        chips.push({
          id: "price",
          label: range.label,
          onRemove: () => updateParam("price", "All"),
        });
      }
    }
    if (inStockOnly) {
      chips.push({
        id: "in_stock",
        label: "Available Only",
        onRemove: () => updateParam("in_stock", ""),
      });
    }
    return chips;
  }, [query, filters, priceFilter, inStockOnly, updateParam]);

  const activeFilterCount = activeChips.filter((c) => c.id !== "q").length;

  const shopTitle =
    filters.weave !== "All"
      ? `${filters.weave} Sarees — VIBS Sarees`
      : filters.occasion !== "All"
        ? `${filters.occasion} Sarees — VIBS Sarees`
        : "Collection — VIBS Sarees";

  usePageMeta({
    title: shopTitle,
    description:
      "Browse the VIBS Sarees collection by weave, colour, occasion, and price. Explore Banarasi silk, katan, organza, georgette, and tissue sarees.",
    path: "/shop",
    image: products[0]?.images?.[0] || "",
    type: "website",
  });

  const renderFilterGroups = (idPrefix = "desktop") => (
    <div className="space-y-6">
      {FILTER_KEYS.map((key) => (
        <div key={`${idPrefix}-${key}`} className="space-y-2.5">
          <p className="label-tracked text-[var(--vibs-muted)] capitalize">{key}</p>
          <div className="flex flex-wrap gap-2">
            {options[key].map((opt) => {
              const active = filters[key] === opt;
              return (
                <button
                  key={`${idPrefix}-${key}-${opt}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateParam(key, opt)}
                  data-testid={
                    idPrefix === "desktop"
                      ? `filter-${key}-${opt.toLowerCase().replace(/\s+/g, "-")}`
                      : `mobile-filter-${key}-${opt.toLowerCase().replace(/\s+/g, "-")}`
                  }
                  className={`label-tracked min-h-[40px] px-3.5 inline-flex items-center border transition-colors duration-200 ${
                    active
                      ? "border-[var(--vibs-gold)] text-[var(--vibs-gold)] bg-[var(--vibs-gold)]/10"
                      : "border-[var(--vibs-border)] text-[var(--vibs-ivory)]/70 hover:border-[var(--vibs-gold)]/60 hover:text-[var(--vibs-ivory)]"
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {availablePriceRanges.length > 1 && (
        <div className="space-y-2.5">
          <p className="label-tracked text-[var(--vibs-muted)]">Price</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={priceFilter === "All"}
              onClick={() => updateParam("price", "All")}
              data-testid={`${idPrefix}-filter-price-all`}
              className={`label-tracked min-h-[40px] px-3.5 inline-flex items-center border transition-colors duration-200 ${
                priceFilter === "All"
                  ? "border-[var(--vibs-gold)] text-[var(--vibs-gold)] bg-[var(--vibs-gold)]/10"
                  : "border-[var(--vibs-border)] text-[var(--vibs-ivory)]/70 hover:border-[var(--vibs-gold)]/60 hover:text-[var(--vibs-ivory)]"
              }`}
            >
              All
            </button>
            {availablePriceRanges.map((range) => {
              const active = priceFilter === range.id;
              return (
                <button
                  key={`${idPrefix}-price-${range.id}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateParam("price", range.id)}
                  data-testid={`${idPrefix}-filter-price-${range.id}`}
                  className={`label-tracked min-h-[40px] px-3.5 inline-flex items-center border transition-colors duration-200 ${
                    active
                      ? "border-[var(--vibs-gold)] text-[var(--vibs-gold)] bg-[var(--vibs-gold)]/10"
                      : "border-[var(--vibs-border)] text-[var(--vibs-ivory)]/70 hover:border-[var(--vibs-gold)]/60 hover:text-[var(--vibs-ivory)]"
                  }`}
                >
                  {range.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {hasUnavailableProducts && (
        <div className="pt-2">
          <label className="inline-flex items-center gap-3 min-h-[44px] cursor-pointer text-sm text-[var(--vibs-ivory)]/85">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => updateParam("in_stock", e.target.checked ? "1" : "")}
              data-testid={`${idPrefix}-filter-in-stock`}
              className="w-4 h-4 accent-[var(--vibs-gold)]"
            />
            <span className="label-tracked text-[var(--vibs-ivory)]/80">Available in stock only</span>
          </label>
        </div>
      )}
    </div>
  );

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-testid="shop-page"
      className="bg-[var(--vibs-black)] pt-28 md:pt-32 focus:outline-none"
    >
      <section className="max-w-[1500px] mx-auto px-5 sm:px-6 md:px-12">
        {/* Header */}
        <FadeIn className="text-center mb-12 md:mb-16">
          <p className="label-tracked text-[var(--vibs-gold)] mb-5">The Collection</p>
          <h1 className="font-serif text-4xl sm:text-5xl md:text-7xl text-[var(--vibs-ivory)] leading-[1.05]">
            Every saree, a season<br />of patient handwork
          </h1>
          <div className="gold-divider mx-auto mt-8 md:mt-10" />
        </FadeIn>

        {/* Search, Sort & Mobile Filter Trigger Toolbar */}
        <div
          data-testid="shop-toolbar"
          className="border-t border-b border-[var(--vibs-border)] py-5 mb-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
        >
          {/* Search input */}
          <div className="relative flex-1 max-w-md">
            <label htmlFor="shop-search-input" className="sr-only">
              Search sarees by name, weave, colour, or occasion
            </label>
            <Search
              size={15}
              strokeWidth={1.4}
              aria-hidden="true"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--vibs-muted)] pointer-events-none"
            />
            <input
              id="shop-search-input"
              type="search"
              value={query}
              onChange={(e) => updateParam("q", e.target.value, { replace: true })}
              placeholder="Search saree, weave, colour…"
              data-testid="shop-search-input"
              className="w-full min-h-[44px] bg-[var(--vibs-black-2)] border border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] pl-10 pr-10 py-2 text-sm text-[var(--vibs-ivory)] placeholder:text-[var(--vibs-muted)] transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => updateParam("q", "", { replace: true })}
                aria-label="Clear search"
                data-testid="shop-search-clear"
                className="absolute right-0 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)]"
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Right controls: count, mobile filter button, sort select */}
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 sm:gap-5">
            {!loading && !error && (
              <p
                data-testid="shop-result-count"
                aria-live="polite"
                className="label-tracked text-[var(--vibs-muted)]"
              >
                {filteredAndSorted.length === products.length
                  ? `${products.length} ${products.length === 1 ? "Saree" : "Sarees"}`
                  : `${filteredAndSorted.length} of ${products.length} ${products.length === 1 ? "Saree" : "Sarees"}`}
              </p>
            )}

            <div className="flex items-center gap-3 w-full sm:w-auto">
              {/* Mobile Filter Drawer Trigger */}
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(true)}
                data-testid="mobile-filters-open-btn"
                aria-expanded={mobileFiltersOpen}
                className="md:hidden flex-1 sm:flex-initial min-h-[44px] px-4 inline-flex items-center justify-center gap-2 border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] text-[var(--vibs-ivory)] hover:border-[var(--vibs-gold)] label-tracked"
              >
                <SlidersHorizontal size={14} strokeWidth={1.4} aria-hidden="true" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 text-[10px] bg-[var(--vibs-gold)] text-[var(--vibs-black)] font-medium">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {/* Sort Select */}
              <div className="flex items-center gap-2.5 flex-1 sm:flex-initial">
                <label
                  htmlFor="shop-sort-select"
                  className="label-tracked text-[var(--vibs-muted)] hidden sm:inline shrink-0"
                >
                  Sort
                </label>
                <select
                  id="shop-sort-select"
                  aria-label="Sort sarees"
                  value={sortBy}
                  onChange={(e) => updateParam("sort", e.target.value)}
                  data-testid="shop-sort-select"
                  className="w-full sm:w-auto min-h-[44px] bg-[var(--vibs-black-2)] border border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] px-3.5 py-2 text-xs uppercase tracking-[0.18em] text-[var(--vibs-ivory)] transition-colors"
                >
                  {sortOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="bg-[var(--vibs-black-2)] text-[var(--vibs-ivory)]"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Desktop Filter Bar */}
        <div
          className="hidden md:block border-b border-[var(--vibs-border)] pb-8 mb-10"
          data-testid="filters-bar"
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:flex-wrap lg:gap-x-10 lg:gap-y-5 lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
              {FILTER_KEYS.map((key) => (
                <div key={key} className="flex items-center gap-3">
                  <span className="label-tracked text-[var(--vibs-muted)] capitalize">{key}</span>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {options[key].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={filters[key] === opt}
                        onClick={() => updateParam(key, opt)}
                        data-testid={`filter-${key}-${opt.toLowerCase().replace(/\s+/g, "-")}`}
                        className={`label-tracked min-h-[36px] inline-flex items-center px-1 transition-colors duration-200 ${
                          filters[key] === opt
                            ? "text-[var(--vibs-gold)] border-b border-[var(--vibs-gold)]"
                            : "text-[var(--vibs-ivory)]/65 hover:text-[var(--vibs-ivory)]"
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {availablePriceRanges.length > 1 && (
                <div className="flex items-center gap-3">
                  <span className="label-tracked text-[var(--vibs-muted)]">Price</span>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <button
                      type="button"
                      aria-pressed={priceFilter === "All"}
                      onClick={() => updateParam("price", "All")}
                      data-testid="filter-price-all"
                      className={`label-tracked min-h-[36px] inline-flex items-center px-1 transition-colors duration-200 ${
                        priceFilter === "All"
                          ? "text-[var(--vibs-gold)] border-b border-[var(--vibs-gold)]"
                          : "text-[var(--vibs-ivory)]/65 hover:text-[var(--vibs-ivory)]"
                      }`}
                    >
                      All
                    </button>
                    {availablePriceRanges.map((range) => (
                      <button
                        key={range.id}
                        type="button"
                        aria-pressed={priceFilter === range.id}
                        onClick={() => updateParam("price", range.id)}
                        data-testid={`filter-price-${range.id}`}
                        className={`label-tracked min-h-[36px] inline-flex items-center px-1 transition-colors duration-200 ${
                          priceFilter === range.id
                            ? "text-[var(--vibs-gold)] border-b border-[var(--vibs-gold)]"
                            : "text-[var(--vibs-ivory)]/65 hover:text-[var(--vibs-ivory)]"
                        }`}
                      >
                        {range.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {hasUnavailableProducts && (
              <label className="inline-flex items-center gap-2.5 min-h-[36px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => updateParam("in_stock", e.target.checked ? "1" : "")}
                  data-testid="filter-in-stock"
                  className="w-4 h-4 accent-[var(--vibs-gold)]"
                />
                <span className="label-tracked text-[var(--vibs-ivory)]/75">Available only</span>
              </label>
            )}
          </div>
        </div>

        {/* Active Filter Chips & Clear All */}
        {activeChips.length > 0 && (
          <div
            data-testid="active-filters-bar"
            className="mb-10 flex flex-wrap items-center gap-2.5"
          >
            {activeChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onRemove}
                data-testid={`active-filter-chip-${chip.id}`}
                className="inline-flex items-center gap-2 min-h-[36px] px-3 border border-[var(--vibs-gold)]/45 bg-[var(--vibs-black-2)] text-[11px] uppercase tracking-[0.18em] text-[var(--vibs-ivory)] hover:border-[var(--vibs-gold)] hover:text-[var(--vibs-gold)] transition-colors"
              >
                <span>{chip.label}</span>
                <X size={12} aria-hidden="true" />
              </button>
            ))}
            <button
              type="button"
              onClick={clearAll}
              data-testid="clear-all-filters-btn"
              className="label-tracked min-h-[36px] px-2 text-[var(--vibs-gold)] hover:text-[var(--vibs-gold-hover)] transition-colors"
            >
              Clear All
            </button>
          </div>
        )}

        {/* Grid */}
        {loading ? (
          <div
            role="status"
            aria-label="Loading saree collection"
            data-testid="shop-loading-skeleton"
            className="grid grid-cols-1 md:grid-cols-2 gap-x-12 lg:gap-x-16 gap-y-20 md:gap-y-24 pb-32"
          >
            {[0, 1, 2, 3].map((slot) => (
              <div key={slot} className="space-y-5" aria-hidden="true">
                <div className="aspect-[3/4] bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/40" />
                <div className="h-3.5 w-36 bg-[var(--vibs-surface)]" />
                <div className="h-6 w-52 bg-[var(--vibs-surface)]" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            data-testid="shop-error-state"
            className="max-w-xl mx-auto text-center border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] px-8 py-20 mb-32"
          >
            <p className="font-serif italic text-[var(--vibs-ivory)]/80 text-2xl">
              Unable to reach the atelier right now.
            </p>
            <p className="text-sm text-[var(--vibs-muted)] mt-4 leading-relaxed">
              Please check your connection and try loading the collection again.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              data-testid="shop-retry-btn"
              className="btn-gold mt-8"
            >
              Try Again
            </button>
          </div>
        ) : products.length === 0 ? (
          <div
            data-testid="shop-catalog-empty"
            className="max-w-xl mx-auto text-center border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] px-8 py-20 mb-32"
          >
            <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/80">
              Our collection is currently being curated.
            </p>
            <p className="text-sm text-[var(--vibs-muted)] mt-4 leading-relaxed">
              Check back shortly or enquire on WhatsApp for private viewing of upcoming weaves.
            </p>
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div
            data-testid="shop-no-results"
            className="max-w-xl mx-auto text-center border border-[var(--vibs-border)] bg-[var(--vibs-black-2)] px-8 py-20 mb-32"
          >
            <p className="font-serif italic text-2xl text-[var(--vibs-ivory)]/80">
              No sarees match this edit.
            </p>
            <p className="text-sm text-[var(--vibs-muted)] mt-4 leading-relaxed">
              Try broadening your search or clearing one of the active filters to view all {products.length}{" "}
              {products.length === 1 ? "saree" : "sarees"} in the collection.
            </p>
            <button
              type="button"
              onClick={clearAll}
              data-testid="empty-clear-filters-btn"
              className="btn-gold mt-8"
            >
              Clear All Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 lg:gap-x-16 gap-y-20 md:gap-y-28 pb-32">
            {filteredAndSorted.map((p, idx) => (
              <FadeIn key={p.id} delay={(idx % 4) * 80}>
                <Link to={`/product/${p.id}`} className="block group" data-testid={`product-card-${p.id}`}>
                  <div className="relative zoom-on-hover overflow-hidden aspect-[3/4] bg-[var(--vibs-surface)] border border-[var(--vibs-border)]/40">
                    {p.images?.[0] ? (
                      <SareeImage
                        src={p.images[0]}
                        variant="card"
                        loading={idx < 2 ? "eager" : "lazy"}
                        fetchPriority={idx === 0 ? "high" : "auto"}
                        alt={p.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center px-6 text-center">
                        <span className="label-tracked text-[var(--vibs-muted)] text-[10px]">
                          Photograph coming soon
                        </span>
                      </div>
                    )}
                    {p.in_stock === false && (
                      <span
                        data-testid={`product-card-unavailable-${p.id}`}
                        className="absolute top-4 left-4 bg-black/80 backdrop-blur-sm border border-[var(--vibs-border)] px-3 py-1.5 label-tracked text-[10px] text-[var(--vibs-ivory)]/85"
                      >
                        Unavailable
                      </span>
                    )}
                  </div>
                  <div className="mt-6 sm:mt-8 flex justify-between items-baseline gap-4">
                    <div className="min-w-0">
                      <p className="label-tracked text-[var(--vibs-muted)] truncate">
                        {[p.weave, p.color, p.occasion].filter(Boolean).join(" · ")}
                      </p>
                      <h2 className="font-serif text-2xl text-[var(--vibs-ivory)] mt-2 group-hover:text-[var(--vibs-gold)] transition-colors duration-300">
                        {p.name}
                      </h2>
                    </div>
                    <span className="font-serif text-lg text-[var(--vibs-gold)] shrink-0 tabular-nums">
                      {formatINR(p.price)}
                    </span>
                  </div>
                </Link>
              </FadeIn>
            ))}
          </div>
        )}
      </section>

      {/* Mobile Filter Drawer (Radix Dialog) */}
      <DialogPrimitive.Root open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            data-testid="mobile-filters-backdrop"
            className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[var(--z-drawer)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-200 motion-reduce:animate-none"
          />
          <DialogPrimitive.Content
            data-testid="mobile-filters-drawer"
            className="fixed top-0 right-0 h-dvh-full w-full max-w-sm bg-[var(--vibs-black-2)] z-[var(--z-drawer)] border-l border-[var(--vibs-border)] focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right data-[state=open]:duration-300 data-[state=closed]:duration-200 motion-reduce:animate-none"
          >
            <div className="h-full flex flex-col">
              <div className="flex items-center justify-between px-6 pt-[calc(1.25rem+env(safe-area-inset-top,0px))] pb-5 border-b border-[var(--vibs-border)]">
                <DialogPrimitive.Title className="font-serif text-2xl text-[var(--vibs-ivory)]">
                  Refine Collection
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="sr-only">
                  Filter sarees by weave, colour, occasion, price range, or availability.
                </DialogPrimitive.Description>
                <DialogPrimitive.Close asChild>
                  <button
                    type="button"
                    aria-label="Close filters"
                    data-testid="mobile-filters-close-btn"
                    className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center text-[var(--vibs-ivory)] hover:text-[var(--vibs-gold)]"
                  >
                    <X size={20} strokeWidth={1.25} aria-hidden="true" />
                  </button>
                </DialogPrimitive.Close>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-6">
                {renderFilterGroups("mobile")}
              </div>

              <div className="border-t border-[var(--vibs-border)] px-6 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] flex items-center gap-3">
                {activeChips.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAll}
                    data-testid="mobile-filters-clear-btn"
                    className="btn-gold px-5"
                  >
                    Clear
                  </button>
                )}
                <DialogPrimitive.Close asChild>
                  <button
                    type="button"
                    data-testid="mobile-filters-apply-btn"
                    className="btn-gold-solid flex-1"
                  >
                    View {filteredAndSorted.length}{" "}
                    {filteredAndSorted.length === 1 ? "Saree" : "Sarees"}
                  </button>
                </DialogPrimitive.Close>
              </div>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </main>
  );
}
