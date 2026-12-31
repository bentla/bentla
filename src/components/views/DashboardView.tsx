"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Users, PlayCircle, MessageSquare, Clock, ChevronRight } from "lucide-react";

type View = "dashboard" | "programs" | "session" | "chat" | "profile";

interface DashboardViewProps {
  onNavigate: (view: View) => void;
  onOpenChat: (userId: string) => void;
}

interface CoachDashboard {
  stats: { clientCount: number; programCount: number; messageCount: number };
  upcomingSessions: Array<{ id: string; title: string; date: string; type: string }>;
  recentClients: Array<{ id: string; name: string; email: string; avatar: string | null }>;
}

interface ClientDashboard {
  assignments: Array<{ id: string; program: { title: string; category: string; coach: { name: string } }; currentWeek: number; status: string }>;
  unreadMessages: number;
  upcomingSessions: Array<{ id: string; title: string; date: string; type: string }>;
  progress: Array<{ id: string; weight: number | null; date: string }>;
}

type IconComponent = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

function StatCard({ value, label, Icon, color }: { value: number | string; label: string; Icon: IconComponent; color?: string }) {
  const c = color || "#7501D9";
  return (
    <div className="card card-hover" style={{ padding: 20 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{
          width: 40, height: 40, borderRadius: 10,
          background: `${c}22`,
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <Icon size={18} color={c} strokeWidth={1.8} />
        </div>
      </div>
      <div style={{
        fontFamily: "'Barlow Condensed', sans-serif",
        fontSize: 32, fontWeight: 800, color: "white", lineHeight: 1
      }}>
        {value}
      </div>
      <div style={{ color: "#A0A0A0", fontSize: 12, marginTop: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>
        {label}
      </div>
    </div>
  );
}

function SessionItem({ session }: { session: { title: string; date: string; type: string } }) {
  const date = new Date(session.date);
  const typeColors: Record<string, string> = {
    training: "#7501D9",
    sparring: "#FF4444",
    assessment: "#22D15E"
  };
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 12,
      padding: "12px 0", borderBottom: "1px solid rgba(255,255,255,0.05)"
    }}>
      <div style={{
        width: 42, height: 42, borderRadius: 8, flexShrink: 0,
        background: `${typeColors[session.type] || "#7501D9"}22`,
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: typeColors[session.type] || "#7501D9" }}>
          {date.getDate()}
        </div>
        <div style={{ fontSize: 9, color: "#A0A0A0", textTransform: "uppercase" }}>
          {date.toLocaleString("fr", { month: "short" })}
        </div>
      </div>
      <div style={{ flex: 1, overflow: "hidden" }}>
        <div style={{ color: "white", fontSize: 13, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {session.title}
        </div>
        <div style={{ color: "#A0A0A0", fontSize: 11, marginTop: 2 }}>
          {date.toLocaleTimeString("fr", { hour: "2-digit", minute: "2-digit" })}
        </div>
      </div>
      <span className="badge" style={{
        background: `${typeColors[session.type] || "#7501D9"}22`,
        color: typeColors[session.type] || "#7501D9",
        fontSize: 10
      }}>
        {session.type}
      </span>
    </div>
  );
}

export function DashboardView({ onNavigate, onOpenChat }: DashboardViewProps) {
  const { data: session } = useSession();
  const [data, setData] = useState<CoachDashboard | ClientDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d) => { setData(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const isCoach = session?.user?.role === "coach";

  if (loading) {
    return (
      <div style={{ padding: 32, color: "#A0A0A0", fontSize: 14 }}>
        Chargement du tableau de bord...
      </div>
    );
  }

  const coachData = isCoach ? (data as CoachDashboard) : null;
  const clientData = !isCoach ? (data as ClientDashboard) : null;

  return (
    <div className="page" style={{ padding: 32, maxWidth: 1100 }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 36, marginBottom: 6 }}>
          Bonjour, {session?.user?.name?.split(" ")[0]}
        </h1>
        <p style={{ color: "#A0A0A0", fontSize: 14 }}>
          {new Date().toLocaleDateString("fr", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </p>
      </div>

      {/* COACH DASHBOARD */}
      {isCoach && coachData && (
        <>
          {/* Stats */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16, marginBottom: 32 }}>
            <StatCard value={coachData.stats.clientCount} label="Athlètes actifs" Icon={Users} />
            <StatCard value={coachData.stats.programCount} label="Programmes" Icon={PlayCircle} color="#22D15E" />
            <StatCard value={coachData.stats.messageCount} label="Messages non lus" Icon={MessageSquare} color="#FF8C00" />
          </div>

          <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
            {/* Upcoming sessions */}
            <div className="card" style={{ padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h2 style={{ fontSize: 18 }}>Prochaines séances</h2>
                <button
                  onClick={() => onNavigate("session")}
                  style={{ color: "#7501D9", fontSize: 12, background: "none", border: "none", cursor: "pointer" }}
                >
                  Voir tout <ChevronRight size={12} style={{ display: "inline", verticalAlign: "middle" }} />
                </button>
              </div>
              {coachData.upcomingSessions.length === 0 ? (
                <div style={{ color: "#A0A0A0", fontSize: 13, textAlign: "center", padding: "20px 0" }}>
                  Aucune séance planifiée
                </div>
              ) : (
                coachData.upcomingSessions.map((s) => <SessionItem key={s.id} session={s} />)
              )}
            </div>

            {/* Recent clients */}
            <div className="card" style={{ padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h2 style={{ fontSize: 18 }}>Mes athlètes</h2>
                <button
                  onClick={() => onNavigate("programs")}
                  style={{ color: "#7501D9", fontSize: 12, background: "none", border: "none", cursor: "pointer" }}
                >
                  Gérer <ChevronRight size={12} style={{ display: "inline", verticalAlign: "middle" }} />
                </button>
              </div>
              {!coachData.recentClients?.length ? (
                <div style={{ color: "#A0A0A0", fontSize: 13, textAlign: "center", padding: "20px 0" }}>
                  Aucun athlète pour l&apos;instant
                </div>
              ) : (
                coachData.recentClients.map((client) => (
                  <div key={client.id} style={{
                    display: "flex", alignItems: "center", gap: 12,
                    padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.05)",
                    cursor: "pointer"
                  }}
                    onClick={() => onOpenChat(client.id)}
                  >
                    <div style={{
                      width: 36, height: 36, borderRadius: "50%",
                      background: "rgba(117, 1, 217, 0.2)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      color: "#7501D9", fontWeight: 700, fontSize: 14, flexShrink: 0
                    }}>
                      {client.name[0].toUpperCase()}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: "white", fontSize: 13, fontWeight: 500 }}>{client.name}</div>
                      <div style={{ color: "#A0A0A0", fontSize: 11 }}>{client.email}</div>
                    </div>
                    <button style={{
                      padding: "4px 10px", borderRadius: 6,
                      background: "rgba(117, 1, 217, 0.15)",
                      border: "1px solid rgba(117, 1, 217, 0.3)",
                      color: "#7501D9", fontSize: 11, cursor: "pointer"
                    }}>
                      Message
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* CLIENT DASHBOARD */}
      {!isCoach && clientData && (
        <>
          {/* Stats */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16, marginBottom: 32 }}>
            <StatCard value={clientData.assignments?.length || 0} label="Programmes actifs" Icon={PlayCircle} />
            <StatCard value={clientData.upcomingSessions?.length || 0} label="Séances à venir" Icon={Clock} color="#22D15E" />
            <StatCard value={clientData.unreadMessages || 0} label="Messages non lus" Icon={MessageSquare} color="#FF8C00" />
          </div>

          <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
            {/* Active programs */}
            <div className="card" style={{ padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h2 style={{ fontSize: 18 }}>Mes Programmes</h2>
                <button
                  onClick={() => onNavigate("programs")}
                  style={{ color: "#7501D9", fontSize: 12, background: "none", border: "none", cursor: "pointer" }}
                >
                  Voir tout <ChevronRight size={12} style={{ display: "inline", verticalAlign: "middle" }} />
                </button>
              </div>
              {!clientData.assignments?.length ? (
                <div style={{ color: "#A0A0A0", fontSize: 13, textAlign: "center", padding: "20px 0" }}>
                  Aucun programme assigné
                </div>
              ) : (
                clientData.assignments.map((a) => (
                  <div key={a.id} style={{
                    padding: "12px 0", borderBottom: "1px solid rgba(255,255,255,0.05)"
                  }}>
                    <div style={{ color: "white", fontSize: 13, fontWeight: 500, marginBottom: 6 }}>
                      {a.program.title}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ color: "#A0A0A0", fontSize: 11 }}>
                        Par {a.program.coach?.name} · Semaine {a.currentWeek}
                      </div>
                      <span className="badge" style={{
                        background: "rgba(117, 1, 217, 0.15)",
                        color: "#7501D9"
                      }}>
                        {a.program.category}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Upcoming sessions */}
            <div className="card" style={{ padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h2 style={{ fontSize: 18 }}>Prochaines séances</h2>
                <button
                  onClick={() => onNavigate("session")}
                  style={{ color: "#7501D9", fontSize: 12, background: "none", border: "none", cursor: "pointer" }}
                >
                  Voir tout <ChevronRight size={12} style={{ display: "inline", verticalAlign: "middle" }} />
                </button>
              </div>
              {!clientData.upcomingSessions?.length ? (
                <div style={{ color: "#A0A0A0", fontSize: 13, textAlign: "center", padding: "20px 0" }}>
                  Aucune séance planifiée
                </div>
              ) : (
                clientData.upcomingSessions.map((s) => <SessionItem key={s.id} session={s} />)
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
