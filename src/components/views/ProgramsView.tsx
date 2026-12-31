"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Swords, Zap, Dumbbell, Shield, Play, FileText, ChevronLeft, Video, Clock, Users, X, Pause, RotateCcw } from "lucide-react";

interface Video {
  id: string;
  title: string;
  url: string;
  description?: string;
  week: number;
  day: number;
  order: number;
  duration?: number;
}

interface Program {
  id: string;
  title: string;
  description?: string;
  level: string;
  category: string;
  duration: number;
  coverImage?: string;
  videos: Video[];
  _count?: { videos: number; assignments: number };
  assignments?: Array<{ client: { id: string; name: string } }>;
  // For client view
  program?: Program;
  currentWeek?: number;
  status?: string;
}

const levelColors: Record<string, string> = {
  beginner: "#22D15E",
  intermediate: "#FF8C00",
  advanced: "#FF4444",
};

const CategoryIcon = ({ category, size = 24 }: { category: string; size?: number }) => {
  const props = { size, strokeWidth: 1.6, color: "#7501D9" };
  if (category === "technique") return <Swords {...props} />;
  if (category === "conditioning") return <Zap {...props} />;
  if (category === "strength") return <Dumbbell {...props} />;
  if (category === "sparring") return <Shield {...props} />;
  return <Play {...props} />;
};

function VideoCard({ video, onPlay }: { video: Video; onPlay: (video: Video) => void }) {
  const getYouTubeId = (url: string) => {
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
  };

  const ytId = getYouTubeId(video.url);
  const thumbnail = ytId ? `https://img.youtube.com/vi/${ytId}/mqdefault.jpg` : null;

  return (
    <div
      className="card card-hover"
      style={{ cursor: "pointer", overflow: "hidden" }}
      onClick={() => onPlay(video)}
    >
      <div style={{
        height: 100, background: "#111",
        backgroundImage: thumbnail ? `url(${thumbnail})` : undefined,
        backgroundSize: "cover", backgroundPosition: "center",
        display: "flex", alignItems: "center", justifyContent: "center",
        position: "relative"
      }}>
        {!thumbnail && <Play size={28} color="rgba(255,255,255,0.3)" />}
        <div style={{
          position: "absolute", inset: 0, background: "rgba(0,0,0,0.3)",
          display: "flex", alignItems: "center", justifyContent: "center",
          opacity: 0, transition: "opacity 0.2s"
        }} className="play-overlay">
          <div style={{
            width: 40, height: 40, borderRadius: "50%",
            background: "#7501D9",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 16
          }}><Play size={16} color="white" /></div>
        </div>
      </div>
      <div style={{ padding: "10px 12px" }}>
        <div style={{ color: "white", fontSize: 12, fontWeight: 500, marginBottom: 4, lineHeight: 1.3 }}>
          {video.title}
        </div>
        <div style={{ color: "#A0A0A0", fontSize: 11, marginBottom: video.description ? 6 : 0 }}>
          S{video.week} · J{video.day}
          {video.duration ? ` · ${Math.floor(video.duration / 60)}min` : ""}
        </div>
        {video.description && (
          <div style={{
            color: "#777", fontSize: 10, lineHeight: 1.4,
            display: "-webkit-box", WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical", overflow: "hidden"
          }}>
            {video.description}
          </div>
        )}
      </div>
    </div>
  );
}

function WorkoutTimer({ defaultSeconds = 180 }: { defaultSeconds?: number }) {
  const [seconds, setSeconds] = useState(defaultSeconds);
  const [running, setRunning] = useState(false);
  const [inputSec, setInputSec] = useState(defaultSeconds);

  useEffect(() => {
    if (!running) return;
    if (seconds <= 0) { setRunning(false); return; }
    const id = setInterval(() => setSeconds((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, [running, seconds]);

  const reset = () => { setRunning(false); setSeconds(inputSec); };
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const pct = inputSec > 0 ? (seconds / inputSec) * 100 : 0;
  const urgent = seconds <= 10 && seconds > 0;
  const done = seconds === 0;

  return (
    <div style={{
      marginTop: 20, padding: "20px 24px",
      background: "rgba(255,255,255,0.04)",
      borderRadius: 12, border: `1px solid ${done ? "rgba(255,68,68,0.3)" : urgent ? "rgba(255,140,0,0.3)" : "rgba(117,1,217,0.2)"}`
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#7501D9", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 14 }}>
        <Clock size={13} strokeWidth={2} /> Timer de séance
      </div>

      {/* Progress bar */}
      <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 4, height: 4, marginBottom: 16, overflow: "hidden" }}>
        <div style={{
          height: "100%", borderRadius: 4, transition: "width 1s linear, background 0.3s",
          width: `${pct}%`,
          background: done ? "#FF4444" : urgent ? "#FF8C00" : "#7501D9"
        }} />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
        {/* Time display */}
        <div style={{
          fontFamily: "monospace", fontSize: 42, fontWeight: 700,
          color: done ? "#FF4444" : urgent ? "#FF8C00" : "white",
          letterSpacing: "0.04em", minWidth: 110,
          transition: "color 0.3s"
        }}>
          {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
        </div>

        {/* Controls */}
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            onClick={() => { if (done) { setSeconds(inputSec); } setRunning((r) => !r); }}
            style={{
              background: running ? "rgba(255,68,68,0.15)" : "rgba(117,1,217,0.2)",
              border: `1px solid ${running ? "rgba(255,68,68,0.4)" : "rgba(117,1,217,0.4)"}`,
              color: running ? "#FF4444" : "#7501D9",
              padding: "8px 20px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600,
              display: "flex", alignItems: "center", gap: 6
            }}
          >
            {running ? <Pause size={13} /> : done ? <RotateCcw size={13} /> : <Play size={13} />}
            {running ? "Pause" : done ? "Recommencer" : "Démarrer"}
          </button>
          <button
            onClick={reset}
            style={{
              background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)",
              color: "#A0A0A0", padding: "8px 14px", borderRadius: 8, cursor: "pointer", fontSize: 13
            }}
          >
            Reset
          </button>
        </div>

        {/* Duration picker */}
        <div style={{ display: "flex", gap: 6, alignItems: "center", marginLeft: "auto" }}>
          {[60, 120, 180, 300].map((s) => (
            <button key={s} onClick={() => { setInputSec(s); setSeconds(s); setRunning(false); }}
              style={{
                background: inputSec === s ? "rgba(117,1,217,0.2)" : "rgba(255,255,255,0.05)",
                border: `1px solid ${inputSec === s ? "rgba(117,1,217,0.4)" : "rgba(255,255,255,0.08)"}`,
                color: inputSec === s ? "#7501D9" : "#666",
                padding: "4px 10px", borderRadius: 6, cursor: "pointer", fontSize: 11
              }}
            >
              {s < 60 ? `${s}s` : `${s / 60}min`}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function VideoPlayer({ video, onClose }: { video: Video; onClose: () => void }) {
  const getEmbedUrl = (url: string) => {
    const ytMatch = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([a-zA-Z0-9_-]{11})/);
    if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1`;
    return url;
  };

  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.92)",
      zIndex: 1000, display: "flex", flexDirection: "column",
      alignItems: "center", padding: "24px 16px",
      overflowY: "auto"
    }}>
      <div style={{ width: "100%", maxWidth: 900, margin: "auto 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: 20, color: "white", marginBottom: 4 }}>{video.title}</h2>
            <div style={{ color: "#7501D9", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Semaine {video.week} · Jour {video.day}
              {video.duration ? ` · ${Math.floor(video.duration / 60)}min` : ""}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.1)",
              color: "white", width: 36, height: 36, borderRadius: 8,
              cursor: "pointer", flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center"
            }}
          ><X size={16} strokeWidth={2} /></button>
        </div>
        <div style={{ position: "relative", paddingBottom: "56.25%", height: 0 }}>
          <iframe
            src={getEmbedUrl(video.url)}
            style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", borderRadius: 12, border: "none" }}
            allowFullScreen
          />
        </div>
        {video.description && (
          <div style={{
            marginTop: 20,
            padding: "20px 24px",
            background: "rgba(255,255,255,0.05)",
            borderRadius: 12,
            border: "1px solid rgba(255,255,255,0.08)"
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#7501D9", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>
              <FileText size={13} strokeWidth={2} /> Description de l&apos;exercice
            </div>
            <p style={{ color: "#D0D0D0", fontSize: 14, lineHeight: 1.7, whiteSpace: "pre-wrap", margin: 0 }}>
              {video.description}
            </p>
          </div>
        )}
        <WorkoutTimer defaultSeconds={video.duration || 180} />
      </div>
    </div>
  );
}

export function ProgramsView() {
  const { data: session } = useSession();
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProgram, setSelectedProgram] = useState<Program | null>(null);
  const [playingVideo, setPlayingVideo] = useState<Video | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [clients, setClients] = useState<Array<{ id: string; name: string }>>([]);
  const [showAssign, setShowAssign] = useState<string | null>(null);
  const [assignClientId, setAssignClientId] = useState("");

  const isCoach = session?.user?.role === "coach";

  const [newProgram, setNewProgram] = useState({
    title: "", description: "", level: "beginner",
    category: "technique", duration: 4,
    videos: [{ title: "", url: "", week: 1, day: 1, description: "" }]
  });

  useEffect(() => {
    fetch("/api/programs")
      .then((r) => r.json())
      .then((d) => { setPrograms(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));

    if (isCoach) {
      fetch("/api/clients").then((r) => r.json()).then((d) => setClients(Array.isArray(d) ? d : [])).catch(() => {});
    }
  }, [isCoach]);

  async function createProgram() {
    const res = await fetch("/api/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newProgram),
    });
    if (res.ok) {
      const p = await res.json();
      setPrograms([p, ...programs]);
      setShowCreate(false);
      setNewProgram({ title: "", description: "", level: "beginner", category: "technique", duration: 4, videos: [{ title: "", url: "", week: 1, day: 1, description: "" }] });
    }
  }

  async function assignProgram(programId: string) {
    await fetch("/api/programs/assign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ programId, clientId: assignClientId }),
    });
    setShowAssign(null);
    setAssignClientId("");
  }

  const addVideoField = () => {
    setNewProgram({ ...newProgram, videos: [...newProgram.videos, { title: "", url: "", week: 1, day: 1, description: "" }] });
  };

  const getProgramData = (p: Program) => isCoach ? p : (p as unknown as { program: Program }).program || p;

  if (loading) return <div style={{ padding: 32, color: "#A0A0A0" }}>Chargement des programmes...</div>;

  // Detail view
  if (selectedProgram) {
    const prog = getProgramData(selectedProgram);
    const weeks = [...new Set(prog.videos?.map((v) => v.week) || [])].sort((a, b) => a - b);

    return (
      <div className="page" style={{ padding: 32, maxWidth: 1000 }}>
        {playingVideo && (
          <VideoPlayer video={playingVideo} onClose={() => setPlayingVideo(null)} />
        )}
        <button
          onClick={() => setSelectedProgram(null)}
          style={{ color: "#A0A0A0", background: "none", border: "none", cursor: "pointer", marginBottom: 24, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}
        >
          <ChevronLeft size={16} /> Retour aux programmes
        </button>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
              <div style={{ width: 44, height: 44, borderRadius: 10, background: "rgba(117,1,217,0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <CategoryIcon category={prog.category} size={22} />
              </div>
              <h1 style={{ fontSize: 32 }}>{prog.title}</h1>
            </div>
            {prog.description && (
              <p style={{ color: "#A0A0A0", fontSize: 14, maxWidth: 600 }}>{prog.description}</p>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <span className="badge" style={{ background: `${levelColors[prog.level]}22`, color: levelColors[prog.level] }}>
                {prog.level}
              </span>
              <span className="badge" style={{ background: "rgba(117,1,217,0.15)", color: "#7501D9" }}>
                {prog.category}
              </span>
              <span className="badge" style={{ background: "rgba(255,255,255,0.08)", color: "#A0A0A0" }}>
                {prog.duration} semaines
              </span>
              <span className="badge" style={{ background: "rgba(255,255,255,0.08)", color: "#A0A0A0" }}>
                {prog.videos?.length || 0} vidéos
              </span>
            </div>
          </div>
        </div>

        {weeks.map((week) => (
          <div key={week} style={{ marginBottom: 32 }}>
            <h2 style={{ fontSize: 20, marginBottom: 16, color: "#7501D9" }}>
              Semaine {week}
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 12 }}>
              {prog.videos
                ?.filter((v) => v.week === week)
                .sort((a, b) => a.order - b.order)
                .map((v) => (
                  <VideoCard key={v.id} video={v} onPlay={(video) => setPlayingVideo(video)} />
                ))}
            </div>
          </div>
        ))}

        {prog.videos?.length === 0 && (
          <div style={{ textAlign: "center", padding: 40, color: "#A0A0A0" }}>
            Aucune vidéo dans ce programme
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page" style={{ padding: 32, maxWidth: 1100 }}>
      {playingVideo && (
        <VideoPlayer video={playingVideo} onClose={() => setPlayingVideo(null)} />
      )}

      {/* Assign modal */}
      {showAssign && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 200,
          display: "flex", alignItems: "center", justifyContent: "center", padding: 24
        }}>
          <div className="card" style={{ width: 400, padding: 28 }}>
            <h2 style={{ fontSize: 22, marginBottom: 20 }}>Assigner à un athlète</h2>
            <select
              value={assignClientId}
              onChange={(e) => setAssignClientId(e.target.value)}
              style={{ width: "100%", padding: "12px 14px", marginBottom: 16, fontSize: 14 }}
            >
              <option value="">Sélectionner un athlète...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn-primary" style={{ flex: 1, padding: "10px 0" }}
                onClick={() => assignProgram(showAssign)} disabled={!assignClientId}>
                Assigner
              </button>
              <button className="btn-ghost" style={{ flex: 1, padding: "10px 0" }}
                onClick={() => setShowAssign(null)}>
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create modal */}
      {showCreate && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200,
          overflowY: "auto", padding: "24px 16px", display: "flex", justifyContent: "center"
        }}>
          <div className="card" style={{ width: "100%", maxWidth: 680, padding: 32, alignSelf: "flex-start" }}>
            <h2 style={{ fontSize: 26, marginBottom: 24 }}>Nouveau programme</h2>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Titre *</label>
                <input value={newProgram.title} onChange={(e) => setNewProgram({ ...newProgram, title: e.target.value })}
                  placeholder="Ex: Boxe technique débutant" style={{ width: "100%", padding: "12px 14px", fontSize: 14 }} />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Description</label>
                <textarea value={newProgram.description} onChange={(e) => setNewProgram({ ...newProgram, description: e.target.value })}
                  placeholder="Décrivez le programme..." rows={3}
                  style={{ width: "100%", padding: "12px 14px", fontSize: 14, resize: "vertical" }} />
              </div>
              <div>
                <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Niveau</label>
                <select value={newProgram.level} onChange={(e) => setNewProgram({ ...newProgram, level: e.target.value })}
                  style={{ width: "100%", padding: "12px 14px", fontSize: 14 }}>
                  <option value="beginner">Débutant</option>
                  <option value="intermediate">Intermédiaire</option>
                  <option value="advanced">Avancé</option>
                </select>
              </div>
              <div>
                <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Catégorie</label>
                <select value={newProgram.category} onChange={(e) => setNewProgram({ ...newProgram, category: e.target.value })}
                  style={{ width: "100%", padding: "12px 14px", fontSize: 14 }}>
                  <option value="technique">Technique</option>
                  <option value="conditioning">Cardio / Conditioning</option>
                  <option value="strength">Force</option>
                  <option value="sparring">Sparring</option>
                </select>
              </div>
              <div>
                <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Durée (semaines)</label>
                <input type="number" min={1} max={52} value={newProgram.duration}
                  onChange={(e) => setNewProgram({ ...newProgram, duration: parseInt(e.target.value) || 4 })}
                  style={{ width: "100%", padding: "12px 14px", fontSize: 14 }} />
              </div>
            </div>

            {/* Videos */}
            <div style={{ marginTop: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <label style={{ color: "#A0A0A0", fontSize: 12, textTransform: "uppercase" }}>Vidéos</label>
                <button onClick={addVideoField} style={{
                  background: "rgba(117,1,217,0.15)", border: "1px solid rgba(117,1,217,0.3)",
                  color: "#7501D9", padding: "4px 12px", borderRadius: 6, fontSize: 12, cursor: "pointer"
                }}>+ Ajouter</button>
              </div>
              {newProgram.videos.map((v, i) => (
                <div key={i} className="card" style={{ padding: 16, marginBottom: 12 }}>
                  <div className="video-fields" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 60px 60px", gap: 10, marginBottom: 10 }}>
                    <input value={v.title} onChange={(e) => {
                      const vids = [...newProgram.videos];
                      vids[i] = { ...vids[i], title: e.target.value };
                      setNewProgram({ ...newProgram, videos: vids });
                    }} placeholder="Titre de la vidéo" style={{ padding: "8px 10px", fontSize: 13 }} />
                    <input value={v.url} onChange={(e) => {
                      const vids = [...newProgram.videos];
                      vids[i] = { ...vids[i], url: e.target.value };
                      setNewProgram({ ...newProgram, videos: vids });
                    }} placeholder="URL YouTube (répertorié ou non)" style={{ padding: "8px 10px", fontSize: 13 }} />
                    <input type="number" min={1} value={v.week} onChange={(e) => {
                      const vids = [...newProgram.videos];
                      vids[i] = { ...vids[i], week: parseInt(e.target.value) || 1 };
                      setNewProgram({ ...newProgram, videos: vids });
                    }} style={{ padding: "8px 10px", fontSize: 13 }} title="Semaine" />
                    <input type="number" min={1} value={v.day} onChange={(e) => {
                      const vids = [...newProgram.videos];
                      vids[i] = { ...vids[i], day: parseInt(e.target.value) || 1 };
                      setNewProgram({ ...newProgram, videos: vids });
                    }} style={{ padding: "8px 10px", fontSize: 13 }} title="Jour" />
                  </div>
                  <textarea
                    value={v.description || ""}
                    onChange={(e) => {
                      const vids = [...newProgram.videos];
                      vids[i] = { ...vids[i], description: e.target.value };
                      setNewProgram({ ...newProgram, videos: vids });
                    }}
                    placeholder="Description de l'exercice (consignes, points techniques, répétitions...)"
                    rows={2}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 12, resize: "vertical", color: "#D0D0D0" }}
                  />
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
              <button className="btn-primary" style={{ flex: 1, padding: "12px 0", fontSize: 14 }}
                onClick={createProgram} disabled={!newProgram.title}>
                Créer le programme
              </button>
              <button className="btn-ghost" style={{ flex: 1, padding: "12px 0", fontSize: 14 }}
                onClick={() => setShowCreate(false)}>
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 36, marginBottom: 4 }}>{isCoach ? "Mes Programmes" : "Mes Programmes"}</h1>
          <p style={{ color: "#A0A0A0", fontSize: 14 }}>
            {programs.length} programme{programs.length !== 1 ? "s" : ""}
          </p>
        </div>
        {isCoach && (
          <button className="btn-primary" style={{ padding: "10px 20px", fontSize: 14 }}
            onClick={() => setShowCreate(true)}>
            + Nouveau programme
          </button>
        )}
      </div>

      {programs.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#A0A0A0" }}>
          <div style={{ marginBottom: 16, opacity: 0.3 }}><FileText size={48} color="white" strokeWidth={1} /></div>
          <p style={{ fontSize: 16, marginBottom: 8 }}>Aucun programme pour l&apos;instant</p>
          {isCoach && (
            <button className="btn-primary" style={{ padding: "10px 24px", marginTop: 16 }}
              onClick={() => setShowCreate(true)}>
              Créer votre premier programme
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(280px, 100%), 1fr))", gap: 20 }}>
          {programs.map((p) => {
            const prog = getProgramData(p);
            return (
              <div
                key={p.id}
                className="card card-hover"
                style={{ cursor: "pointer", overflow: "hidden" }}
                onClick={() => setSelectedProgram(p)}
              >
                {/* Cover */}
                <div style={{
                  height: 120, background: "linear-gradient(135deg, rgba(117,1,217,0.18), rgba(0,0,0,0.3))",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <CategoryIcon category={prog.category} size={44} />
                </div>
                <div style={{ padding: 20 }}>
                  <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                    <span className="badge" style={{ background: `${levelColors[prog.level]}22`, color: levelColors[prog.level] }}>
                      {prog.level}
                    </span>
                    <span className="badge" style={{ background: "rgba(117,1,217,0.15)", color: "#7501D9" }}>
                      {prog.category}
                    </span>
                  </div>
                  <h3 style={{ fontSize: 18, marginBottom: 8, color: "white" }}>{prog.title}</h3>
                  {prog.description && (
                    <p style={{
                      color: "#A0A0A0", fontSize: 13, marginBottom: 12,
                      display: "-webkit-box", WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical", overflow: "hidden"
                    }}>
                      {prog.description}
                    </p>
                  )}
                  <div style={{ display: "flex", gap: 16, color: "#A0A0A0", fontSize: 12 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Video size={12} strokeWidth={1.8} />{prog._count?.videos || prog.videos?.length || 0} vidéos</span>
                    <span>{prog.duration} sem</span>
                    {isCoach && prog._count && (
                      <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Users size={12} strokeWidth={1.8} />{prog._count.assignments}</span>
                    )}
                  </div>
                  {isCoach && (
                    <button
                      className="btn-ghost"
                      style={{ width: "100%", marginTop: 14, padding: "8px 0", fontSize: 13 }}
                      onClick={(e) => { e.stopPropagation(); setShowAssign(prog.id); }}
                    >
                      Assigner à un athlète
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
