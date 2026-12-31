"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

interface ProgressEntry {
  id: string;
  weight: number | null;
  note: string | null;
  date: string;
}

export function ProfileView() {
  const { data: session } = useSession();
  const [progress, setProgress] = useState<ProgressEntry[]>([]);
  const [newWeight, setNewWeight] = useState("");
  const [newNote, setNewNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [clients, setClients] = useState<Array<{ id: string; name: string; email: string; weight?: number; age?: number }>>([]);
  const isCoach = session?.user?.role === "coach";

  useEffect(() => {
    fetch("/api/progress").then((r) => r.json()).then((d) => setProgress(Array.isArray(d) ? d : [])).catch(() => {});
    if (isCoach) {
      fetch("/api/clients").then((r) => r.json()).then((d) => setClients(Array.isArray(d) ? d : [])).catch(() => {});
    }
  }, [isCoach]);

  async function addProgress() {
    if (!newWeight) return;
    setSaving(true);
    const res = await fetch("/api/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weight: parseFloat(newWeight), note: newNote }),
    });
    if (res.ok) {
      const entry = await res.json();
      setProgress([entry, ...progress]);
      setNewWeight("");
      setNewNote("");
    }
    setSaving(false);
  }

  const latestWeight = progress.find((p) => p.weight)?.weight;
  const prevWeight = progress.slice(1).find((p) => p.weight)?.weight;
  const weightDiff = latestWeight && prevWeight ? (latestWeight - prevWeight).toFixed(1) : null;

  return (
    <div className="page" style={{ padding: 32, maxWidth: 900 }}>
      <h1 style={{ fontSize: 36, marginBottom: 8 }}>Profil</h1>
      <p style={{ color: "#A0A0A0", fontSize: 14, marginBottom: 32 }}>
        {session?.user?.email}
      </p>

      <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, marginBottom: 32 }}>
        {/* Profile card */}
        <div className="card" style={{ padding: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
            <div style={{
              width: 64, height: 64, borderRadius: "50%",
              background: "rgba(117,1,217,0.2)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "#7501D9", fontWeight: 800, fontSize: 24,
              border: "2px solid rgba(117,1,217,0.3)"
            }}>
              {session?.user?.name?.[0]?.toUpperCase()}
            </div>
            <div>
              <div style={{ color: "white", fontWeight: 700, fontSize: 18 }}>{session?.user?.name}</div>
              <div style={{
                color: "#7501D9", fontSize: 12, textTransform: "uppercase",
                letterSpacing: "0.08em", marginTop: 3
              }}>
                {session?.user?.role === "coach" ? "Coach" : "Athlète"}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 16 }}>
            <div style={{
              flex: 1, textAlign: "center", padding: 16,
              background: "rgba(117,1,217,0.08)", borderRadius: 8,
              border: "1px solid rgba(117,1,217,0.15)"
            }}>
              <div style={{
                fontFamily: "'Barlow Condensed', sans-serif",
                fontSize: 28, fontWeight: 800, color: latestWeight ? "#7501D9" : "#555"
              }}>
                {latestWeight ? `${latestWeight}` : "—"}
              </div>
              <div style={{ color: "#A0A0A0", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                kg
              </div>
              {weightDiff && (
                <div style={{
                  fontSize: 11, marginTop: 4,
                  color: parseFloat(weightDiff) < 0 ? "#22D15E" : "#FF4444"
                }}>
                  {parseFloat(weightDiff) > 0 ? "+" : ""}{weightDiff} kg
                </div>
              )}
            </div>
            <div style={{
              flex: 1, textAlign: "center", padding: 16,
              background: "rgba(34,209,94,0.08)", borderRadius: 8,
              border: "1px solid rgba(34,209,94,0.15)"
            }}>
              <div style={{
                fontFamily: "'Barlow Condensed', sans-serif",
                fontSize: 28, fontWeight: 800, color: "#22D15E"
              }}>
                {progress.length}
              </div>
              <div style={{ color: "#A0A0A0", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                entrées
              </div>
            </div>
          </div>
        </div>

        {/* Log weight */}
        <div className="card" style={{ padding: 24 }}>
          <h2 style={{ fontSize: 18, marginBottom: 16 }}>Enregistrer le poids</h2>
          <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
            <input
              type="number"
              step="0.1"
              placeholder="Poids (kg)"
              value={newWeight}
              onChange={(e) => setNewWeight(e.target.value)}
              style={{ flex: 1, padding: "12px 14px", fontSize: 14 }}
            />
          </div>
          <textarea
            placeholder="Notes (optionnel)"
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            rows={2}
            style={{ width: "100%", padding: "12px 14px", fontSize: 14, resize: "none", marginBottom: 12 }}
          />
          <button
            className="btn-primary"
            style={{ width: "100%", padding: "12px 0", fontSize: 14 }}
            onClick={addProgress}
            disabled={!newWeight || saving}
          >
            {saving ? "Sauvegarde..." : "Enregistrer"}
          </button>
        </div>
      </div>

      {/* Progress history */}
      {progress.length > 0 && (
        <div className="card" style={{ padding: 24, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, marginBottom: 16 }}>Historique du poids</h2>

          {/* Simple chart */}
          {progress.filter((p) => p.weight).length > 1 && (
            <div style={{ height: 80, marginBottom: 20, display: "flex", alignItems: "flex-end", gap: 4 }}>
              {progress.filter((p) => p.weight).slice(0, 20).reverse().map((p, i, arr) => {
                const weights = arr.map((x) => x.weight!);
                const min = Math.min(...weights);
                const max = Math.max(...weights);
                const range = max - min || 1;
                const height = Math.max(20, ((p.weight! - min) / range) * 60 + 20);
                return (
                  <div
                    key={p.id}
                    title={`${p.weight}kg — ${new Date(p.date).toLocaleDateString("fr")}`}
                    style={{
                      flex: 1, height, borderRadius: "4px 4px 0 0",
                      background: i === arr.length - 1 ? "#7501D9" : "rgba(117,1,217,0.4)",
                      transition: "height 0.3s ease",
                      minWidth: 8, maxWidth: 40,
                      boxShadow: i === arr.length - 1 ? "0 0 10px rgba(117,1,217,0.5)" : "none"
                    }}
                  />
                );
              })}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {progress.slice(0, 10).map((p) => (
              <div key={p.id} style={{
                display: "flex", alignItems: "center", gap: 16, padding: "10px 14px",
                background: "rgba(255,255,255,0.02)", borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.04)"
              }}>
                <div style={{ color: "#555", fontSize: 12, width: 100, flexShrink: 0 }}>
                  {new Date(p.date).toLocaleDateString("fr", { day: "2-digit", month: "short", year: "2-digit" })}
                </div>
                <div style={{ color: "#7501D9", fontWeight: 700, fontSize: 16, width: 70 }}>
                  {p.weight ? `${p.weight} kg` : "—"}
                </div>
                {p.note && (
                  <div style={{ color: "#A0A0A0", fontSize: 13, flex: 1 }}>{p.note}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Coach: clients list */}
      {isCoach && clients.length > 0 && (
        <div className="card" style={{ padding: 24 }}>
          <h2 style={{ fontSize: 20, marginBottom: 16 }}>Mes Athlètes</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 12 }}>
            {clients.map((c) => (
              <div key={c.id} className="card" style={{ padding: 16, textAlign: "center" }}>
                <div style={{
                  width: 48, height: 48, borderRadius: "50%",
                  background: "rgba(117,1,217,0.15)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "#7501D9", fontWeight: 700, fontSize: 18,
                  margin: "0 auto 12px"
                }}>
                  {c.name[0].toUpperCase()}
                </div>
                <div style={{ color: "white", fontWeight: 600, fontSize: 14, marginBottom: 3 }}>{c.name}</div>
                <div style={{ color: "#555", fontSize: 11 }}>{c.email}</div>
                {c.weight && (
                  <div style={{ marginTop: 8, color: "#7501D9", fontSize: 12 }}>{c.weight} kg</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
