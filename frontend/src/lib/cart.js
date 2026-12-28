import { createContext, useCallback, useContext, useEffect, useState } from "react";

const CartContext = createContext(null);

const STORAGE_KEY = "vibs_cart_v1";

const sanitizeCartItems = (rawItems) => {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((item) => item && typeof item.id === "string" && item.id.trim())
    .map((item) => ({
      id: item.id,
      name: String(item.name || "Untitled Saree"),
      price: Math.max(0, Number(item.price) || 0),
      image: item.image || "",
      weave: String(item.weave || ""),
      color: String(item.color || ""),
      occasion: String(item.occasion || ""),
      in_stock: item.in_stock !== false,
      unavailableReason: item.unavailableReason || "",
      qty: Math.max(1, Math.floor(Number(item.qty) || 1)),
    }));
};

export const CartProvider = ({ children }) => {
  const [items, setItems] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? sanitizeCartItems(JSON.parse(raw)) : [];
    } catch {
      return [];
    }
  });
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }, [items]);

  const addItem = useCallback((product, quantity = 1, options = {}) => {
    if (!product || !product.id) return false;
    if (product.in_stock === false) return false;

    const addQty = Math.max(1, Math.floor(Number(quantity) || 1));
    const shouldOpenDrawer = options.openDrawer !== false;

    setItems((prev) => {
      const existing = prev.find((i) => i.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.id === product.id
            ? {
                ...i,
                name: product.name || i.name,
                price: Number(product.price ?? i.price) || 0,
                image: product.images?.[0] || i.image || "",
                weave: product.weave || i.weave || "",
                color: product.color || i.color || "",
                occasion: product.occasion || i.occasion || "",
                in_stock: product.in_stock !== false,
                unavailableReason: "",
                qty: i.qty + addQty,
              }
            : i
        );
      }
      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          price: Number(product.price) || 0,
          image: product.images?.[0] || "",
          weave: product.weave || "",
          color: product.color || "",
          occasion: product.occasion || "",
          in_stock: product.in_stock !== false,
          unavailableReason: "",
          qty: addQty,
        },
      ];
    });

    if (shouldOpenDrawer) {
      setOpen(true);
    }
    return true;
  }, []);

  const removeItem = useCallback((id) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const restoreItems = useCallback((snapshot) => {
    setItems(sanitizeCartItems(snapshot));
  }, []);

  const setQty = useCallback((id, qty) => {
    const nextQty = Math.floor(Number(qty) || 0);
    if (nextQty < 1) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      return;
    }
    setItems((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i;
        // Prevent increasing quantity on unavailable items
        if (i.in_stock === false && nextQty > i.qty) return i;
        return { ...i, qty: nextQty };
      })
    );
  }, []);

  const syncWithProducts = useCallback((liveProducts) => {
    if (!Array.isArray(liveProducts)) return;
    const byId = new Map(liveProducts.map((p) => [p.id, p]));
    setItems((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((item) => {
        const live = byId.get(item.id);
        if (!live) {
          if (item.in_stock !== false || item.unavailableReason !== "No longer available") {
            changed = true;
            return { ...item, in_stock: false, unavailableReason: "No longer available" };
          }
          return item;
        }
        const liveImage = live.images?.[0] || "";
        const liveInStock = live.in_stock !== false;
        const liveReason = liveInStock ? "" : "Currently out of stock";
        if (
          item.name !== live.name ||
          item.price !== live.price ||
          item.image !== liveImage ||
          item.weave !== (live.weave || "") ||
          item.color !== (live.color || "") ||
          item.occasion !== (live.occasion || "") ||
          item.in_stock !== liveInStock ||
          item.unavailableReason !== liveReason
        ) {
          changed = true;
          return {
            ...item,
            name: live.name,
            price: Number(live.price) || 0,
            image: liveImage,
            weave: live.weave || "",
            color: live.color || "",
            occasion: live.occasion || "",
            in_stock: liveInStock,
            unavailableReason: liveReason,
          };
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, []);

  const availableItems = items.filter((i) => i.in_stock !== false);
  const unavailableCount = items.length - availableItems.length;
  const total = availableItems.reduce((acc, i) => acc + i.price * i.qty, 0);
  const count = items.reduce((acc, i) => acc + i.qty, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        availableItems,
        unavailableCount,
        addItem,
        removeItem,
        setQty,
        clear,
        restoreItems,
        syncWithProducts,
        total,
        count,
        open,
        setOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => useContext(CartContext);
