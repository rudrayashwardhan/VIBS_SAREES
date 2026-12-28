import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { usePageMeta } from "@/lib/seo";
import Logo from "@/components/Logo";
import { toast } from "sonner";

export default function AdminLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const usernameRef = useRef(null);
  const passwordRef = useRef(null);
  const navigate = useNavigate();

  usePageMeta({
    title: "Atelier Login — VIBS Sarees",
    description: "VIBS Sarees administration sign-in.",
    path: "/admin/login",
    noindex: true,
  });

  const submit = async (e) => {
    e.preventDefault();
    if (!username.trim()) {
      setErrorMsg("Please enter your username.");
      usernameRef.current?.focus();
      return;
    }
    if (!password) {
      setErrorMsg("Please enter your password.");
      passwordRef.current?.focus();
      return;
    }
    setErrorMsg("");
    setLoading(true);
    try {
      const res = await api.post("/admin/login", { username, password });
      localStorage.setItem("vibs_admin_token", res.data.token);
      toast.success("Welcome back.");
      navigate("/admin");
    } catch (err) {
      let msg;
      if (!err?.response) {
        msg = "Unable to reach the atelier server. Please check your connection and try again.";
      } else if (err.response.status === 401) {
        msg = "Invalid credentials.";
      } else if (err.response.status === 429) {
        msg = err.response.data?.detail || "Too many login attempts. Please wait a moment and try again.";
      } else if (err.response.status === 503) {
        msg = err.response.data?.detail || "Admin authentication is not configured.";
      } else {
        msg = err.response.data?.detail || "Server error. Please try again shortly.";
      }
      setErrorMsg(msg);
      toast.error(msg);
      if (err?.response?.status === 401) {
        passwordRef.current?.focus();
      }
    }
    setLoading(false);
  };

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-testid="admin-login-page"
      className="min-h-dvh flex items-center justify-center bg-[var(--vibs-black)] px-6 py-12 focus:outline-none"
    >
      <div className="w-full max-w-md">
        <div className="text-center mb-12">
          <Logo size="md" />
          <h1 className="label-tracked text-[var(--vibs-muted)] mt-8">Atelier Access</h1>
        </div>
        <form onSubmit={submit} noValidate className="space-y-8 border border-[var(--vibs-border)] p-8 sm:p-10">
          {errorMsg && (
            <p
              id="admin-login-error"
              role="alert"
              data-testid="admin-login-error"
              className="text-xs text-[var(--vibs-gold)] border border-[var(--vibs-gold)]/40 bg-[var(--vibs-surface)] px-4 py-3 leading-relaxed"
            >
              {errorMsg}
            </p>
          )}
          <div>
            <label htmlFor="admin-username" className="label-tracked text-[var(--vibs-gold)] block mb-3">
              Username
            </label>
            <input
              ref={usernameRef}
              id="admin-username"
              name="username"
              type="text"
              autoComplete="username"
              spellCheck={false}
              required
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              aria-invalid={Boolean(errorMsg)}
              aria-describedby={errorMsg ? "admin-login-error" : undefined}
              data-testid="admin-username-input"
              className="w-full min-h-[44px] bg-transparent border-b border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] py-2 text-[var(--vibs-ivory)]"
            />
          </div>
          <div>
            <label htmlFor="admin-password" className="label-tracked text-[var(--vibs-gold)] block mb-3">
              Password
            </label>
            <input
              ref={passwordRef}
              id="admin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              aria-invalid={Boolean(errorMsg)}
              aria-describedby={errorMsg ? "admin-login-error" : undefined}
              data-testid="admin-password-input"
              className="w-full min-h-[44px] bg-transparent border-b border-[var(--vibs-border)] focus:border-[var(--vibs-gold)] py-2 text-[var(--vibs-ivory)]"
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
