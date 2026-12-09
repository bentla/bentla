"use client";

import { useSession, signOut } from "next-auth/react";
import { LayoutDashboard, PlayCircle, CalendarDays, MessageSquare, Users, User, LogOut, ChevronLeft, MessageCircleMore } from "lucide-react";

type View = "dashboard" | "programs" | "session" | "chat" | "profile" | "forum";

interface SidebarProps {
  activeView: View;
  onNavigate: (view: View) => void;
  unreadCount?: number;
  collapsed: boolean;
  onCollapsedChange: (v: boolean) => void;
}

const navItems = [
  { id: "dashboard" as View, Icon: LayoutDashboard, label: "Dashboard" },
  { id: "programs" as View, Icon: PlayCircle, label: "Programmes" },
  { id: "session" as View, Icon: CalendarDays, label: "Séance" },
  { id: "chat" as View, Icon: MessageSquare, label: "Chat" },
  { id: "forum" as View, Icon: Users, label: "Forum" },
  { id: "profile" as View, Icon: User, label: "Profil" },
];

export function Sidebar({ activeView, onNavigate, unreadCount = 0, collapsed, onCollapsedChange }: SidebarProps) {
  const { data: session } = useSession();

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="sidebar-desktop" style={{
        width: collapsed ? 72 : 220,
        minHeight: "100vh",
        background: "#111111",
        borderRight: "1px solid rgba(255,255,255,0.06)",
        flexDirection: "column",
        position: "fixed",
        left: 0, top: 0, bottom: 0,
        zIndex: 100,
        transition: "width 0.2s ease",
        flexShrink: 0,
        overflowY: "auto",
        overflowX: "hidden",
      }}>
        {/* Logo */}
        <div style={{
          padding: collapsed ? "20px 0" : "20px 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "space-between",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          minHeight: 64,
        }}>
          {!collapsed && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{
                width: 34, height: 34, borderRadius: 8,
                background: "#7501D9",
                display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0,
                boxShadow: "0 0 14px rgba(117, 1, 217, 0.4)"
              }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14.5 2a4.5 4.5 0 0 1 4.5 4.5v1a4.5 4.5 0 0 1-4.5 4.5h-1L9 16.5V12H7.5A4.5 4.5 0 0 1 3 7.5v-1A4.5 4.5 0 0 1 7.5 2h7Z"/>
                  <path d="M9 12v4.5a2 2 0 0 0 2 2h2l2 3v-3h1a2 2 0 0 0 2-2v-1"/>
                </svg>
              </div>
              <span style={{
                fontFamily: "'Barlow Condensed', sans-serif",
                fontWeight: 800, fontSize: 17,
                letterSpacing: "0.06em", textTransform: "uppercase",
                color: "white", whiteSpace: "nowrap"
              }}>TLA</span>
            </div>
          )}
          {collapsed && (
            <div style={{
              width: 34, height: 34, borderRadius: 8,
              background: "#7501D9",
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 0 14px rgba(117, 1, 217, 0.4)",
              cursor: "pointer"
            }} onClick={() => onCollapsedChange(false)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.5 2a4.5 4.5 0 0 1 4.5 4.5v1a4.5 4.5 0 0 1-4.5 4.5h-1L9 16.5V12H7.5A4.5 4.5 0 0 1 3 7.5v-1A4.5 4.5 0 0 1 7.5 2h7Z"/>
                <path d="M9 12v4.5a2 2 0 0 0 2 2h2l2 3v-3h1a2 2 0 0 0 2-2v-1"/>
              </svg>
            </div>
          )}
          {!collapsed && (
            <button
              onClick={() => onCollapsedChange(true)}
              style={{
                background: "none", border: "none", cursor: "pointer",
                color: "#555", padding: "4px 6px",
                borderRadius: 4, transition: "color 0.2s",
                display: "flex", alignItems: "center"
              }}
              title="Réduire"
            >
              <ChevronLeft size={16} />
            </button>
          )}
        </div>

        {/* User info */}
        {!collapsed && (
          <div style={{
            padding: "14px 16px",
            borderBottom: "1px solid rgba(255,255,255,0.06)",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{
                width: 34, height: 34, borderRadius: "50%",
                background: "rgba(117, 1, 217, 0.25)",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: "#7501D9", fontWeight: 700, fontSize: 13,
                flexShrink: 0, border: "1px solid rgba(117,1,217,0.3)"
              }}>
                {session?.user?.name?.[0]?.toUpperCase() || "?"}
              </div>
              <div style={{ overflow: "hidden" }}>
                <div style={{ color: "white", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {session?.user?.name || "Utilisateur"}
                </div>
                <div style={{ color: "#7501D9", fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {session?.user?.role === "coach" ? "Coach" : "Athlète"}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav style={{ flex: 1, padding: "8px 0" }}>
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            const hasNotif = item.id === "chat" && unreadCount > 0;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                style={{
                  width: "100%", display: "flex", alignItems: "center",
                  gap: 12,
                  padding: collapsed ? "13px 0" : "12px 18px",
                  justifyContent: collapsed ? "center" : "flex-start",
                  background: isActive ? "rgba(117, 1, 217, 0.12)" : "transparent",
                  borderLeft: isActive ? "3px solid #7501D9" : "3px solid transparent",
                  border: "none",
                  color: isActive ? "white" : "#A0A0A0",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                  position: "relative",
                }}
                onMouseEnter={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.background = "rgba(255,255,255,0.03)";
                    e.currentTarget.style.color = "white";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.background = "transparent";
                    e.currentTarget.style.color = "#A0A0A0";
                  }
                }}
              >
                <item.Icon
                  size={18}
                  color={isActive ? "#7501D9" : "inherit"}
                  strokeWidth={isActive ? 2.2 : 1.8}
                  style={{ flexShrink: 0 }}
                />
                {!collapsed && (
                  <span style={{ fontSize: 13, fontWeight: isActive ? 600 : 400, whiteSpace: "nowrap" }}>
                    {item.label}
                  </span>
                )}
                {hasNotif && !collapsed && (
                  <span style={{
                    marginLeft: "auto",
                    background: "#7501D9",
                    color: "white",
                    borderRadius: "50%",
                    width: 18, height: 18,
                    fontSize: 10, fontWeight: 700,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    flexShrink: 0
                  }}>
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
                {hasNotif && collapsed && (
                  <span style={{
                    position: "absolute", top: 8, right: 10,
                    background: "#7501D9", color: "white",
                    borderRadius: "50%", width: 8, height: 8,
                  }} />
                )}
              </button>
            );
          })}
        </nav>

        {/* Sign out */}
        <div style={{
          padding: collapsed ? "14px 0" : "14px 18px",
          borderTop: "1px solid rgba(255,255,255,0.06)",
          display: "flex", justifyContent: collapsed ? "center" : "flex-start"
        }}>
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            style={{
              background: "none", border: "none", cursor: "pointer",
              color: "#555", fontSize: 12, display: "flex",
              alignItems: "center", gap: 8, padding: "4px 2px",
              transition: "color 0.2s"
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "#FF4444")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "#555")}
            title="Déconnexion"
          >
            <LogOut size={16} />
            {!collapsed && <span>Déconnexion</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Bar */}
      <nav className="bottom-bar" style={{
        position: "fixed", bottom: 0, left: 0, right: 0,
        background: "#111111",
        borderTop: "1px solid rgba(255,255,255,0.06)",
        zIndex: 100, padding: "6px 0 8px",
        justifyContent: "space-around",
        alignItems: "center",
      }}>
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          const hasNotif = item.id === "chat" && unreadCount > 0;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              style={{
                background: "none", border: "none", cursor: "pointer",
                display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
                padding: "4px 12px", position: "relative",
                color: isActive ? "#7501D9" : "#555",
                transition: "color 0.15s",
              }}
            >
              <item.Icon size={20} strokeWidth={isActive ? 2.2 : 1.8} />
              <span style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: "0.04em", lineHeight: 1 }}>
                {item.label}
              </span>
              {hasNotif && (
                <span style={{
                  position: "absolute", top: 2, right: 8,
                  background: "#7501D9", color: "white",
                  borderRadius: "50%", width: 14, height: 14,
                  fontSize: 9, display: "flex", alignItems: "center", justifyContent: "center"
                }}>
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
}
