"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { RotateCcw, Trophy, Timer, Calendar, Plus } from "lucide-react";

interface TrainingSession {
  id: string;
  title: string;
  date: string;
  duration?: number;
  type: string;
  status: string;
  notes?: string;
}

type TimerPhase = "idle" | "round" | "rest" | "finished";

function RoundTimer() {
  const [roundDuration, setRoundDuration] = useState(180); // 3 min default
  const [restDuration, setRestDuration] = useState(60);    // 1 min rest
  const [totalRounds, setTotalRounds] = useState(6);
  const [currentRound, setCurrentRound] = useState(1);
  const [timeLeft, setTimeLeft] = useState(180);
  const [phase, setPhase] = useState<TimerPhase>("idle");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  function playBeep(freq: number, duration: number) {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContext();
      }
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Audio not available
    }
  }

  useEffect(() => {
    if (phase === "idle" || phase === "finished") return;

    intervalRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          // Transition
          if (phase === "round") {
            if (currentRound >= totalRounds) {
              playBeep(880, 1);
              setPhase("finished");
              return 0;
            }
            playBeep(660, 0.5);
            setPhase("rest");
            return restDuration;
          } else {
            playBeep(440, 0.3);
            setCurrentRound((r) => r + 1);
            setPhase("round");
            return roundDuration;
          }
        }
        if (prev === 10) playBeep(880, 0.2); // warning beep
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [phase, currentRound, totalRounds, roundDuration, restDuration]);

  function start() {
    setCurrentRound(1);
    setTimeLeft(roundDuration);
    setPhase("round");
    playBeep(440, 0.3);
  }

  function pause() {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setPhase("idle");
  }

  function reset() {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setPhase("idle");
    setCurrentRound(1);
    setTimeLeft(roundDuration);
  }

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const isRunning = phase === "round" || phase === "rest";

  const phaseColor = {
    idle: "#7501D9",
    round: "#7501D9",
    rest: "#22D15E",
    finished: "#FF8C00",
  }[phase];

  const progress = phase === "round"
    ? ((roundDuration - timeLeft) / roundDuration) * 100
    : phase === "rest"
    ? ((restDuration - timeLeft) / restDuration) * 100
    : 0;

  const circumference = 2 * Math.PI * 90;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 32 }}>
      {/* Phase label */}
      <div style={{ textAlign: "center" }}>
        <span style={{
          fontFamily: "'Barlow Condensed', sans-serif",
          fontSize: 14, letterSpacing: "0.15em",
          textTransform: "uppercase",
          color: phaseColor,
          padding: "4px 16px",
          background: `${phaseColor}22`,
          borderRadius: 4,
          border: `1px solid ${phaseColor}44`
        }}>
          {phase === "idle" ? "PRÊT" : phase === "round" ? `ROUND ${currentRound} / ${totalRounds}` : phase === "rest" ? "REPOS" : "TERMINÉ"}
        </span>
      </div>

      {/* Circular timer */}
      <div style={{ position: "relative", width: 220, height: 220 }}>
        <svg width={220} height={220} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={110} cy={110} r={90} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={8} />
          <circle
            cx={110} cy={110} r={90} fill="none"
            stroke={phaseColor}
            strokeWidth={8}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference - (progress / 100) * circumference}
            style={{ transition: "stroke-dashoffset 0.9s linear, stroke 0.3s ease", filter: `drop-shadow(0 0 8px ${phaseColor})` }}
          />
        </svg>
        <div style={{
          position: "absolute", inset: 0,
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center"
        }}>
          <div style={{
            fontFamily: "'Barlow', sans-serif",
            fontSize: 64, fontWeight: 800, color: "white", lineHeight: 1,
            letterSpacing: "-2px",
            textShadow: phase !== "idle" ? `0 0 30px ${phaseColor}88` : "none"
          }}>
            {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
          </div>
          {isRunning && (
            <div style={{ color: "#A0A0A0", fontSize: 12, marginTop: 6 }}>
              {phase === "round" ? "Boxe !" : "Soufflez..."}
            </div>
          )}
        </div>
      </div>

      {/* Controls */}
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        {!isRunning && phase !== "finished" && (
          <button
            onClick={start}
            className="btn-primary glow"
            style={{ padding: "14px 40px", fontSize: 16, fontWeight: 700 }}
          >
            {phase === "idle" ? "DÉMARRER" : "REPRENDRE"}
          </button>
        )}
        {isRunning && (
          <button
            onClick={pause}
            style={{
              padding: "14px 40px", fontSize: 16, fontWeight: 700,
              background: "rgba(255,255,255,0.08)", color: "white",
              border: "1px solid rgba(255,255,255,0.15)",
              borderRadius: 8, cursor: "pointer"
            }}
          >
            PAUSE
          </button>
        )}
        {phase !== "idle" && (
          <button
            onClick={reset}
            className="btn-ghost"
            style={{ padding: "14px 20px", fontSize: 14 }}
          >
            <RotateCcw size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: 6 }} />Reset
          </button>
        )}
      </div>

      {/* Settings */}
      {!isRunning && (
        <div className="card" style={{ width: "100%", maxWidth: 480, padding: 24 }}>
          <h3 style={{ fontSize: 16, marginBottom: 18, color: "#A0A0A0" }}>Paramètres</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 }}>
            <div>
              <label style={{ color: "#A0A0A0", fontSize: 11, display: "block", marginBottom: 6, textTransform: "uppercase" }}>
                Durée round (s)
              </label>
              <input
                type="number" min={30} max={600} step={30}
                value={roundDuration}
                onChange={(e) => {
                  const val = parseInt(e.target.value) || 180;
                  setRoundDuration(val);
                  if (phase === "idle") setTimeLeft(val);
                }}
                style={{ width: "100%", padding: "10px", fontSize: 14 }}
              />
            </div>
            <div>
              <label style={{ color: "#A0A0A0", fontSize: 11, display: "block", marginBottom: 6, textTransform: "uppercase" }}>
                Repos (s)
              </label>
              <input
                type="number" min={10} max={300} step={10}
                value={restDuration}
                onChange={(e) => setRestDuration(parseInt(e.target.value) || 60)}
                style={{ width: "100%", padding: "10px", fontSize: 14 }}
              />
            </div>
            <div>
              <label style={{ color: "#A0A0A0", fontSize: 11, display: "block", marginBottom: 6, textTransform: "uppercase" }}>
                Rounds
              </label>
              <input
                type="number" min={1} max={20}
                value={totalRounds}
                onChange={(e) => setTotalRounds(parseInt(e.target.value) || 6)}
                style={{ width: "100%", padding: "10px", fontSize: 14 }}
              />
            </div>
          </div>
          <div style={{ marginTop: 12, padding: "10px 14px", background: "rgba(117,1,217,0.08)", borderRadius: 8, border: "1px solid rgba(117,1,217,0.15)" }}>
            <span style={{ color: "#A0A0A0", fontSize: 12 }}>
              Durée totale estimée: <span style={{ color: "#7501D9", fontWeight: 600 }}>
                {Math.floor((roundDuration * totalRounds + restDuration * (totalRounds - 1)) / 60)} min {(roundDuration * totalRounds + restDuration * (totalRounds - 1)) % 60}s
              </span>
            </span>
          </div>
        </div>
      )}

      {phase === "finished" && (
        <div className="card" style={{ textAlign: "center", padding: 24, borderColor: "rgba(34, 209, 94, 0.3)" }}>
          <Trophy size={38} color="#22D15E" style={{ margin: "0 auto 12px" }} />
          <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 24, color: "#22D15E" }}>
            ENTRAÎNEMENT TERMINÉ !
          </div>
          <div style={{ color: "#A0A0A0", fontSize: 13, marginTop: 8 }}>
            {totalRounds} rounds · {Math.floor((roundDuration * totalRounds) / 60)} min de boxe
          </div>
        </div>
      )}
    </div>
  );
}

export function SessionView() {
  const { data: session } = useSession();
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [showTimer, setShowTimer] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [clients, setClients] = useState<Array<{ id: string; name: string }>>([]);
  const [newSession, setNewSession] = useState({
    title: "", date: "", duration: 60, type: "training", notes: "", clientId: ""
  });

  const isCoach = session?.user?.role === "coach";

  useEffect(() => {
    fetch("/api/sessions").then((r) => r.json()).then((d) => { setSessions(Array.isArray(d) ? d : []); setLoading(false); }).catch(() => setLoading(false));
    if (isCoach) {
      fetch("/api/clients").then((r) => r.json()).then((d) => setClients(Array.isArray(d) ? d : [])).catch(() => {});
    }
  }, [isCoach]);

  async function createSession() {
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newSession),
    });
    if (res.ok) {
      const s = await res.json();
      setSessions([s, ...sessions]);
      setShowCreate(false);
      setNewSession({ title: "", date: "", duration: 60, type: "training", notes: "", clientId: "" });
    }
  }

  const typeColors: Record<string, string> = {
    training: "#7501D9",
    sparring: "#FF4444",
    assessment: "#22D15E",
  };

  const statusColors: Record<string, string> = {
    scheduled: "#A0A0A0",
    completed: "#22D15E",
    cancelled: "#FF4444",
  };

  const upcoming = sessions.filter((s) => new Date(s.date) >= new Date() && s.status === "scheduled");
  const past = sessions.filter((s) => new Date(s.date) < new Date() || s.status === "completed");

  if (loading) return <div style={{ padding: 32, color: "#A0A0A0" }}>Chargement...</div>;

  return (
    <div className="page" style={{ padding: 32, maxWidth: 1000 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 32 }}>
        <h1 style={{ fontSize: 36 }}>Séances</h1>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={() => setShowTimer(!showTimer)}
            style={{
              padding: "10px 16px", fontSize: 13,
              background: showTimer ? "rgba(117,1,217,0.15)" : "rgba(255,255,255,0.04)",
              border: showTimer ? "1px solid rgba(117,1,217,0.3)" : "1px solid rgba(255,255,255,0.08)",
              color: showTimer ? "#7501D9" : "#A0A0A0",
              borderRadius: 8, cursor: "pointer", transition: "all 0.2s"
            }}
          >
            <Timer size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: 6 }} />Chronomètre
          </button>
          <button className="btn-primary" style={{ padding: "10px 18px", fontSize: 13 }}
            onClick={() => setShowCreate(true)}>
            <Plus size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} />Planifier
          </button>
        </div>
      </div>

      {/* Round Timer */}
      {showTimer && (
        <div className="card timer-card" style={{ padding: 32, marginBottom: 32, textAlign: "center" }}>
          <h2 style={{ fontSize: 22, marginBottom: 24, color: "#A0A0A0" }}>CHRONOMÈTRE DE ROUNDS</h2>
          <RoundTimer />
        </div>
      )}

      {/* Create modal */}
      {showCreate && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200,
          display: "flex", alignItems: "center", justifyContent: "center", padding: 24
        }}>
          <div className="card" style={{ width: "100%", maxWidth: 480, padding: 28 }}>
            <h2 style={{ fontSize: 24, marginBottom: 20 }}>Planifier une séance</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Titre *</label>
                <input value={newSession.title} onChange={(e) => setNewSession({ ...newSession, title: e.target.value })}
                  placeholder="Ex: Entraînement technique" style={{ width: "100%", padding: "12px 14px", fontSize: 14 }} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Date et heure *</label>
                  <input type="datetime-local" value={newSession.date} onChange={(e) => setNewSession({ ...newSession, date: e.target.value })}
                    style={{ width: "100%", padding: "12px 14px", fontSize: 14 }} />
                </div>
                <div>
                  <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Durée (min)</label>
                  <input type="number" value={newSession.duration} onChange={(e) => setNewSession({ ...newSession, duration: parseInt(e.target.value) || 60 })}
                    style={{ width: "100%", padding: "12px 14px", fontSize: 14 }} />
                </div>
              </div>
              <div>
                <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Type</label>
                <select value={newSession.type} onChange={(e) => setNewSession({ ...newSession, type: e.target.value })}
                  style={{ width: "100%", padding: "12px 14px", fontSize: 14 }}>
                  <option value="training">Entraînement</option>
                  <option value="sparring">Sparring</option>
                  <option value="assessment">Évaluation</option>
                </select>
              </div>
              {isCoach && clients.length > 0 && (
                <div>
                  <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Pour l&apos;athlète</label>
                  <select value={newSession.clientId} onChange={(e) => setNewSession({ ...newSession, clientId: e.target.value })}
                    style={{ width: "100%", padding: "12px 14px", fontSize: 14 }}>
                    <option value="">Moi-même (coach)</option>
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Notes</label>
                <textarea value={newSession.notes} onChange={(e) => setNewSession({ ...newSession, notes: e.target.value })}
                  placeholder="Objectifs, consignes..." rows={3}
                  style={{ width: "100%", padding: "12px 14px", fontSize: 14, resize: "vertical" }} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button className="btn-primary" style={{ flex: 1, padding: "12px 0", fontSize: 14 }}
                onClick={createSession} disabled={!newSession.title || !newSession.date}>
                Planifier
              </button>
              <button className="btn-ghost" style={{ flex: 1, padding: "12px 0", fontSize: 14 }}
                onClick={() => setShowCreate(false)}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {/* Sessions list */}
      {upcoming.length > 0 && (
        <div style={{ marginBottom: 32 }}>
          <h2 style={{ fontSize: 20, marginBottom: 16, color: "#A0A0A0" }}>À venir</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {upcoming.map((s) => (
              <div key={s.id} className="card card-hover" style={{ padding: "16px 20px", display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{
                  width: 48, height: 48, borderRadius: 10, flexShrink: 0,
                  background: `${typeColors[s.type] || "#7501D9"}22`,
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center"
                }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: typeColors[s.type] }}>
                    {new Date(s.date).getDate()}
                  </div>
                  <div style={{ fontSize: 9, color: "#A0A0A0", textTransform: "uppercase" }}>
                    {new Date(s.date).toLocaleString("fr", { month: "short" })}
                  </div>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ color: "white", fontWeight: 500, fontSize: 14 }}>{s.title}</div>
                  <div style={{ color: "#A0A0A0", fontSize: 12, marginTop: 2 }}>
                    {new Date(s.date).toLocaleTimeString("fr", { hour: "2-digit", minute: "2-digit" })}
                    {s.duration ? ` · ${s.duration}min` : ""}
                  </div>
                </div>
                <span className="badge" style={{ background: `${typeColors[s.type]}22`, color: typeColors[s.type] }}>{s.type}</span>
                <span className="badge" style={{ background: "rgba(255,255,255,0.05)", color: statusColors[s.status] }}>{s.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {past.length > 0 && (
        <div>
          <h2 style={{ fontSize: 20, marginBottom: 16, color: "#A0A0A0" }}>Historique</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {past.slice(0, 10).map((s) => (
              <div key={s.id} style={{
                padding: "12px 16px", display: "flex", alignItems: "center", gap: 12,
                borderRadius: 10, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)"
              }}>
                <div style={{ color: "#555", fontSize: 12, width: 80, flexShrink: 0 }}>
                  {new Date(s.date).toLocaleDateString("fr", { day: "2-digit", month: "short" })}
                </div>
                <div style={{ flex: 1, color: "#A0A0A0", fontSize: 13 }}>{s.title}</div>
                <span className="badge" style={{ background: `${typeColors[s.type]}15`, color: `${typeColors[s.type]}99` }}>{s.type}</span>
                <span style={{ fontSize: 11, color: statusColors[s.status] }}>{s.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {sessions.length === 0 && (
        <div style={{ textAlign: "center", padding: "60px 0", color: "#A0A0A0" }}>
          <Calendar size={44} strokeWidth={1} style={{ margin: "0 auto 16px", opacity: 0.5 }} />
          <p>Aucune séance planifiée</p>
        </div>
      )}
    </div>
  );
}
