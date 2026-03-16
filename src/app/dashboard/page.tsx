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

type View = "dashboard" | "programs" | "session" | "chat" | "profile";

export default function DashboardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatTargetId, setChatTargetId] = useState<string | undefined>();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/login");
    }
  }, [status, router]);

  useEffect(() => {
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
  }, []);

  if (status === "loading") {
    return (
      <div style={{
        minHeight: "100vh", background: "#0A0A0A",
        display: "flex", alignItems: "center", justifyContent: "center"
      }}>
        <div style={{ textAlign: "center" }}>
          <div style={{
            width: 48, height: 48, borderRadius: 12,
            background: "#7501D9", fontSize: 24,
            display: "flex", alignItems: "center", justifyContent: "center",
            margin: "0 auto 16px",
            boxShadow: "0 0 30px rgba(117, 1, 217, 0.5)"
          }}>🥊</div>
          <div style={{ color: "#A0A0A0", fontSize: 13 }}>Chargement...</div>
        </div>
      </div>
    );
  }

  if (!session) return null;

  const sidebarWidth = 220;

  function openChatWith(userId: string) {
    setChatTargetId(userId);
    setActiveView("chat");
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#0A0A0A" }}>
      <Sidebar activeView={activeView} onNavigate={setActiveView} unreadCount={unreadCount} />

      {/* Main content */}
      <main style={{
        marginLeft: sidebarWidth,
        flex: 1,
        minHeight: "100vh",
        paddingBottom: 80, // mobile bottom bar clearance
      }}>
        {activeView === "dashboard" && (
          <DashboardView
            onNavigate={setActiveView}
            onOpenChat={openChatWith}
          />
        )}
        {activeView === "programs" && (
          <ProgramsView />
        )}
        {activeView === "session" && (
          <SessionView />
        )}
        {activeView === "chat" && (
          <ChatView targetUserId={chatTargetId} />
        )}
        {activeView === "profile" && (
          <ProfileView />
        )}
      </main>
    </div>
  );
}
