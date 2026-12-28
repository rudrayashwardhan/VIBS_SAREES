import { api } from "@/lib/api";
import { toast } from "sonner";

const SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

let scriptLoading = null;

const loadRazorpayScript = () => {
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptLoading) return scriptLoading;
  scriptLoading = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = SCRIPT_URL;
    s.async = true;
    s.onload = () => {
      if (window.Razorpay) {
        resolve(true);
      } else {
        scriptLoading = null;
        s.remove();
        resolve(false);
      }
    };
    s.onerror = () => {
      scriptLoading = null;
      s.remove();
      resolve(false);
    };
    document.body.appendChild(s);
  });
  return scriptLoading;
};

/**
 * Starts the Razorpay Checkout flow.
 * items: [{ product_id, name, price, qty }]
 * customer: { name, email, phone }
 * onSuccess / onFailure callbacks
 */
export async function startRazorpayCheckout({ items, customer = {}, onSuccess, onFailure }) {
  if (!items?.length) {
    toast.error("Your selections are empty.");
    return;
  }

  // 1. Check gateway enabled
  let cfg;
  try {
    cfg = (await api.get("/config")).data;
  } catch {
    toast.error("Unable to reach the atelier. Try again.");
    return;
  }
  if (!cfg.razorpay_enabled) {
    toast.error("Payments are coming soon. Please use WhatsApp Enquire for now.");
    return;
  }

  // 2. Load checkout.js
  const loaded = await loadRazorpayScript();
  if (!loaded) {
    toast.error("Could not load the payment window.");
    return;
  }

  // 3. Create order on backend
  let order;
  try {
    order = (await api.post("/orders/create", {
      items,
      customer_name: customer.name || "",
      customer_email: customer.email || "",
      customer_phone: customer.phone || "",
    })).data;
  } catch (err) {
    toast.error(err?.response?.data?.detail || "Could not create order.");
    return;
  }

  // 4. Open Razorpay
  const rz = new window.Razorpay({
    key: order.key_id,
    amount: order.amount_paise,
    currency: order.currency,
    name: "VIBS Saree",
    description: `Reservation · ${items.length} saree${items.length > 1 ? "s" : ""}`,
    order_id: order.order_id,
    theme: { color: "#C9A24B", backdrop_color: "#0A0A0A" },
    prefill: {
      name: customer.name || "",
      email: customer.email || "",
      contact: customer.phone || "",
    },
    handler: async (response) => {
      try {
        await api.post("/orders/verify", {
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        });
        toast.success("Reservation confirmed. The atelier will reach out shortly.");
        onSuccess?.(response);
      } catch (err) {
        toast.error("Payment captured but verification failed. We will contact you.");
        onFailure?.(err);
      }
    },
    modal: {
      ondismiss: () => {
        toast.message("Payment window closed.");
      },
    },
  });
  rz.on("payment.failed", (resp) => {
    toast.error("Payment did not go through.");
    onFailure?.(resp);
  });
  rz.open();
}
