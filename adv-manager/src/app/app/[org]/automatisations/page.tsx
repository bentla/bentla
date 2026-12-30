import Link from "next/link";
import { decideRun, fastForward, runNow, saveWorkflow, setWorkflowState } from "@/actions/automation";
import { ActionForm, Submit } from "@/components/action-form";
import { RunBadge } from "@/components/status";
import { Badge, Card, Check, Empty, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { formatShort } from "@/core/slots";
import { WORKFLOW_INFO, WORKFLOW_KEYS, type WorkflowKey } from "@/core/workflows";
import { previewRun } from "@/server/automation";
import { atLeast, getContext } from "@/server/context";
import { emailIsLive } from "@/server/email/send";
import { env } from "@/server/env";
import { adminClient, must } from "@/server/supabase";

export const metadata = { title: "Automatisations" };
const human = (h: number) => (h === 0 ? "immédiatement" : h % 24 === 0 ? `${h / 24} jour${h > 24 ? "s" : ""}` : `${h} h`);
export default async function Automations({ params }: PageProps<"/app/[org]/automatisations">) {
  const ctx = await getContext((await params).org);
  const slug = ctx.org.slug;
  const sel = () => ctx.db.from("workflow_runs").select("*, contacts(name), quote_requests(id, reference), quotes(id, number)").eq("org_id", ctx.org.id);
  const [wf, waiting, planned, done] = await Promise.all([ctx.db.from("workflows").select("*").eq("org_id", ctx.org.id), sel().eq("status", "awaiting_approval").order("scheduled_for").limit(20), sel().in("status", ["scheduled", "processing"]).order("scheduled_for").limit(30), sel().in("status", ["sent", "simulated", "cancelled", "failed"]).order("created_at", { ascending: false }).limit(40)]);
  const workflows = must(wf).sort((a, b) => WORKFLOW_KEYS.indexOf(a.key as WorkflowKey) - WORKFLOW_KEYS.indexOf(b.key as WorkflowKey));
  const approvals = await Promise.all(must(waiting).map(async ({ contacts, quote_requests, quotes, ...run }) => ({ run, contacts, quote_requests, quotes, mail: await previewRun(adminClient(), ctx.org, run).catch(() => null) })));
  const admin = atLeast(ctx.role, "admin"), write = atLeast(ctx.role, "member");
  type R = { quote_requests: { id: string; reference: string } | null; quotes: { id: string; number: string } | null };
  const target = (r: R) => (r.quotes ? <Link className="hover:underline" href={`/app/${slug}/devis/${r.quotes.id}`}>{r.quotes.number}</Link> : r.quote_requests ? <Link className="hover:underline" href={`/app/${slug}/demandes/${r.quote_requests.id}`}>{r.quote_requests.reference}</Link> : "—");
  const name = (k: string) => WORKFLOW_INFO[k as WorkflowKey].name;
  return (
    <>
      <PageHeader title="Automatisations" description={`Orchestrées par ${env().N8N_EVENTS_URL ? "n8n" : "le moteur intégré (n8n non connecté)"}. Les relances s'arrêtent dès qu'un prospect répond, accepte, refuse ou se désinscrit.`}>{admin ? <ActionForm action={runNow} hidden={{ org: slug }}><Submit variant="outline">Vérifier maintenant</Submit></ActionForm> : null}</PageHeader>
      <div className="space-y-5">
        {approvals.length ? <Card title={`Envois à valider (${approvals.length})`} description="Relisez le message tel qu'il partira."><ul className="divide-y">{approvals.map(({ run: r, mail, ...x }) => (
          <li key={r.id} className="py-4 first:pt-0 last:pb-0"><p className="font-medium">{name(r.workflow_key)} · {target(x)}</p>
            {mail ? <><p className="text-[13px] text-muted-foreground">À {mail.to || "adresse manquante"} · {mail.subject}</p><p className="mt-2 max-h-56 overflow-y-auto rounded-md bg-muted p-3 break-words whitespace-pre-wrap">{mail.body}</p></> : null}
            {write ? <div className="mt-3 flex flex-wrap gap-2"><ActionForm action={decideRun} hidden={{ org: slug, id: r.id, decision: "approve" }}><Submit>{ctx.org.is_demo ? "Valider (envoi simulé)" : "Valider et envoyer"}</Submit></ActionForm><ActionForm action={decideRun} hidden={{ org: slug, id: r.id, decision: "cancel" }}><Submit variant="outline">Ne pas envoyer</Submit></ActionForm></div> : null}</li>))}</ul></Card> : null}

        <Card title="Scénarios" description="Commencez par la simulation : vous voyez chaque message sans rien envoyer.">
          {!ctx.org.is_demo && !emailIsLive() ? <Notice tone="amber" className="mb-4">Les envois réels sont indisponibles : aucun service d&apos;envoi n&apos;est configuré.</Notice> : null}
          <ul className="divide-y">{workflows.map((w) => { const info = WORKFLOW_INFO[w.key as WorkflowKey]; const state = !w.enabled ? "off" : w.mode; return (
            <li key={w.id} className="py-4 first:pt-0 last:pb-0"><div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 max-w-xl"><p className="flex flex-wrap items-center gap-2 font-medium">{info.name}<Badge tone={state === "live" ? "green" : state === "simulation" ? "violet" : "neutral"}>{state === "live" ? "Active" : state === "simulation" ? "Simulation" : "Désactivée"}</Badge></p><p className="text-muted-foreground">{info.description}</p>
                <p className="mt-1 text-[13px] text-muted-foreground">{info.delayLabel} : {human(w.delay_hours)}{info.repeatable && w.max_attempts > 1 ? `, puis ${w.repeat_hours === 24 ? "chaque jour" : w.repeat_hours === 1 ? "chaque heure" : w.repeat_hours % 24 ? `toutes les ${w.repeat_hours} h` : `tous les ${human(w.repeat_hours)}`}, ${w.max_attempts} fois au maximum` : ""}. {w.approval_required ? "Chaque envoi est validé à la main." : "Envoi sans validation."}</p></div>
              {admin ? <div className="flex flex-wrap items-start gap-2">
                {state !== "simulation" ? <ActionForm action={setWorkflowState} hidden={{ org: slug, id: w.id, state: "simulation" }} quiet><Submit size="sm" variant="outline">{state === "live" ? "Repasser en simulation" : "Activer en simulation"}</Submit></ActionForm> : null}
                {state !== "off" ? <ActionForm action={setWorkflowState} hidden={{ org: slug, id: w.id, state: "off" }} quiet><Submit size="sm" variant="ghost">Désactiver</Submit></ActionForm> : null}</div> : null}
            </div>
            {admin ? <details className="mt-2"><summary className="text-[13px] font-medium text-primary">Régler</summary><div className="mt-3 grid gap-6 rounded-md bg-muted p-4 md:grid-cols-2">
              <ActionForm action={saveWorkflow} hidden={{ org: slug, id: w.id }} className="space-y-3"><Field label={`${info.delayLabel} (heures)`}><Input name="delay_hours" type="number" min={0} max={8760} defaultValue={w.delay_hours} required /></Field>
                {info.repeatable ? <div className="grid grid-cols-2 gap-3"><Field label="Répéter toutes les (heures)"><Input name="repeat_hours" type="number" min={1} max={8760} defaultValue={w.repeat_hours} required /></Field><Field label="Nombre maximal"><Input name="max_attempts" type="number" min={1} max={10} defaultValue={w.max_attempts} required /></Field></div> : null}
                <Check name="approval_required" defaultChecked={w.approval_required} label="Valider chaque envoi à la main" /><Submit size="sm" variant="outline">Enregistrer</Submit></ActionForm>
              <div><p className="mb-2 text-[13px]"><Link className="text-primary underline" href={`/app/${slug}/parametres#modeles`}>Modifier le texte de l&apos;email</Link></p>
                {ctx.org.is_demo ? <p className="text-[13px] text-muted-foreground">Les envois réels sont bloqués en démonstration.</p> : state !== "live" ? <ActionForm action={setWorkflowState} hidden={{ org: slug, id: w.id, state: "live" }} className="space-y-3"><Check name="confirm" label="J'ai relu le modèle et vérifié la simulation. Les emails partiront réellement." /><Submit size="sm" disabled={!emailIsLive()}>Activer les envois réels</Submit></ActionForm> : null}</div>
            </div></details> : null}</li>); })}</ul>
        </Card>

        <section><h2 className="mb-2 font-semibold">Prochains envois</h2>{must(planned).length ? <Table head={["Prévu le", "Scénario", "Concerne", "Contact", "Essai", ""]}>{must(planned).map((r) => <tr key={r.id}><Td className="whitespace-nowrap">{formatShort(r.scheduled_for)}</Td><Td>{name(r.workflow_key)}{r.error ? <span className="block text-xs text-destructive">Nouvel essai après : {r.error}</span> : null}</Td><Td>{target(r)}</Td><Td>{r.contacts?.name ?? "Équipe"}</Td><Td>{r.attempt}</Td><Td>{write ? <span className="flex justify-end gap-2">{ctx.org.is_demo ? <ActionForm action={fastForward} hidden={{ org: slug, id: r.id }}><Submit size="sm" variant="outline">Avancer l&apos;échéance</Submit></ActionForm> : null}<ActionForm action={decideRun} hidden={{ org: slug, id: r.id, decision: "cancel" }}><Submit size="sm" variant="ghost">Annuler</Submit></ActionForm></span> : null}</Td></tr>)}</Table> : <div className="rounded-lg border bg-card"><Empty title="Aucun envoi prévu">Activez un scénario pour planifier les messages.</Empty></div>}</section>
        <section><h2 className="mb-2 font-semibold">Historique</h2>{must(done).length ? <Table head={["Date", "Scénario", "Concerne", "Contact", "Résultat"]}>{must(done).map((r) => <tr key={r.id}><Td className="whitespace-nowrap">{formatShort(r.executed_at ?? r.created_at)}</Td><Td>{name(r.workflow_key)}{r.attempt > 1 ? ` (${r.attempt})` : ""}</Td><Td>{target(r)}</Td><Td>{r.contacts?.name ?? "Équipe"}</Td><Td><RunBadge status={r.status} />{r.stop_reason || r.error ? <span className="ml-2 text-[13px] text-muted-foreground">{r.stop_reason ?? r.error}</span> : null}</Td></tr>)}</Table> : <div className="rounded-lg border bg-card"><Empty title="Aucune exécution" /></div>}</section>
      </div>
    </>
  );
}
