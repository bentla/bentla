import "server-only";
import { api } from "../integrations/oauth";

export interface IncomingAttachment { id: string; filename: string; mime: string; size: number }
export interface IncomingEmail {
  provider: string; id: string; threadId: string; rfcMessageId: string | null; references: string[];
  from: { email: string; name: string }; to: string; subject: string; body: string; receivedAt: string; attachments: IncomingAttachment[];
}
export interface Mailbox {
  list(token: string, since: Date): Promise<IncomingEmail[]>;
  download(token: string, messageId: string, attachmentId: string): Promise<Buffer>;
}

export function htmlToText(html: string): string {
  return html.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff))).replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n").trim();
}
export function parseAddress(raw: string): { email: string; name: string } {
  const m = raw.match(/^\s*"?([^"<]*)"?\s*<([^<>]+)>\s*$/);
  return m ? { name: m[1].trim(), email: m[2].trim().toLowerCase() } : { name: "", email: raw.trim().toLowerCase() };
}
const refs = (s: string) => s.match(/<[^<>\s]+>/g) ?? [];

interface GPart { mimeType: string; filename?: string; headers?: { name: string; value: string }[]; body: { data?: string; attachmentId?: string; size: number }; parts?: GPart[] }
interface GMessage { id: string; threadId: string; internalDate: string; labelIds?: string[]; payload: GPart }
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const flat = (p: GPart): GPart[] => [p, ...(p.parts ?? []).flatMap(flat)];

export function parseGmail(m: GMessage): IncomingEmail {
  const h = (n: string) => m.payload.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
  const parts = flat(m.payload);
  const text = (type: string) => parts.filter((p) => p.mimeType === type && !p.filename && p.body.data).map((p) => Buffer.from(p.body.data!, "base64url").toString("utf8")).join("\n");
  return {
    provider: "google", id: m.id, threadId: m.threadId, rfcMessageId: h("message-id") || null, references: refs(`${h("references")} ${h("in-reply-to")}`),
    from: parseAddress(h("from")), to: parseAddress(h("to").split(",")[0]).email, subject: h("subject"),
    body: text("text/plain") || htmlToText(text("text/html")), receivedAt: new Date(Number(m.internalDate)).toISOString(),
    attachments: parts.filter((p) => p.filename && p.body.attachmentId).map((p) => ({ id: p.body.attachmentId!, filename: p.filename!, mime: p.mimeType, size: p.body.size })),
  };
}
const gmail: Mailbox = {
  async list(token, since) {
    const ids: string[] = [];
    let page = "";
    do {
      const q = new URLSearchParams({ q: `in:inbox after:${Math.floor(since.getTime() / 1000)}`, maxResults: "100", ...(page && { pageToken: page }) });
      const r = await api<{ messages?: { id: string }[]; nextPageToken?: string }>(token, `${GMAIL}/messages?${q}`);
      ids.push(...(r.messages ?? []).map((m) => m.id));
      page = r.nextPageToken ?? "";
    } while (page && ids.length < 500);
    const out: IncomingEmail[] = [];
    for (let i = 0; i < ids.length; i += 10) out.push(...(await Promise.all(ids.slice(i, i + 10).map((id) => api<GMessage>(token, `${GMAIL}/messages/${id}?format=full`)))).map(parseGmail));
    return out.sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  },
  async download(token, messageId, attachmentId) {
    return Buffer.from((await api<{ data: string }>(token, `${GMAIL}/messages/${messageId}/attachments/${attachmentId}`)).data, "base64url");
  },
};

interface MsMessage {
  id: string; conversationId: string; internetMessageId: string; subject: string | null; receivedDateTime: string; hasAttachments: boolean;
  from?: { emailAddress: { address: string; name: string } }; toRecipients: { emailAddress: { address: string } }[]; body: { contentType: string; content: string };
}
const GRAPH = "https://graph.microsoft.com/v1.0/me";
/** Identifiants stables même si l'utilisateur déplace le message de dossier. */
const IMMUTABLE = { headers: { Prefer: 'IdType="ImmutableId"' } };
const outlook: Mailbox = {
  async list(token, since) {
    const out: IncomingEmail[] = [];
    let url: string | undefined = `${GRAPH}/mailFolders/inbox/messages?${new URLSearchParams({ $filter: `receivedDateTime ge ${since.toISOString()}`, $orderby: "receivedDateTime asc", $top: "50", $select: "id,conversationId,internetMessageId,subject,receivedDateTime,hasAttachments,from,toRecipients,body" })}`;
    while (url && out.length < 500) {
      const r: { value: MsMessage[]; "@odata.nextLink"?: string } = await api(token, url, IMMUTABLE);
      for (const m of r.value) {
        const files = m.hasAttachments ? (await api<{ value: { "@odata.type"?: string; id: string; name: string; contentType: string; size: number; isInline: boolean }[] }>(token, `${GRAPH}/messages/${m.id}/attachments?$select=id,name,contentType,size,isInline`, IMMUTABLE)).value : [];
        out.push({
          provider: "microsoft", id: m.id, threadId: m.conversationId, rfcMessageId: m.internetMessageId, references: [],
          from: { email: m.from?.emailAddress.address.toLowerCase() ?? "", name: m.from?.emailAddress.name ?? "" }, to: m.toRecipients[0]?.emailAddress.address.toLowerCase() ?? "",
          subject: m.subject ?? "", body: m.body.contentType === "html" ? htmlToText(m.body.content) : m.body.content, receivedAt: m.receivedDateTime,
          attachments: files.filter((f) => !f.isInline && f["@odata.type"] !== "#microsoft.graph.itemAttachment").map((f) => ({ id: f.id, filename: f.name, mime: f.contentType, size: f.size })),
        });
      }
      url = r["@odata.nextLink"];
    }
    return out;
  },
  async download(token, messageId, attachmentId) {
    return Buffer.from((await api<{ contentBytes: string }>(token, `${GRAPH}/messages/${messageId}/attachments/${attachmentId}`, IMMUTABLE)).contentBytes, "base64");
  },
};
export const MAILBOXES = { google: gmail, microsoft: outlook };
