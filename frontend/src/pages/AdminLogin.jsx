import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import Logo from "@/components/Logo";
import { toast } from "sonner";

export default function AdminLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post("/admin/login", { username, password });
      localStorage.setItem("vibs_admin_token", res.data.token);
      toast.success("Welcome back.");
      navigate("/admin");
    } catch {
      toast.error("Invalid credentials.");
    }
    setLoading(false);
  };

  return (
    <main data-testid="admin-login-page" className="min-h-screen flex items-center justify-center bg-[var(--vibs-black)] px-6">
      <div className="w-full max-w-md">
        <div className="text-center mb-12">
          <Logo size="md" />
          <p className="label-tracked text-[var(--vibs-muted)] mt-8">Atelier Access</p>
        </div>
        <form onSubmit={submit} className="space-y-8 border border-[var(--vibs-border)] p-10">
          <div>
            <label className="label-tracked text-[var(--vibs-gold)] block mb-3">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              data-testid="admin-username-input"
              className="w-full bg-transparent border-b border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] outline-none py-2 text-[var(--vibs-ivory)]"
            />
          </div>
          <div>
            <label className="label-tracked text-[var(--vibs-gold)] block mb-3">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="admin-password-input"
              className="w-full bg-transparent border-b border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] outline-none py-2 text-[var(--vibs-ivory)]"
            />
          </div>
          <button type="submit" disabled={loading} className="btn-gold-solid w-full" data-testid="admin-submit-btn">
            {loading ? "Entering…" : "Enter"}
          </button>
        </form>
      </div>
    </main>
  );
}
