import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, adminApi } from "@/lib/api";
import { usePageMeta } from "@/lib/seo";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, LogOut, Upload, Star, X } from "lucide-react";
import Logo from "@/components/Logo";

const empty = {
  name: "", weave: "Banarasi Silk", color: "", occasion: "Bridal",
  price: 0, short_description: "", fabric_story: "",
  featured: false, in_stock: true,
};

const MAX_IMAGE_SIZE_BYTES = 20 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
]);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|avif)$/i;

const formatINR = (n) => `₹ ${Number(n).toLocaleString("en-IN")}`;
const formatFileSize = (bytes) => {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

export default function AdminDashboard() {
  const navigate = useNavigate();
  usePageMeta({
    title: "Atelier Dashboard — VIBS Sarees",
    description: "VIBS Sarees administration dashboard.",
    path: "/admin",
    noindex: true,
  });
  const fileInputRef = useRef(null);
  const pendingFilesRef = useRef([]);

  const [tab, setTab] = useState("products");
  const [products, setProducts] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [orders, setOrders] = useState([]);
  const [editing, setEditing] = useState(null); // null | "new" | productObj
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState({});

  // Structured image management state
  const [savedImages, setSavedImages] = useState([]); // [{ id, url, storage_path, is_primary, ... }]
  const [loadingImages, setLoadingImages] = useState(false);
  const [pendingFiles, setPendingFiles] = useState([]); // [{ localId, file, previewUrl, isPrimary }]
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null); // null | 0..100
  const [busyImageId, setBusyImageId] = useState(null);

  const token = typeof window !== "undefined" && localStorage.getItem("vibs_admin_token");

  useEffect(() => {
    pendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);

  useEffect(() => {
    return () => {
      pendingFilesRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (!token) {
      navigate("/admin/login");
      return;
    }
    loadAll();
  }, [token, navigate]); // eslint-disable-line

  const revokePending = (items) => {
    items.forEach((item) => URL.revokeObjectURL(item.previewUrl));
  };

  const resetImageState = () => {
    revokePending(pendingFilesRef.current);
    setPendingFiles([]);
    setSavedImages([]);
    setUploadError("");
    setUploadProgress(null);
    setDragActive(false);
    setBusyImageId(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleAuthError = (err) => {
    if (err?.response?.status === 401) {
      localStorage.removeItem("vibs_admin_token");
      toast.error("Session expired. Please sign in again.");
      navigate("/admin/login");
      return true;
    }
    return false;
  };

  const formatApiError = (err, fallback) => {
    if (!err?.response) {
      return "Unable to reach the atelier server. Please check your connection and try again.";
    }
    const detail = err?.response?.data?.detail;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      return detail.map((d) => d?.msg || "Invalid input").join(" · ");
    }
    return fallback;
  };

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
      if (!handleAuthError(err)) {
        toast.error(formatApiError(err, "Could not load atelier data."));
      }
    }
  };

  const loadProductImages = async (productId) => {
    setLoadingImages(true);
    try {
      const res = await adminApi().get(`/products/${productId}/images`);
      setSavedImages(res.data || []);
    } catch (err) {
      if (!handleAuthError(err)) {
        setUploadError(formatApiError(err, "Could not load existing product photographs."));
      }
    } finally {
      setLoadingImages(false);
    }
  };

  const logout = () => {
    resetImageState();
    localStorage.removeItem("vibs_admin_token");
    navigate("/admin/login");
  };

  const startEdit = (p) => {
    resetImageState();
    setEditing(p);
    setForm({
      name: p.name || "",
      weave: p.weave || "",
      color: p.color || "",
      occasion: p.occasion || "",
      price: p.price ?? 0,
      short_description: p.short_description || "",
      fabric_story: p.fabric_story || "",
      featured: Boolean(p.featured),
      in_stock: p.in_stock !== false,
    });
    setErrors({});
    loadProductImages(p.id);
  };

  const startNew = () => {
    resetImageState();
    setEditing("new");
    setForm(empty);
    setErrors({});
  };

  const cancel = () => {
    resetImageState();
    setEditing(null);
    setForm(empty);
    setErrors({});
  };

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const validateForm = (values) => {
    const nextErrors = {};
    if (!String(values.name || "").trim()) nextErrors.name = "Name is required.";
    if (!String(values.weave || "").trim()) nextErrors.weave = "Weave is required.";
    if (!String(values.color || "").trim()) nextErrors.color = "Color is required.";
    if (!String(values.occasion || "").trim()) nextErrors.occasion = "Occasion is required.";
    const parsedPrice = Number(values.price);
    if (
      values.price === "" ||
      values.price === null ||
      values.price === undefined ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0
    ) {
      nextErrors.price = "Enter a valid non-negative price.";
    }
    return nextErrors;
  };

  const addSelectedFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const rejected = [];
    const accepted = [];

    incoming.forEach((file) => {
      const mimeOk = file.type && ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase());
      const extOk = ALLOWED_EXTENSIONS.test(file.name || "");
      if (!mimeOk && !extOk) {
        rejected.push(`${file.name}: unsupported format (use JPEG, PNG, WebP, or AVIF).`);
        return;
      }
      if (file.size === 0) {
        rejected.push(`${file.name}: file is empty.`);
        return;
      }
      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        rejected.push(
          `${file.name} (${formatFileSize(file.size)}) exceeds the 20 MB limit. Maximum image size: 20 MB per photo.`
        );
        return;
      }
      accepted.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        isPrimary: false,
      });
    });

    if (rejected.length > 0) {
      const msg = rejected.join(" ");
      setUploadError(msg);
      toast.error(rejected[0]);
    } else {
      setUploadError("");
    }

    if (accepted.length > 0) {
      setPendingFiles((prev) => {
        const hasAnyPrimary =
          savedImages.some((img) => img.is_primary) || prev.some((item) => item.isPrimary);
        const combined = [...prev, ...accepted];
        if (!hasAnyPrimary && combined.length > 0) {
          combined[0] = { ...combined[0], isPrimary: true };
        }
        return combined;
      });
    }
  };

  const handleFileInputChange = (e) => {
    addSelectedFiles(e.target.files);
    e.target.value = "";
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    addSelectedFiles(e.dataTransfer?.files);
  };

  const removePendingFile = (localId) => {
    setPendingFiles((prev) => {
      const target = prev.find((i) => i.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((i) => i.localId !== localId);
      if (target?.isPrimary && next.length > 0 && !savedImages.some((s) => s.is_primary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
  };

  const setPendingPrimary = (localId) => {
    setPendingFiles((prev) =>
      prev.map((item) => ({ ...item, isPrimary: item.localId === localId }))
    );
  };

  const setSavedPrimary = async (imageId) => {
    if (!editing || editing === "new") return;
    setBusyImageId(imageId);
    setUploadError("");
    try {
      const res = await adminApi().patch(`/products/${editing.id}/images/${imageId}/primary`);
      setSavedImages(res.data.images || []);
      // Clear any pending primary override since user chose a saved image as primary
      setPendingFiles((prev) => prev.map((item) => ({ ...item, isPrimary: false })));
      toast.success("Primary photograph updated.");
      loadAll();
    } catch (err) {
      if (!handleAuthError(err)) {
        const msg = formatApiError(err, "Could not update primary photograph.");
        setUploadError(msg);
        toast.error(msg);
      }
    } finally {
      setBusyImageId(null);
    }
  };

  const deleteSavedImage = async (imageId) => {
    if (!editing || editing === "new") return;
    if (!window.confirm("Remove this photograph permanently?")) return;
    setBusyImageId(imageId);
    setUploadError("");
    try {
      const res = await adminApi().delete(`/products/${editing.id}/images/${imageId}`);
      setSavedImages(res.data.images || []);
      toast.success("Photograph removed.");
      loadAll();
    } catch (err) {
      if (!handleAuthError(err)) {
        const msg = formatApiError(err, "Could not remove photograph.");
        setUploadError(msg);
        toast.error(msg);
      }
    } finally {
      setBusyImageId(null);
    }
  };

  const uploadPendingToProduct = async (productId) => {
    if (pendingFiles.length === 0) return true;

    const formData = new FormData();
    pendingFiles.forEach((item) => {
      formData.append("files", item.file);
    });
    const pendingPrimaryIdx = pendingFiles.findIndex((item) => item.isPrimary);
    if (pendingPrimaryIdx >= 0) {
      formData.append("primary_index", String(pendingPrimaryIdx));
    }

    setUploadProgress(0);
    setUploadError("");
    try {
      const res = await adminApi().post(`/products/${productId}/images`, formData, {
        onUploadProgress: (evt) => {
          if (evt.total) {
            const pct = Math.min(99, Math.round((evt.loaded * 100) / evt.total));
            setUploadProgress(pct);
          }
        },
      });
      setUploadProgress(100);
      revokePending(pendingFiles);
      setPendingFiles([]);
      setSavedImages(res.data.images || []);
      return true;
    } catch (err) {
      setUploadProgress(null);
      if (!handleAuthError(err)) {
        const msg = formatApiError(err, "Could not upload photographs.");
        setUploadError(msg);
        toast.error(msg);
      }
      return false;
    }
  };

  const save = async (e) => {
    e.preventDefault();
    if (saving) return;

    const validationErrors = validateForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      const firstKey = ["name", "weave", "color", "occasion", "price"].find((k) => validationErrors[k]);
      if (firstKey) {
        document.getElementById(`admin-field-form-${firstKey}`)?.focus();
      }
      toast.error("Please fill in all required saree fields.");
      return;
    }

    const basePayload = {
      name: String(form.name).trim(),
      weave: String(form.weave).trim(),
      color: String(form.color).trim(),
      occasion: String(form.occasion).trim(),
      price: Number(form.price),
      short_description: form.short_description || "",
      fabric_story: form.fabric_story || "",
      featured: Boolean(form.featured),
      in_stock: Boolean(form.in_stock),
    };

    setSaving(true);
    setUploadError("");
    try {
      let targetProduct;
      const isNew = editing === "new";
      if (isNew) {
        const res = await adminApi().post("/products", { ...basePayload, images: [] });
        targetProduct = res.data;
      } else {
        const res = await adminApi().put(`/products/${editing.id}`, basePayload);
        targetProduct = res.data;
      }

      if (pendingFiles.length > 0) {
        const uploadedOk = await uploadPendingToProduct(targetProduct.id);
        if (!uploadedOk) {
          // Keep user in Edit mode for the saved product so retry does not create a duplicate.
          if (isNew) {
            setEditing(targetProduct);
            loadAll();
          }
          return;
        }
      }

      toast.success(isNew ? "Saree added to the collection." : "Saree updated.");
      cancel();
      loadAll();
    } catch (err) {
      if (!handleAuthError(err)) {
        toast.error(formatApiError(err, "Could not save."));
      }
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    if (!window.confirm("Remove this saree permanently?")) return;
    try {
      await adminApi().delete(`/products/${id}`);
      toast.success("Removed.");
      loadAll();
    } catch (err) {
      if (!handleAuthError(err)) {
        toast.error(formatApiError(err, "Could not remove."));
      }
    }
  };

  const pendingHasPrimary = pendingFiles.some((item) => item.isPrimary);

  return (
    <main id="main-content" tabIndex={-1} data-testid="admin-dashboard" className="min-h-dvh bg-[var(--vibs-black)] text-[var(--vibs-ivory)] focus:outline-none">
      <header className="border-b border-[var(--vibs-border)] px-5 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-4">
        <Logo size="sm" />
        <nav aria-label="Admin sections" className="flex flex-wrap items-center gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => setTab("products")}
            aria-current={tab === "products" ? "page" : undefined}
            data-testid="tab-products"
            className={`label-tracked min-h-[44px] inline-flex items-center ${tab === "products" ? "text-[var(--vibs-gold)]" : "text-[var(--vibs-ivory)]/70 hover:text-[var(--vibs-gold)]"}`}
          >
            Products
          </button>
          <button
            type="button"
            onClick={() => setTab("enquiries")}
            aria-current={tab === "enquiries" ? "page" : undefined}
            data-testid="tab-enquiries"
            className={`label-tracked min-h-[44px] inline-flex items-center ${tab === "enquiries" ? "text-[var(--vibs-gold)]" : "text-[var(--vibs-ivory)]/70 hover:text-[var(--vibs-gold)]"}`}
          >
            Enquiries
          </button>
          <button
            type="button"
            onClick={() => setTab("orders")}
            aria-current={tab === "orders" ? "page" : undefined}
            data-testid="tab-orders"
            className={`label-tracked min-h-[44px] inline-flex items-center ${tab === "orders" ? "text-[var(--vibs-gold)]" : "text-[var(--vibs-ivory)]/70 hover:text-[var(--vibs-gold)]"}`}
          >
            Orders
          </button>
          <button
            type="button"
            onClick={logout}
            className="label-tracked min-h-[44px] text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] inline-flex items-center gap-2"
            data-testid="admin-logout"
          >
            <LogOut size={14} aria-hidden="true" /> Logout
          </button>
        </nav>
      </header>

      <div className="max-w-[1400px] mx-auto p-5 sm:p-8">
        {tab === "products" && !editing && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-10">
              <h1 className="font-serif text-3xl sm:text-4xl">Sarees ({products.length})</h1>
              <button type="button" onClick={startNew} className="btn-gold-solid" data-testid="add-product-btn">
                <Plus size={14} aria-hidden="true" /> Add Saree
              </button>
            </div>
            <div className="border border-[var(--vibs-border)] overflow-x-auto">
              <table className="w-full min-w-[600px] text-sm">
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
                      <td className="p-4 text-[var(--vibs-ivory)]/75">{p.weave}</td>
                      <td className="p-4 text-[var(--vibs-gold)] tabular-nums">{formatINR(p.price)}</td>
                      <td className="p-4 text-[var(--vibs-ivory)]/75">{p.featured ? "✓" : "—"}</td>
                      <td className="p-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(p)}
                            aria-label={`Edit ${p.name}`}
                            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-[var(--vibs-gold)] hover:text-[var(--vibs-gold-hover)]"
                            data-testid={`edit-product-${p.id}`}
                          >
                            <Pencil size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(p.id)}
                            aria-label={`Delete ${p.name}`}
                            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-[var(--vibs-muted)] hover:text-red-400"
                            data-testid={`delete-product-${p.id}`}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "products" && editing && (
          <form onSubmit={save} noValidate className="max-w-3xl space-y-6" data-testid="product-form">
            <h1 className="font-serif text-3xl mb-6">{editing === "new" ? "New Saree" : `Edit · ${editing.name}`}</h1>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <Field label="Name" required value={form.name} error={errors.name} onChange={(v) => setField("name", v)} testid="form-name" />
              <Field label="Weave" required value={form.weave} error={errors.weave} onChange={(v) => setField("weave", v)} testid="form-weave" />
              <Field label="Color" required value={form.color} error={errors.color} onChange={(v) => setField("color", v)} testid="form-color" />
              <Field label="Occasion" required value={form.occasion} error={errors.occasion} onChange={(v) => setField("occasion", v)} testid="form-occasion" />
              <Field label="Price (INR)" type="number" min={0} required value={form.price} error={errors.price} onChange={(v) => setField("price", v)} testid="form-price" />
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

            {/* Product Photographs Uploader */}
            <div className="space-y-4" data-testid="product-images-uploader">
              <div className="flex items-center justify-between">
                <label className="label-tracked text-[var(--vibs-gold)] block">Product Photographs</label>
                <span className="text-xs text-[var(--vibs-muted)]">JPEG, PNG, WebP, AVIF · Maximum image size: 20 MB per photo.</span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={handleFileInputChange}
                className="hidden"
                data-testid="photo-file-input"
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!dragActive) setDragActive(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragActive(false);
                }}
                onDrop={handleDrop}
                data-testid="photo-dropzone"
                className={`border border-dashed p-8 text-center transition-colors duration-300 ${
                  dragActive
                    ? "border-[var(--vibs-gold)] bg-[var(--vibs-gold)]/10"
                    : "border-[var(--vibs-border)] bg-[var(--vibs-surface)]/50 hover:border-[var(--vibs-gold)]/60"
                }`}
              >
                <Upload size={22} strokeWidth={1.25} className="mx-auto text-[var(--vibs-gold)] mb-3" />
                <p className="font-serif text-lg text-[var(--vibs-ivory)]">
                  Drag &amp; drop saree photographs here
                </p>
                <p className="text-xs text-[var(--vibs-muted)] mt-1 mb-5">
                  Select multiple angles from your computer. Choose one photograph as the primary cover.
                </p>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-gold"
                  data-testid="upload-photos-btn"
                >
                  <Upload size={14} /> Upload Photos
                </button>
              </div>

              {uploadProgress !== null && (
                <div className="space-y-2" data-testid="upload-progress">
                  <div className="flex justify-between text-xs text-[var(--vibs-ivory)]/80">
                    <span className="label-tracked text-[var(--vibs-gold)]">Uploading photographs…</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-[var(--vibs-surface)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--vibs-gold)] transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {uploadError && (
                <p role="alert" className="text-xs text-red-400 border border-red-400/30 bg-red-950/20 px-4 py-3" data-testid="upload-error">
                  {uploadError}
                </p>
              )}

              {loadingImages && (
                <p className="label-tracked text-[var(--vibs-muted)] py-2">Loading photographs…</p>
              )}

              {(savedImages.length > 0 || pendingFiles.length > 0) && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2" data-testid="photo-preview-grid">
                  {savedImages.map((img) => {
                    const isPrimary = img.is_primary && !pendingHasPrimary;
                    const isBusy = busyImageId === img.id;
                    return (
                      <div
                        key={img.id}
                        data-testid={`saved-image-${img.id}`}
                        className={`relative border overflow-hidden bg-[var(--vibs-surface)] ${
                          isPrimary ? "border-[var(--vibs-gold)]" : "border-[var(--vibs-border)]"
                        }`}
                      >
                        <div className="aspect-[3/4] overflow-hidden">
                          <img src={img.url} alt={form.name || "Saree"} className="w-full h-full object-cover" />
                        </div>
                        <button
                          type="button"
                          disabled={isBusy || saving}
                          onClick={() => deleteSavedImage(img.id)}
                          aria-label="Remove photograph"
                          data-testid={`remove-saved-image-${img.id}`}
                          className="absolute top-2 right-2 w-7 h-7 flex items-center justify-center bg-black/80 text-[var(--vibs-ivory)] hover:text-red-400 border border-white/10"
                        >
                          <X size={14} />
                        </button>
                        <div className="p-2.5 flex items-center justify-between gap-2 bg-[var(--vibs-black-2)]">
                          {isPrimary ? (
                            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-[var(--vibs-gold)]">
                              <Star size={11} className="fill-current" /> Primary
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy || saving}
                              onClick={() => setSavedPrimary(img.id)}
                              data-testid={`set-primary-saved-${img.id}`}
                              className="text-[10px] uppercase tracking-[0.2em] text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] inline-flex items-center gap-1.5"
                            >
                              <Star size={11} /> Set Primary
                            </button>
                          )}
                          <span className="text-[10px] text-[var(--vibs-muted)]">Saved</span>
                        </div>
                      </div>
                    );
                  })}

                  {pendingFiles.map((item) => (
                    <div
                      key={item.localId}
                      data-testid={`pending-image-${item.localId}`}
                      className={`relative border overflow-hidden bg-[var(--vibs-surface)] ${
                        item.isPrimary ? "border-[var(--vibs-gold)]" : "border-[var(--vibs-border)]"
                      }`}
                    >
                      <div className="aspect-[3/4] overflow-hidden">
                        <img src={item.previewUrl} alt={item.file.name} className="w-full h-full object-cover" />
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => removePendingFile(item.localId)}
                        aria-label="Remove selected photograph"
                        data-testid={`remove-pending-image-${item.localId}`}
                        className="absolute top-2 right-2 w-7 h-7 flex items-center justify-center bg-black/80 text-[var(--vibs-ivory)] hover:text-red-400 border border-white/10"
                      >
                        <X size={14} />
                      </button>
                      <div className="p-2.5 flex items-center justify-between gap-2 bg-[var(--vibs-black-2)]">
                        {item.isPrimary ? (
                          <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-[var(--vibs-gold)]">
                            <Star size={11} className="fill-current" /> Primary
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setPendingPrimary(item.localId)}
                            data-testid={`set-primary-pending-${item.localId}`}
                            className="text-[10px] uppercase tracking-[0.2em] text-[var(--vibs-muted)] hover:text-[var(--vibs-gold)] inline-flex items-center gap-1.5"
                          >
                            <Star size={11} /> Set Primary
                          </button>
                        )}
                        <span className="text-[10px] text-[var(--vibs-gold)]/80 truncate" title={item.file.name}>
                          {formatFileSize(item.file.size)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-4 pt-4">
              <button type="submit" disabled={saving} className="btn-gold-solid" data-testid="form-submit">
                {saving
                  ? uploadProgress !== null
                    ? `Uploading (${uploadProgress}%)…`
                    : "Saving…"
                  : pendingFiles.length > 0
                    ? `Save & Upload (${pendingFiles.length})`
                    : "Save"}
              </button>
              <button type="button" disabled={saving} onClick={cancel} className="btn-gold" data-testid="form-cancel">Cancel</button>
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

const Field = ({ label, value, onChange, type = "text", testid, required = false, min, error }) => {
  const inputId = `admin-field-${testid}`;
  const errorId = `${inputId}-error`;
  return (
    <div>
      <label htmlFor={inputId} className="label-tracked text-[var(--vibs-gold)] block mb-2">
        {label}
        {required && <span className="text-[var(--vibs-gold)] ml-1" aria-hidden="true">*</span>}
      </label>
      <input
        id={inputId}
        type={type}
        required={required}
        min={min}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`w-full min-h-[44px] bg-transparent border-b py-2 text-[var(--vibs-ivory)] ${
          error
            ? "border-red-400 focus:border-red-400"
            : "border-[var(--vibs-border)] focus:border-[var(--vibs-gold)]"
        }`}
      />
      {error && (
        <p id={errorId} role="alert" className="text-xs text-red-400 mt-1.5" data-testid={`${testid}-error`}>
          {error}
        </p>
      )}
    </div>
  );
};

const TextArea = ({ label, value, onChange, rows = 3, testid }) => {
  const inputId = `admin-field-${testid}`;
  return (
    <div>
      <label htmlFor={inputId} className="label-tracked text-[var(--vibs-gold)] block mb-2">{label}</label>
      <textarea
        id={inputId}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        className="w-full bg-[var(--vibs-surface)] border border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] p-3 text-[var(--vibs-ivory)] text-sm leading-relaxed"
      />
    </div>
  );
};
