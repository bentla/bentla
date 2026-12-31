"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { Video, X, MessageSquare, ChevronLeft, Plus } from "lucide-react";

interface Message {
  id: string;
  content: string;
  videoUrl?: string | null;
  senderId: string;
  createdAt: string;
  sender: { id: string; name: string; avatar: string | null };
}

interface Conversation {
  user: { id: string; name: string; avatar: string | null; role: string };
  lastMessage: string;
  lastDate: string;
  unread: number;
}

interface ChatViewProps {
  targetUserId?: string;
}

function Avatar({ name, size = 36, color = "#7501D9" }: { name: string; size?: number; color?: string }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%", flexShrink: 0,
      background: `${color}33`,
      display: "flex", alignItems: "center", justifyContent: "center",
      color, fontWeight: 700, fontSize: Math.floor(size * 0.38)
    }}>
      {name?.[0]?.toUpperCase() || "?"}
    </div>
  );
}

function VideoMessage({ url }: { url: string }) {
  const isYouTube = /youtu\.?be/.test(url);

  if (isYouTube) {
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([a-zA-Z0-9_-]{11})/);
    const ytId = match?.[1];
    if (!ytId) return null;
    return (
      <div style={{ marginTop: 8, borderRadius: 10, overflow: "hidden", maxWidth: 320 }}>
        <iframe
          src={`https://www.youtube.com/embed/${ytId}`}
          style={{ width: "100%", height: 180, border: "none", display: "block" }}
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <div style={{ marginTop: 8, borderRadius: 10, overflow: "hidden", maxWidth: 320 }}>
      <video
        src={url}
        controls
        style={{ width: "100%", maxHeight: 240, display: "block", background: "#000", borderRadius: 10 }}
      />
    </div>
  );
}

export function ChatView({ targetUserId }: ChatViewProps) {
  const { data: session } = useSession();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(targetUserId || null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [showAddContact, setShowAddContact] = useState(false);
  const [contactEmail, setContactEmail] = useState("");
  const [contactError, setContactError] = useState("");
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [pendingVideo, setPendingVideo] = useState<{ file: File; localUrl: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isCoach = session?.user?.role === "coach";

  async function loadConversations() {
    try {
      const res = await fetch("/api/messages");
      if (res.ok) {
        const data = await res.json();
        setConversations(Array.isArray(data) ? data : []);
      }
    } catch { /* ignore */ }
    setLoadingConvs(false);
  }

  async function loadMessages(userId: string) {
    setLoadingMsgs(true);
    try {
      const res = await fetch(`/api/messages?with=${userId}`);
      if (res.ok) {
        const data = await res.json();
        setMessages(Array.isArray(data) ? data : []);
      }
    } catch { /* ignore */ }
    setLoadingMsgs(false);
  }

  useEffect(() => { loadConversations(); }, []);

  useEffect(() => {
    if (targetUserId) setSelectedUserId(targetUserId);
  }, [targetUserId]);

  useEffect(() => {
    if (selectedUserId) {
      loadMessages(selectedUserId);
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(() => loadMessages(selectedUserId), 5000);
    }
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [selectedUserId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const localUrl = URL.createObjectURL(file);
    setPendingVideo({ file, localUrl });
    e.target.value = "";
  }

  function removePendingVideo() {
    if (pendingVideo) URL.revokeObjectURL(pendingVideo.localUrl);
    setPendingVideo(null);
  }

  async function sendMessage() {
    if ((!newMessage.trim() && !pendingVideo) || !selectedUserId || sending) return;
    setSending(true);

    let videoUrl: string | null = null;

    if (pendingVideo) {
      setUploadingVideo(true);
      const fd = new FormData();
      fd.append("file", pendingVideo.file);
      const uploadRes = await fetch("/api/upload", { method: "POST", body: fd });
      setUploadingVideo(false);
      if (uploadRes.ok) {
        const data = await uploadRes.json();
        videoUrl = data.url;
      } else {
        const err = await uploadRes.json();
        alert(err.error || "Erreur upload");
        setSending(false);
        return;
      }
    }

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiverId: selectedUserId,
          content: newMessage || (videoUrl ? "Vidéo" : ""),
          videoUrl,
        }),
      });
      if (res.ok) {
        const msg = await res.json();
        setMessages([...messages, msg]);
        setNewMessage("");
        removePendingVideo();
        loadConversations();
      }
    } catch { /* ignore */ }
    setSending(false);
  }

  async function addContact() {
    setContactError("");
    const res = await fetch("/api/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: contactEmail }),
    });
    if (res.ok) {
      setShowAddContact(false);
      setContactEmail("");
      loadConversations();
    } else {
      const data = await res.json();
      setContactError(data.error || "Erreur");
    }
  }

  const selectedConv = conversations.find((c) => c.user.id === selectedUserId);

  return (
    <div className={selectedUserId ? "chat chat-open" : "chat"} style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Add contact modal */}
      {showAddContact && isCoach && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200,
          display: "flex", alignItems: "center", justifyContent: "center", padding: 24
        }}>
          <div className="card" style={{ width: 400, padding: 28 }}>
            <h2 style={{ fontSize: 22, marginBottom: 16 }}>Ajouter un athlète</h2>
            <input
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="Email de l'athlète"
              style={{ width: "100%", padding: "12px 14px", fontSize: 14, marginBottom: 12 }}
              onKeyDown={(e) => e.key === "Enter" && addContact()}
            />
            {contactError && (
              <div style={{ color: "#FF4444", fontSize: 13, marginBottom: 12 }}>{contactError}</div>
            )}
            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn-primary" style={{ flex: 1, padding: "10px 0" }} onClick={addContact}>Ajouter</button>
              <button className="btn-ghost" style={{ flex: 1, padding: "10px 0" }} onClick={() => { setShowAddContact(false); setContactError(""); }}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Conversations list */}
        <div className="chat-list" style={{
          width: 280, flexShrink: 0,
          borderRight: "1px solid rgba(255,255,255,0.06)",
          display: "flex", flexDirection: "column",
          background: "#111111"
        }}>
          <div style={{
            padding: "20px 16px 12px",
            borderBottom: "1px solid rgba(255,255,255,0.06)",
            display: "flex", justifyContent: "space-between", alignItems: "center"
          }}>
            <h2 style={{ fontSize: 20 }}>Messages</h2>
            {isCoach && (
              <button
                onClick={() => setShowAddContact(true)}
                style={{
                  width: 30, height: 30, borderRadius: 6,
                  background: "rgba(117,1,217,0.15)", border: "1px solid rgba(117,1,217,0.3)",
                  color: "#7501D9", fontSize: 18, cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center"
                }}
                title="Ajouter un athlète"
              ><Plus size={16} /></button>
            )}
          </div>

          <div style={{ flex: 1, overflowY: "auto" }}>
            {loadingConvs ? (
              <div style={{ padding: 20, color: "#A0A0A0", fontSize: 13 }}>Chargement...</div>
            ) : conversations.length === 0 ? (
              <div style={{ padding: 24, textAlign: "center", color: "#555", fontSize: 13 }}>
                Aucune conversation
                {isCoach && (
                  <div style={{ marginTop: 12 }}>
                    <button
                      onClick={() => setShowAddContact(true)}
                      style={{ color: "#7501D9", background: "none", border: "none", cursor: "pointer", fontSize: 13 }}
                    >
                      Ajouter un athlète
                    </button>
                  </div>
                )}
              </div>
            ) : (
              conversations.map((conv) => (
                <button
                  key={conv.user.id}
                  onClick={() => setSelectedUserId(conv.user.id)}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 12,
                    padding: "14px 16px",
                    border: "none", cursor: "pointer",
                    borderBottom: "1px solid rgba(255,255,255,0.04)",
                    background: selectedUserId === conv.user.id ? "rgba(117,1,217,0.1)" : "transparent",
                    borderLeft: selectedUserId === conv.user.id ? "2px solid #7501D9" : "2px solid transparent",
                    transition: "all 0.15s"
                  }}
                >
                  <Avatar name={conv.user.name} />
                  <div style={{ flex: 1, textAlign: "left", overflow: "hidden" }}>
                    <div style={{ color: "white", fontSize: 13, fontWeight: conv.unread ? 600 : 400, marginBottom: 3 }}>
                      {conv.user.name}
                    </div>
                    <div style={{
                      color: "#555", fontSize: 11,
                      whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"
                    }}>
                      {conv.lastMessage}
                    </div>
                  </div>
                  {conv.unread > 0 && (
                    <div style={{
                      background: "#7501D9", color: "white", borderRadius: "50%",
                      width: 18, height: 18, fontSize: 10, fontWeight: 700,
                      display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0
                    }}>
                      {conv.unread > 9 ? "9+" : conv.unread}
                    </div>
                  )}
                </button>
              ))
            )}
          </div>
        </div>

        {/* Chat area */}
        <div className="chat-thread" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {!selectedUserId ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 12, color: "#555" }}>
              <MessageSquare size={44} strokeWidth={1} />
              <p style={{ fontSize: 14 }}>Sélectionnez une conversation</p>
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div style={{
                padding: "16px 24px",
                borderBottom: "1px solid rgba(255,255,255,0.06)",
                display: "flex", alignItems: "center", gap: 14,
                background: "#111111"
              }}>
                <button className="chat-back" onClick={() => setSelectedUserId(null)} aria-label="Retour aux conversations"><ChevronLeft size={22} /></button>
                {selectedConv ? (
                  <>
                    <Avatar name={selectedConv.user.name} />
                    <div>
                      <div style={{ color: "white", fontWeight: 600, fontSize: 14 }}>{selectedConv.user.name}</div>
                      <div style={{ color: "#7501D9", fontSize: 11, textTransform: "uppercase" }}>
                        {selectedConv.user.role === "coach" ? "Coach" : "Athlète"}
                      </div>
                    </div>
                  </>
                ) : (
                  <div style={{ color: "#A0A0A0", fontSize: 13 }}>Conversation</div>
                )}
              </div>

              {/* Messages */}
              <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px", display: "flex", flexDirection: "column", gap: 12 }}>
                {loadingMsgs ? (
                  <div style={{ textAlign: "center", color: "#555", fontSize: 13 }}>Chargement...</div>
                ) : messages.length === 0 ? (
                  <div style={{ textAlign: "center", color: "#555", fontSize: 13, marginTop: 40 }}>
                    Démarrez la conversation
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMe = msg.senderId === session?.user?.id;
                    return (
                      <div key={msg.id} style={{
                        display: "flex",
                        justifyContent: isMe ? "flex-end" : "flex-start",
                        gap: 10, alignItems: "flex-end"
                      }}>
                        {!isMe && <Avatar name={msg.sender.name} size={28} />}
                        <div style={{ maxWidth: "65%" }}>
                          <div style={{
                            background: isMe ? "#7501D9" : "rgba(255,255,255,0.07)",
                            color: "white", padding: "10px 14px",
                            borderRadius: isMe ? "14px 14px 2px 14px" : "14px 14px 14px 2px",
                            fontSize: 14, lineHeight: 1.5,
                            boxShadow: isMe ? "0 2px 12px rgba(117,1,217,0.3)" : "none"
                          }}>
                            {!(msg.videoUrl && msg.content.endsWith("Vidéo") && msg.content.length < 9) && msg.content}
                            {msg.videoUrl && <VideoMessage url={msg.videoUrl} />}
                          </div>
                          <div style={{ color: "#444", fontSize: 10, marginTop: 3, textAlign: isMe ? "right" : "left" }}>
                            {new Date(msg.createdAt).toLocaleTimeString("fr", { hour: "2-digit", minute: "2-digit" })}
                          </div>
                        </div>
                        {isMe && <Avatar name={session?.user?.name || "?"} size={28} />}
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Pending video preview */}
              {pendingVideo && (
                <div style={{
                  margin: "0 24px 0",
                  padding: "10px 14px",
                  background: "rgba(117,1,217,0.1)",
                  border: "1px solid rgba(117,1,217,0.3)",
                  borderRadius: 10,
                  display: "flex", alignItems: "center", gap: 12
                }}>
                  <video
                    src={pendingVideo.localUrl}
                    style={{ width: 80, height: 56, objectFit: "cover", borderRadius: 6, background: "#000" }}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ color: "white", fontSize: 12, marginBottom: 2 }}>{pendingVideo.file.name}</div>
                    <div style={{ color: "#A0A0A0", fontSize: 11 }}>
                      {(pendingVideo.file.size / (1024 * 1024)).toFixed(1)} MB
                    </div>
                  </div>
                  <button
                    onClick={removePendingVideo}
                    style={{ background: "none", border: "none", color: "#555", cursor: "pointer", padding: 4, display: "flex" }}
                  ><X size={16} /></button>
                </div>
              )}

              {/* Input */}
              <div style={{
                padding: "12px 12px 16px",
                borderTop: "1px solid rgba(255,255,255,0.06)",
                background: "#111111",
                display: "flex", gap: 10, alignItems: "flex-end"
              }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  style={{ display: "none" }}
                  onChange={handleFileSelect}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sending || !!pendingVideo}
                  title="Envoyer une vidéo"
                  style={{
                    width: 42, height: 42, borderRadius: 10, flexShrink: 0,
                    background: pendingVideo ? "rgba(117,1,217,0.3)" : "rgba(255,255,255,0.06)",
                    border: "1px solid rgba(255,255,255,0.1)",
                    color: pendingVideo ? "#7501D9" : "#A0A0A0",
                    cursor: pendingVideo ? "default" : "pointer",
                    fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center",
                    transition: "all 0.15s"
                  }}
                ><Video size={17} strokeWidth={1.8} /></button>
                <input
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
                  placeholder={pendingVideo ? "Ajouter un commentaire..." : "Écrire un message..."}
                  style={{ flex: 1, minWidth: 0, padding: "12px 16px", fontSize: 14, borderRadius: 10 }}
                />
                <button
                  onClick={sendMessage}
                  disabled={(!newMessage.trim() && !pendingVideo) || sending}
                  className="btn-primary"
                  style={{ padding: "10px 20px", fontSize: 14, borderRadius: 10, flexShrink: 0, height: 42 }}
                >
                  {uploadingVideo ? "Upload..." : sending ? "..." : "Envoyer"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
