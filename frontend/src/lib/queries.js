import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const STORE_CONFIG_QUERY_KEY = ["store-config"];
export const PRODUCTS_QUERY_KEY = ["products"];

export function useStoreConfig() {
  const query = useQuery({
    queryKey: STORE_CONFIG_QUERY_KEY,
    queryFn: async () => {
      const res = await api.get("/config");
      const data = res.data || {};
      return {
        whatsapp: String(data.whatsapp || "").replace(/\D/g, ""),
        razorpayEnabled: Boolean(data.razorpay_enabled),
        razorpayKeyId: String(data.razorpay_key_id || ""),
      };
    },
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: 1,
  });

  return {
    whatsapp: query.data?.whatsapp || "",
    razorpayEnabled: Boolean(query.data?.razorpayEnabled),
    razorpayKeyId: query.data?.razorpayKeyId || "",
    isLoading: query.isLoading,
    isError: query.isError,
  };
}

export function useProducts(options = {}) {
  const { enabled = true } = options;
  const query = useQuery({
    queryKey: PRODUCTS_QUERY_KEY,
    queryFn: async () => {
      const res = await api.get("/products");
      return Array.isArray(res.data) ? res.data : [];
    },
    enabled,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: 1,
  });

  return {
    products: query.data || [],
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useProduct(productId) {
  const query = useQuery({
    queryKey: ["product", productId],
    queryFn: async () => {
      const res = await api.get(`/products/${productId}`);
      return res.data;
    },
    enabled: Boolean(productId),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: (failureCount, err) => {
      if (err?.response?.status === 404) return false;
      return failureCount < 1;
    },
  });

  const isNotFound = Boolean(query.isError && query.error?.response?.status === 404);
  const isNetworkError = Boolean(query.isError && !isNotFound);

  return {
    product: query.data || null,
    isLoading: query.isLoading,
    isError: isNetworkError,
    isNotFound,
    refetch: query.refetch,
  };
}
