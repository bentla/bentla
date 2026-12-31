"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { ChevronLeft, MessageCircle } from "lucide-react";

interface Author {
  id: string;
  name: string;
  role: string;
}

interface ForumReply {
  id: string;
  content: string;
  author: Author;
  createdAt: string;
}

interface ForumPost {
  id: string;
  title: string;
  content: string;
  author: Author;
  createdAt: string;
  _count?: { replies: number };
  replies?: ForumReply[];
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "À l'instant";
  if (mins < 60) return `Il y a ${mins}min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Il y a ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `Il y a ${days}j`;
}

function Avatar({ name, role }: { name: string; role: string }) {
  return (
    <div style={{
      width: 36, height: 36, borderRadius: "50%", flexShrink: 0,
      background: role === "coach" ? "rgba(117,1,217,0.25)" : "rgba(255,255,255,0.08)",
      border: `1px solid ${role === "coach" ? "rgba(117,1,217,0.4)" : "rgba(255,255,255,0.1)"}`,
      display: "flex", alignItems: "center", justifyContent: "center",
      color: role === "coach" ? "#7501D9" : "#A0A0A0",
      fontWeight: 700, fontSize: 14,
    }}>
      {name[0]?.toUpperCase()}
    </div>
  );
}

export function ForumView() {
  const { data: session } = useSession();
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPost, setSelectedPost] = useState<ForumPost | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [replyContent, setReplyContent] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetch("/api/forum")
      .then((r) => r.json())
      .then((d) => { setPosts(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  async function openPost(post: ForumPost) {
    const res = await fetch(`/api/forum/${post.id}`);
    if (res.ok) {
      const full = await res.json();
      setSelectedPost(full);
    }
  }

  async function createPost() {
    if (!newTitle.trim() || !newContent.trim()) return;
    setSending(true);
    const res = await fetch("/api/forum", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle, content: newContent }),
    });
    if (res.ok) {
      const p = await res.json();
      setPosts([p, ...posts]);
      setShowNew(false);
      setNewTitle("");
      setNewContent("");
    }
    setSending(false);
  }

  async function sendReply() {
    if (!selectedPost || !replyContent.trim()) return;
    setSending(true);
    const res = await fetch(`/api/forum/${selectedPost.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: replyContent }),
    });
    if (res.ok) {
      const reply = await res.json();
      setSelectedPost({
        ...selectedPost,
        replies: [...(selectedPost.replies || []), reply],
      });
      setPosts(posts.map((p) => p.id === selectedPost.id
        ? { ...p, _count: { replies: (p._count?.replies || 0) + 1 } }
        : p
      ));
      setReplyContent("");
    }
    setSending(false);
  }

  if (loading) return <div style={{ padding: 32, color: "#A0A0A0" }}>Chargement du forum...</div>;

  // Post detail view
  if (selectedPost) {
    return (
      <div className="page" style={{ padding: 32, maxWidth: 760 }}>
        <button
          onClick={() => setSelectedPost(null)}
          style={{ color: "#A0A0A0", background: "none", border: "none", cursor: "pointer", marginBottom: 24, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}
        >
          <ChevronLeft size={16} /> Retour au forum
        </button>

        {/* Post */}
        <div className="card" style={{ padding: 28, marginBottom: 24 }}>
          <div style={{ display: "flex", gap: 14, marginBottom: 16 }}>
            <Avatar name={selectedPost.author.name} role={selectedPost.author.role} />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: "white", fontWeight: 600, fontSize: 14 }}>{selectedPost.author.name}</span>
                {selectedPost.author.role === "coach" && (
                  <span style={{ background: "rgba(117,1,217,0.2)", color: "#7501D9", fontSize: 10, padding: "2px 8px", borderRadius: 10, fontWeight: 700, textTransform: "uppercase" }}>
                    Coach
                  </span>
                )}
                <span style={{ color: "#555", fontSize: 12 }}>{timeAgo(selectedPost.createdAt)}</span>
              </div>
            </div>
          </div>
          <h1 style={{ fontSize: 24, color: "white", marginBottom: 12 }}>{selectedPost.title}</h1>
          <p style={{ color: "#C0C0C0", fontSize: 15, lineHeight: 1.7, whiteSpace: "pre-wrap", margin: 0 }}>
            {selectedPost.content}
          </p>
        </div>

        {/* Replies */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ color: "#A0A0A0", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 16 }}>
            {(selectedPost.replies?.length || 0)} réponse{selectedPost.replies?.length !== 1 ? "s" : ""}
          </div>
          {selectedPost.replies?.map((r) => (
            <div key={r.id} style={{
              display: "flex", gap: 12, padding: "16px 0",
              borderBottom: "1px solid rgba(255,255,255,0.05)"
            }}>
              <Avatar name={r.author.name} role={r.author.role} />
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <span style={{ color: "white", fontWeight: 600, fontSize: 13 }}>{r.author.name}</span>
                  {r.author.role === "coach" && (
                    <span style={{ background: "rgba(117,1,217,0.2)", color: "#7501D9", fontSize: 10, padding: "2px 8px", borderRadius: 10, fontWeight: 700, textTransform: "uppercase" }}>
                      Coach
                    </span>
                  )}
                  <span style={{ color: "#555", fontSize: 12 }}>{timeAgo(r.createdAt)}</span>
                </div>
                <p style={{ color: "#C0C0C0", fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-wrap", margin: 0 }}>
                  {r.content}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Reply box */}
        <div className="card" style={{ padding: 20 }}>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <Avatar name={session?.user?.name || "?"} role={session?.user?.role || "client"} />
            <div style={{ flex: 1 }}>
              <textarea
                value={replyContent}
                onChange={(e) => setReplyContent(e.target.value)}
                placeholder="Écrire une réponse..."
                rows={3}
                style={{ width: "100%", padding: "12px 14px", fontSize: 14, resize: "vertical", marginBottom: 10 }}
              />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  className="btn-primary"
                  onClick={sendReply}
                  disabled={sending || !replyContent.trim()}
                  style={{ padding: "8px 20px", fontSize: 13 }}
                >
                  Répondre
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page" style={{ padding: 32, maxWidth: 760 }}>
      {/* New post modal */}
      {showNew && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 200,
          display: "flex", alignItems: "center", justifyContent: "center", padding: 24
        }}>
          <div className="card" style={{ width: "100%", maxWidth: 600, padding: 32 }}>
            <h2 style={{ fontSize: 24, marginBottom: 24 }}>Nouveau sujet</h2>
            <div style={{ marginBottom: 16 }}>
              <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Titre *</label>
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ex: Conseils pour améliorer mon jab ?"
                style={{ width: "100%", padding: "12px 14px", fontSize: 14 }}
              />
            </div>
            <div style={{ marginBottom: 24 }}>
              <label style={{ color: "#A0A0A0", fontSize: 12, display: "block", marginBottom: 6, textTransform: "uppercase" }}>Message *</label>
              <textarea
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Décris ta question ou partage tes expériences..."
                rows={6}
                style={{ width: "100%", padding: "12px 14px", fontSize: 14, resize: "vertical" }}
              />
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              <button className="btn-primary" style={{ flex: 1, padding: "12px 0" }}
                onClick={createPost} disabled={sending || !newTitle.trim() || !newContent.trim()}>
                Publier
              </button>
              <button className="btn-ghost" style={{ flex: 1, padding: "12px 0" }}
                onClick={() => { setShowNew(false); setNewTitle(""); setNewContent(""); }}>
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 36, marginBottom: 4 }}>Forum</h1>
          <p style={{ color: "#A0A0A0", fontSize: 14 }}>Échangez avec les autres athlètes et votre coach</p>
        </div>
        <button className="btn-primary" style={{ padding: "10px 20px", fontSize: 14 }}
          onClick={() => setShowNew(true)}>
          + Nouveau sujet
        </button>
      </div>

      {/* Posts list */}
      {posts.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0", color: "#A0A0A0" }}>
          <div style={{ marginBottom: 16, opacity: 0.25 }}><MessageCircle size={48} color="white" strokeWidth={1} /></div>
          <p style={{ fontSize: 16, marginBottom: 8 }}>Aucun sujet pour l&apos;instant</p>
          <p style={{ fontSize: 14, marginBottom: 24 }}>Soyez le premier à lancer une discussion !</p>
          <button className="btn-primary" style={{ padding: "10px 24px" }} onClick={() => setShowNew(true)}>
            Créer un sujet
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {posts.map((post) => (
            <div
              key={post.id}
              className="card card-hover"
              style={{ padding: "18px 22px", cursor: "pointer" }}
              onClick={() => openPost(post)}
            >
              <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                <Avatar name={post.author.name} role={post.author.role} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                    <span style={{ color: "white", fontWeight: 600, fontSize: 15, flex: 1, minWidth: 0 }}>
                      {post.title}
                    </span>
                  </div>
                  <p style={{
                    color: "#777", fontSize: 13, lineHeight: 1.5, margin: "0 0 10px",
                    display: "-webkit-box", WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical", overflow: "hidden"
                  }}>
                    {post.content}
                  </p>
                  <div style={{ display: "flex", alignItems: "center", gap: 16, color: "#555", fontSize: 12 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span>{post.author.name}</span>
                      {post.author.role === "coach" && (
                        <span style={{ background: "rgba(117,1,217,0.2)", color: "#7501D9", fontSize: 9, padding: "1px 6px", borderRadius: 8, fontWeight: 700, textTransform: "uppercase" }}>
                          Coach
                        </span>
                      )}
                    </span>
                    <span>{timeAgo(post.createdAt)}</span>
                    <span style={{ marginLeft: "auto", color: "#A0A0A0" }}>
                      <MessageCircle size={13} strokeWidth={1.8} style={{ display: "inline", verticalAlign: "middle" }} /> {post._count?.replies || 0}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
