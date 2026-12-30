import { connectCalcom, disconnect, syncNow } from "@/actions/config";
import { ActionForm, Submit } from "@/components/action-form";
import { Badge, Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { formatShort } from "@/core/slots";
import { atLeast, getContext } from "@/server/context";
import { emailIsLive } from "@/server/email/send";
import { env } from "@/server/env";
import { oauthClient, PROVIDERS, type OAuthProvider } from "@/server/integrations/oauth";
import { must } from "@/server/supabase";

export const metadata = { title: "Intégrations" };
const ERRORS: Record<string, string> = {
  refus: "L'autorisation a été annulée. Rien n'a été connecté.", expiree: "La demande de connexion a expiré. Recommencez.",
  echec: "Le fournisseur a refusé la connexion. Recommencez, puis vérifiez la configuration OAuth si l'erreur persiste.",
};
export default async function Integrations({ params, searchParams }: PageProps<"/app/[org]/integrations">) {
  const [{ org: slug }, sp] = await Promise.all([params, searchParams]);
  const { org, db, role } = await getContext(slug);
  const list = must(await db.from("integration_connections").select("*").eq("org_id", org.id));
  const admin = atLeast(role, "admin"), e = env();
  const cal = list.find((c) => c.provider === "calcom");
  const services = [
    { name: "Envoi des emails", on: emailIsLive() && !org.is_demo, yes: "Resend", no: "Simulation : les messages sont enregistrés, aucun ne part." },
    { name: "Lecture des textes libres", on: Boolean(e.OPENAI_API_KEY) && org.settings.ai_enabled, yes: "OpenAI", no: "Analyse par motifs : aucun texte n'est transmis à une IA." },
    { name: "Orchestration des relances", on: Boolean(e.N8N_EVENTS_URL), yes: "n8n", no: "Moteur intégré : les mêmes règles s'appliquent sans n8n." },
    { name: "Protection anti-robot", on: Boolean(e.TURNSTILE_SITE_KEY && e.TURNSTILE_SECRET_KEY), yes: "Cloudflare Turnstile", no: "Champ piège, délai minimal et limitation de débit." },
  ];
  return (
    <>
      <PageHeader title="Intégrations" description="Boîtes email, agendas et services utilisés par l'application." />
      {sp.connecte ? <Notice tone="green" className="mb-5">Compte connecté. Les nouveaux messages seront lus à partir de maintenant.</Notice> : null}
      {typeof sp.erreur === "string" ? <Notice tone="red" className="mb-5">{ERRORS[sp.erreur] ?? ERRORS.echec}</Notice> : null}
      {org.is_demo ? <Notice tone="violet" className="mb-5">Démonstration : aucun compte réel ne peut être connecté. Utilisez « Simuler un email reçu » dans Communications.</Notice> : null}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {(Object.keys(PROVIDERS) as OAuthProvider[]).map((p) => { const c = list.find((x) => x.provider === p), ready = oauthClient(p) !== null; return (
          <Card key={p} title={PROVIDERS[p].label} description="Lit la boîte de réception et synchronise les visites." action={c ? <Badge tone={c.status === "active" ? "green" : "red"}>{c.status === "active" ? "Connecté" : "En erreur"}</Badge> : <Badge>Non connecté</Badge>}>
            {c ? <div className="space-y-3"><p>{c.account_email}</p><p className="text-[13px] text-muted-foreground">{c.last_synced_at ? `Dernière lecture : ${formatShort(c.last_synced_at)}` : "Aucune lecture pour le moment"}</p>{c.last_error ? <Notice tone="red">{c.last_error}</Notice> : null}
              <div className="flex flex-wrap gap-2">{atLeast(role, "member") ? <ActionForm action={syncNow} hidden={{ org: slug }}><Submit variant="outline" size="sm">Lire maintenant</Submit></ActionForm> : null}
                {admin ? <><Button asChild variant="outline" size="sm"><a href={`/api/integrations/${p}/connect?org=${slug}`}>Reconnecter</a></Button><ActionForm action={disconnect} hidden={{ org: slug, id: c.id }} confirm="Déconnecter ce compte ? Les messages déjà associés sont conservés."><Submit variant="ghost" size="sm">Déconnecter</Submit></ActionForm></> : null}</div></div>
              : !ready ? <p className="text-muted-foreground">Identifiants OAuth absents. L&apos;administrateur technique doit les ajouter à la configuration.</p>
              : org.is_demo ? <p className="text-muted-foreground">Indisponible en démonstration.</p>
              : admin ? <div className="space-y-3"><p className="text-[13px] text-muted-foreground">Accès demandé : lecture des emails et gestion des événements d&apos;agenda. Les messages sans rapport avec une demande ne sont pas conservés.</p><Button asChild><a href={`/api/integrations/${p}/connect?org=${slug}`}>Connecter</a></Button></div>
              : <p className="text-muted-foreground">Seul un responsable peut connecter un compte.</p>}
          </Card>); })}
        <Card title="Cal.com" description="Laisse le prospect choisir un créneau sur votre page de réservation." action={<Badge tone={cal ? "green" : "neutral"}>{cal ? "Connecté" : "Non connecté"}</Badge>}>
          {admin && !org.is_demo ? <div className="space-y-4">
            <ActionForm action={connectCalcom} hidden={{ org: slug }} className="space-y-3"><Field label="Adresse de votre page de réservation"><Input name="url" type="url" placeholder="https://cal.com/entreprise/visite" defaultValue={org.settings.calcom_url} required /></Field><Submit variant="outline" size="sm">{cal ? "Remplacer le secret" : "Générer le secret"}</Submit></ActionForm>
            <div><p className="text-[13px] font-medium">Adresse du webhook</p><code className="mt-1 block rounded-md bg-muted p-2 text-xs break-all">{e.APP_URL}/api/webhooks/calcom/{org.id}</code><p className="mt-1 text-xs text-muted-foreground">Dans Cal.com, cochez les événements : réservation créée, déplacée, annulée.</p></div>
            {cal ? <ActionForm action={disconnect} hidden={{ org: slug, id: cal.id }} confirm="Déconnecter Cal.com ?"><Submit variant="ghost" size="sm">Déconnecter</Submit></ActionForm> : null}</div> : <p className="text-muted-foreground">{org.is_demo ? "Indisponible en démonstration." : "Seul un responsable peut connecter Cal.com."}</p>}
        </Card>
        <Card title="Services de l'application" description="Configurés par l'administrateur technique."><ul className="divide-y">{services.map((s) => <li key={s.name} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"><div><p className="font-medium">{s.name}</p><p className="text-[13px] text-muted-foreground">{s.on ? s.yes : s.no}</p></div><Badge tone={s.on ? "green" : "violet"}>{s.on ? "Actif" : "Mode de repli"}</Badge></li>)}</ul></Card>
      </div>
    </>
  );
}
