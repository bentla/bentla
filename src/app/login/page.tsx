"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [isRegister, setIsRegister] = useState(false);
  const [role, setRole] = useState<"coach" | "client">("coach");
  const [form, setForm] = useState({ email: "", password: "", name: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    if (isRegister) {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, role }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Inscription échouée");
        setLoading(false);
        return;
      }
    }

    const result = await signIn("credentials", {
      email: form.email,
      password: form.password,
      redirect: false,
    });

    if (result?.error) {
      setError("Email ou mot de passe invalide");
      setLoading(false);
    } else {
      router.push("/dashboard");
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden" style={{ background: "#0A0A0A" }}>
      {/* Ambient glow */}
      <div className="absolute inset-0 pointer-events-none">
        <div style={{
          position: "absolute", top: "20%", left: "30%",
          width: 400, height: 400,
          background: "rgba(117, 1, 217, 0.12)",
          borderRadius: "50%", filter: "blur(80px)"
        }} />
        <div style={{
          position: "absolute", bottom: "20%", right: "30%",
          width: 300, height: 300,
          background: "rgba(117, 1, 217, 0.08)",
          borderRadius: "50%", filter: "blur(60px)"
        }} />
      </div>

      <div className="relative w-full max-w-md px-4">
        {/* Logo */}
        <div className="text-center mb-10">
          <div className="inline-flex flex-col items-center gap-2">
            <div style={{
              width: 56, height: 56, borderRadius: 14,
              background: "#7501D9",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 28,
              boxShadow: "0 0 30px rgba(117, 1, 217, 0.5)"
            }}>🥊</div>
            <span style={{
              fontFamily: "'Barlow Condensed', sans-serif",
              fontWeight: 800, fontSize: 32,
              letterSpacing: "0.1em", textTransform: "uppercase",
              color: "white"
            }}>Train Like Athlete</span>
            <span style={{ color: "#A0A0A0", fontSize: 13 }}>
              {isRegister ? "Créer votre compte" : "Bienvenue, champion"}
            </span>
          </div>
        </div>

        {/* Card */}
        <div className="card" style={{ padding: 32 }}>
          {isRegister && (
            <div className="flex gap-2 mb-6">
              <button
                type="button"
                onClick={() => setRole("coach")}
                className="btn-primary"
                style={{
                  flex: 1, padding: "10px 0", fontSize: 13, fontWeight: 600,
                  background: role === "coach" ? "#7501D9" : "rgba(255,255,255,0.04)",
                  color: role === "coach" ? "white" : "#A0A0A0",
                  border: role === "coach" ? "none" : "1px solid rgba(255,255,255,0.08)"
                }}
              >
                🏋️ Coach
              </button>
              <button
                type="button"
                onClick={() => setRole("client")}
                style={{
                  flex: 1, padding: "10px 0", fontSize: 13, fontWeight: 600,
                  background: role === "client" ? "#7501D9" : "rgba(255,255,255,0.04)",
                  color: role === "client" ? "white" : "#A0A0A0",
                  border: role === "client" ? "none" : "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 8, cursor: "pointer", transition: "all 0.2s"
                }}
              >
                🥊 Athlète
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {isRegister && (
              <div>
                <label style={{ color: "#A0A0A0", fontSize: 12, fontWeight: 500, display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Nom complet
                </label>
                <input
                  type="text"
                  placeholder="John Smith"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  style={{ width: "100%", padding: "12px 14px", fontSize: 14 }}
                  required
                />
              </div>
            )}
            <div>
              <label style={{ color: "#A0A0A0", fontSize: 12, fontWeight: 500, display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Email
              </label>
              <input
                type="email"
                placeholder="coach@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                style={{ width: "100%", padding: "12px 14px", fontSize: 14 }}
                required
              />
            </div>
            <div>
              <label style={{ color: "#A0A0A0", fontSize: 12, fontWeight: 500, display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Mot de passe
              </label>
              <input
                type="password"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                style={{ width: "100%", padding: "12px 14px", fontSize: 14 }}
                required
              />
            </div>

            {error && (
              <div style={{
                background: "rgba(255, 68, 68, 0.1)", border: "1px solid rgba(255, 68, 68, 0.2)",
                color: "#FF4444", fontSize: 13, padding: "12px 14px", borderRadius: 8
              }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
              style={{ padding: "14px 0", fontSize: 15, fontWeight: 600, marginTop: 4 }}
            >
              {loading ? "Connexion..." : isRegister ? "Créer le compte" : "Se connecter"}
            </button>
          </form>

          <div style={{ marginTop: 20, textAlign: "center" }}>
            <button
              type="button"
              onClick={() => { setIsRegister(!isRegister); setError(""); }}
              style={{ color: "#A0A0A0", fontSize: 13, background: "none", border: "none", cursor: "pointer", transition: "color 0.2s" }}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#7501D9")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "#A0A0A0")}
            >
              {isRegister ? "Déjà un compte ? Se connecter" : "Pas encore de compte ? S'inscrire"}
            </button>
          </div>

          {!isRegister && (
            <div style={{ marginTop: 20, paddingTop: 20, borderTop: "1px solid rgba(255,255,255,0.06)" }}>
              <p style={{ color: "#555", fontSize: 11, textAlign: "center", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                Comptes démo
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setForm({ email: "coach@demo.com", password: "demo123", name: "" })}
                  className="btn-ghost"
                  style={{ padding: "8px 0", fontSize: 12 }}
                >
                  Coach Demo
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ email: "athlete@demo.com", password: "demo123", name: "" })}
                  className="btn-ghost"
                  style={{ padding: "8px 0", fontSize: 12 }}
                >
                  Athlète Demo
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
