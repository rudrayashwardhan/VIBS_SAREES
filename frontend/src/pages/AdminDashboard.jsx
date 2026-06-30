import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, adminApi } from "@/lib/api";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, LogOut } from "lucide-react";
import Logo from "@/components/Logo";

const empty = {
  name: "", weave: "Banarasi Silk", color: "", occasion: "Bridal",
  price: 0, short_description: "", fabric_story: "", images: [],
  featured: false, in_stock: true,
};

const formatINR = (n) => `₹ ${Number(n).toLocaleString("en-IN")}`;

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("products");
  const [products, setProducts] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [orders, setOrders] = useState([]);
  const [editing, setEditing] = useState(null); // null | "new" | productObj
  const [form, setForm] = useState(empty);

  const token = typeof window !== "undefined" && localStorage.getItem("vibs_admin_token");

  useEffect(() => {
    if (!token) {
      navigate("/admin/login");
      return;
    }
    loadAll();
  }, [token, navigate]); // eslint-disable-line

  const loadAll = async () => {
    try {
      const [pRes, eRes, oRes] = await Promise.all([
        api.get("/products"),
        adminApi().get("/enquiries"),
        adminApi().get("/orders"),
      ]);
      setProducts(pRes.data);
      setEnquiries(eRes.data);
      setOrders(oRes.data);
    } catch (err) {
      if (err?.response?.status === 401) {
        localStorage.removeItem("vibs_admin_token");
        navigate("/admin/login");
      }
    }
  };

  const logout = () => {
    localStorage.removeItem("vibs_admin_token");
    navigate("/admin/login");
  };

  const startEdit = (p) => {
    setEditing(p);
    setForm({ ...p, images: p.images || [] });
  };
  const startNew = () => {
    setEditing("new");
    setForm(empty);
  };
  const cancel = () => { setEditing(null); setForm(empty); };

  const save = async (e) => {
    e.preventDefault();
    const payload = { ...form, price: Number(form.price) };
    try {
      if (editing === "new") {
        await adminApi().post("/products", payload);
        toast.success("Saree added to the collection.");
      } else {
        await adminApi().put(`/products/${editing.id}`, payload);
        toast.success("Saree updated.");
      }
      cancel();
      loadAll();
    } catch {
      toast.error("Could not save.");
    }
  };

  const remove = async (id) => {
    if (!window.confirm("Remove this saree permanently?")) return;
    await adminApi().delete(`/products/${id}`);
    toast.success("Removed.");
    loadAll();
  };

  const updateImagesField = (val) => {
    const arr = val.split("\n").map((s) => s.trim()).filter(Boolean);
    setForm((f) => ({ ...f, images: arr }));
  };

  return (
    <main data-testid="admin-dashboard" className="min-h-screen bg-[var(--vibs-black)] text-[var(--vibs-ivory)]">
      <header className="border-b border-[var(--vibs-border)] px-8 py-6 flex items-center justify-between">
        <Logo size="sm" />
        <div className="flex items-center gap-8">
          <button onClick={() => setTab("products")} data-testid="tab-products" className={`label-tracked ${tab === "products" ? "text-[var(--vibs-gold)]" : "text-[var(--vibs-ivory)]/60"}`}>Products</button>
          <button onClick={() => setTab("enquiries")} data-testid="tab-enquiries" className={`label-tracked ${tab === "enquiries" ? "text-[var(--vibs-gold)]" : "text-[var(--vibs-ivory)]/60"}`}>Enquiries</button>
          <button onClick={() => setTab("orders")} data-testid="tab-orders" className={`label-tracked ${tab === "orders" ? "text-[var(--vibs-gold)]" : "text-[var(--vibs-ivory)]/60"}`}>Orders</button>
          <button onClick={logout} className="label-tracked text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] flex items-center gap-2" data-testid="admin-logout">
            <LogOut size={14} /> Logout
          </button>
        </div>
      </header>

      <div className="max-w-[1400px] mx-auto p-8">
        {tab === "products" && !editing && (
          <>
            <div className="flex items-center justify-between mb-10">
              <h1 className="font-serif text-4xl">Sarees ({products.length})</h1>
              <button onClick={startNew} className="btn-gold-solid" data-testid="add-product-btn">
                <Plus size={14} /> Add Saree
              </button>
            </div>
            <div className="border border-[var(--vibs-border)]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--vibs-border)] text-left">
                    <th className="label-tracked text-[var(--vibs-muted)] p-4">Name</th>
                    <th className="label-tracked text-[var(--vibs-muted)] p-4">Weave</th>
                    <th className="label-tracked text-[var(--vibs-muted)] p-4">Price</th>
                    <th className="label-tracked text-[var(--vibs-muted)] p-4">Featured</th>
                    <th className="label-tracked text-[var(--vibs-muted)] p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id} className="border-b border-[var(--vibs-border)]/50 hover:bg-white/[0.02]">
                      <td className="p-4 font-serif text-base">{p.name}</td>
                      <td className="p-4 text-[var(--vibs-ivory)]/70">{p.weave}</td>
                      <td className="p-4 text-[var(--vibs-gold)]">{formatINR(p.price)}</td>
                      <td className="p-4 text-[var(--vibs-ivory)]/70">{p.featured ? "✓" : "—"}</td>
                      <td className="p-4 text-right space-x-4">
                        <button onClick={() => startEdit(p)} className="text-[var(--vibs-gold)] hover:text-[var(--vibs-gold-hover)]" data-testid={`edit-product-${p.id}`}>
                          <Pencil size={14} />
                        </button>
                        <button onClick={() => remove(p.id)} className="text-[var(--vibs-muted)] hover:text-red-400" data-testid={`delete-product-${p.id}`}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "products" && editing && (
          <form onSubmit={save} className="max-w-3xl space-y-6" data-testid="product-form">
            <h2 className="font-serif text-3xl mb-6">{editing === "new" ? "New Saree" : `Edit · ${editing.name}`}</h2>
            <div className="grid grid-cols-2 gap-6">
              <Field label="Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} testid="form-name" />
              <Field label="Weave" value={form.weave} onChange={(v) => setForm({ ...form, weave: v })} testid="form-weave" />
              <Field label="Color" value={form.color} onChange={(v) => setForm({ ...form, color: v })} testid="form-color" />
              <Field label="Occasion" value={form.occasion} onChange={(v) => setForm({ ...form, occasion: v })} testid="form-occasion" />
              <Field label="Price (INR)" type="number" value={form.price} onChange={(v) => setForm({ ...form, price: v })} testid="form-price" />
              <div className="flex items-center gap-6 pt-8">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })} data-testid="form-featured" />
                  Featured
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.in_stock} onChange={(e) => setForm({ ...form, in_stock: e.target.checked })} data-testid="form-instock" />
                  In stock
                </label>
              </div>
            </div>
            <TextArea label="Short Description" value={form.short_description} onChange={(v) => setForm({ ...form, short_description: v })} testid="form-short" />
            <TextArea label="Fabric Story" rows={6} value={form.fabric_story} onChange={(v) => setForm({ ...form, fabric_story: v })} testid="form-story" />
            <TextArea label="Images (one URL per line)" rows={4} value={form.images.join("\n")} onChange={updateImagesField} testid="form-images" />
            <div className="flex gap-4 pt-4">
              <button type="submit" className="btn-gold-solid" data-testid="form-submit">Save</button>
              <button type="button" onClick={cancel} className="btn-gold" data-testid="form-cancel">Cancel</button>
            </div>
          </form>
        )}

        {tab === "enquiries" && (
          <>
            <h1 className="font-serif text-4xl mb-10">Enquiries ({enquiries.length})</h1>
            {enquiries.length === 0 ? (
              <p className="text-[var(--vibs-muted)] italic">No enquiries yet.</p>
            ) : (
              <ul className="space-y-6">
                {enquiries.map((e) => (
                  <li key={e.id} className="border border-[var(--vibs-border)] p-6">
                    <div className="flex justify-between mb-3">
                      <p className="font-serif text-xl">{e.name}</p>
                      <p className="label-tracked text-[var(--vibs-muted)]">{new Date(e.created_at).toLocaleString()}</p>
                    </div>
                    <p className="text-sm text-[var(--vibs-ivory)]/70 mb-2">{e.phone} · {e.email}</p>
                    <p className="text-[var(--vibs-ivory)]/80 leading-relaxed">{e.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {tab === "orders" && (
          <>
            <h1 className="font-serif text-4xl mb-10">Orders ({orders.length})</h1>
            {orders.length === 0 ? (
              <p className="text-[var(--vibs-muted)] italic">No orders yet. Add live Razorpay keys to enable payments.</p>
            ) : (
              <ul className="space-y-6">
                {orders.map((o) => (
                  <li key={o.id} className="border border-[var(--vibs-border)] p-6" data-testid={`order-${o.id}`}>
                    <div className="flex justify-between items-baseline mb-3">
                      <div>
                        <p className="font-serif text-xl">{formatINR(o.amount_inr)}</p>
                        <p className="text-xs text-[var(--vibs-muted)] mt-1">{o.razorpay_order_id}</p>
                      </div>
                      <span className={`label-tracked px-3 py-1 border ${o.status === "paid" ? "text-[var(--vibs-gold)] border-[var(--vibs-gold)]" : o.status === "failed" ? "text-red-400 border-red-400/40" : "text-[var(--vibs-muted)] border-[var(--vibs-border)]"}`}>
                        {o.status}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--vibs-ivory)]/70">
                      {o.customer_name || "—"} · {o.customer_email || "—"} · {o.customer_phone || "—"}
                    </p>
                    <p className="label-tracked text-[var(--vibs-muted)] mt-3">{new Date(o.created_at).toLocaleString()}</p>
                    <ul className="mt-4 space-y-1 text-sm text-[var(--vibs-ivory)]/80">
                      {o.items?.map((it, i) => (
                        <li key={i}>· {it.name} × {it.qty} — {formatINR(it.price * it.qty)}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </main>
  );
}

const Field = ({ label, value, onChange, type = "text", testid }) => (
  <div>
    <label className="label-tracked text-[var(--vibs-gold)] block mb-2">{label}</label>
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      data-testid={testid}
      className="w-full bg-transparent border-b border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] outline-none py-2 text-[var(--vibs-ivory)]"
    />
  </div>
);

const TextArea = ({ label, value, onChange, rows = 3, testid }) => (
  <div>
    <label className="label-tracked text-[var(--vibs-gold)] block mb-2">{label}</label>
    <textarea
      rows={rows}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      data-testid={testid}
      className="w-full bg-[var(--vibs-surface)] border border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] outline-none p-3 text-[var(--vibs-ivory)] text-sm leading-relaxed"
    />
  </div>
);
