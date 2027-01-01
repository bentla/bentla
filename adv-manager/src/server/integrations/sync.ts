import "server-only";
import { parseOrg } from "../context";
import { ingestEmail, type IngestResult } from "../email/ingest";
import { MAILBOXES } from "../email/mailboxes";
import { adminClient, check, must } from "../supabase";
import { accessToken, type OAuthProvider } from "./oauth";

/** Lit les nouveaux messages des boîtes connectées. Un chevauchement de 10 minutes couvre les arrivées tardives ; les doublons sont ignorés. */
export async function syncMailboxes(orgId?: string) {
  const db = adminClient();
  let sel = db.from("integration_connections").select("*, organizations(*)").in("provider", ["google", "microsoft"]);
  if (orgId) sel = sel.eq("org_id", orgId);
  const report: { connection: string; counts: Partial<Record<IngestResult["outcome"], number>>; error?: string }[] = [];
  for (const c of must(await sel)) {
    const org = parseOrg(c.organizations);
    if (org.is_demo) continue;
    const provider = c.provider as OAuthProvider;
    const counts: Partial<Record<IngestResult["outcome"], number>> = {};
    const started = new Date().toISOString();
    try {
      const token = await accessToken(db, c.id, provider);
      const since = new Date(c.last_synced_at ? Date.parse(c.last_synced_at) - 600_000 : Date.parse(c.created_at));
      const self = c.account_email.toLowerCase();
      for (const m of await MAILBOXES[provider].list(token, since)) {
        if (m.from.email === self) continue;
        const r = await ingestEmail(db, org, m, (id) => MAILBOXES[provider].download(token, m.id, id));
        counts[r.outcome] = (counts[r.outcome] ?? 0) + 1;
      }
      check(await db.from("integration_connections").update({ status: "active", last_synced_at: started, last_error: null }).eq("id", c.id));
      report.push({ connection: c.id, counts });
    } catch (e) {
      const error = e instanceof Error ? e.message.slice(0, 200) : "Erreur inconnue";
      await db.from("integration_connections").update({ status: "error", last_error: error }).eq("id", c.id);
      report.push({ connection: c.id, counts, error });
    }
  }
  return report;
}
