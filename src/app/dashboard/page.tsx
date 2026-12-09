"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Sidebar } from "@/components/Sidebar";
import { DashboardView } from "@/components/views/DashboardView";
import { ProgramsView } from "@/components/views/ProgramsView";
import { SessionView } from "@/components/views/SessionView";
import { ChatView } from "@/components/views/ChatView";
import { ProfileView } from "@/components/views/ProfileView";
import { ForumView } from "@/components/views/ForumView";

type View = "dashboard" | "programs" | "session" | "chat" | "profile" | "forum";

export default function DashboardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatTargetId, setChatTargetId] = useState<string | undefined>();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/login");
    }
  }, [status, router]);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    if (!session) return;
    const fetchUnread = async () => {
      try {
        const res = await fetch("/api/messages");
        if (res.ok) {
          const convs = await res.json();
          const total = convs.reduce((acc: number, c: { unread: number }) => acc + (c.unread || 0), 0);
          setUnreadCount(total);
        }
      } catch {
        // ignore
      }
    };
    fetchUnread();
    const interval = setInterval(fetchUnread, 15000);
    return () => clearInterval(interval);
  }, [session]);

  if (status === "loading") {
    return (
      <div style={{
        minHeight: "100vh", background: "#0A0A0A",
        display: "flex", alignItems: "center", justifyContent: "center"
      }}>
        <div style={{ textAlign: "center" }}>
          <div style={{
            width: 48, height: 48, borderRadius: 12,
            background: "#7501D9",
            display: "flex", alignItems: "center", justifyContent: "center",
            margin: "0 auto 16px",
            boxShadow: "0 0 30px rgba(117, 1, 217, 0.5)"
          }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14.5 2a4.5 4.5 0 0 1 4.5 4.5v1a4.5 4.5 0 0 1-4.5 4.5h-1L9 16.5V12H7.5A4.5 4.5 0 0 1 3 7.5v-1A4.5 4.5 0 0 1 7.5 2h7Z"/>
              <path d="M9 12v4.5a2 2 0 0 0 2 2h2l2 3v-3h1a2 2 0 0 0 2-2v-1"/>
            </svg>
          </div>
          <div style={{ color: "#A0A0A0", fontSize: 13 }}>Chargement...</div>
        </div>
      </div>
    );
  }

  if (!session) return null;

  const marginLeft = isMobile ? 0 : (sidebarCollapsed ? 72 : 220);

  function openChatWith(userId: string) {
    setChatTargetId(userId);
    setActiveView("chat");
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#0A0A0A" }}>
      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
        unreadCount={unreadCount}
        collapsed={sidebarCollapsed}
        onCollapsedChange={setSidebarCollapsed}
      />

      {/* Main content */}
      <main style={{
        marginLeft,
        flex: 1,
        minHeight: "100vh",
        paddingBottom: isMobile ? 80 : 0,
        transition: "margin-left 0.2s ease",
        overflowX: "hidden",
      }}>
        {activeView === "dashboard" && (
          <DashboardView onNavigate={setActiveView} onOpenChat={openChatWith} />
        )}
        {activeView === "programs" && <ProgramsView />}
        {activeView === "session" && <SessionView />}
        {activeView === "chat" && <ChatView targetUserId={chatTargetId} />}
        {activeView === "forum" && <ForumView />}
        {activeView === "profile" && <ProfileView />}
      </main>
    </div>
  );
}
