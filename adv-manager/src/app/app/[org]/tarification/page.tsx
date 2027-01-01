import { deletePricingRule, saveService } from "@/actions/config";
import { ActionForm, Submit } from "@/components/action-form";
import { Badge, Card, Check, Empty, Field, Input, Notice, PageHeader } from "@/components/ui";
import { euro } from "@/core/pricing";
import type { ServiceDef } from "@/core/types";
import { atLeast, getContext } from "@/server/context";
import { loadFields, loadRules, loadServices } from "@/server/requests";
import { RuleEditor, Simulator } from "./editors";

export const metadata = { title: "Tarification" };
const ServiceFields = ({ s }: { s?: ServiceDef }) => <><Field label="Nom"><Input name="name" defaultValue={s?.name} required /></Field><Field label="Mots reconnus dans les emails" help="Séparés par des virgules."><Input name="keywords" defaultValue={s?.keywords.join(", ")} /></Field><Check name="requires_visit" label="Visite technique systématique" defaultChecked={s?.requires_visit} /></>;
export default async function Pricing({ params }: PageProps<"/app/[org]/tarification">) {
  const { org, db, role } = await getContext((await params).org);
  const [services, rules, fields] = await Promise.all([loadServices(db, org.id), loadRules(db, org.id), loadFields(db, org.id, null)]);
  const admin = atLeast(role, "admin");
  return (
    <>
      <PageHeader title="Tarification" description="Un devis est chiffré uniquement avec ces règles. Si une donnée ou une règle manque, aucun prix n'est proposé." />
      {rules.some((r) => r.is_demo) ? <Notice tone="violet" className="mb-5">Les tarifs affichés sont fictifs et servent à la démonstration.</Notice> : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {services.map((s) => { const own = rules.filter((r) => r.service_id === s.id).sort((a, b) => b.priority - a.priority); return (
            <Card key={s.id} title={<span className="flex flex-wrap items-center gap-2">{s.name}{s.active ? null : <Badge>Inactive</Badge>}{s.requires_visit ? <Badge tone="violet">Visite systématique</Badge> : null}</span>}>
              {own.length ? <ul className="divide-y">{own.map((r) => <li key={r.id} className="py-3 first:pt-0"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium">{r.name}{r.active ? "" : " (inactive)"}</p><p className="text-[13px] text-muted-foreground">{euro(r.unit_price_cents)} {r.billing_model === "hourly" ? "par heure" : r.billing_model === "per_unit" ? `par ${r.unit_label}` : "au forfait"} · minimum {euro(r.minimum_cents)} · TVA {r.vat_rate.toLocaleString("fr-FR")} %</p></div></div>
                {admin ? <details className="mt-1"><summary className="text-[13px] font-medium text-primary">Modifier</summary><div className="mt-3 rounded-md bg-muted p-4"><RuleEditor slug={org.slug} serviceId={s.id} fields={fields} rule={r} /><ActionForm action={deletePricingRule} hidden={{ org: org.slug, id: r.id }} confirm={`Supprimer la règle « ${r.name} » ?`} className="mt-3"><Submit variant="destructive" size="sm">Supprimer la règle</Submit></ActionForm></div></details> : null}</li>)}</ul>
                : <p className="text-muted-foreground">Aucune règle : les devis de cette prestation se remplissent à la main.</p>}
              {admin ? <div className="mt-3 space-y-2 border-t pt-3"><details><summary className="text-[13px] font-medium text-primary">Ajouter une règle</summary><div className="mt-3 rounded-md bg-muted p-4"><RuleEditor slug={org.slug} serviceId={s.id} fields={fields} /></div></details>
                <details><summary className="text-[13px] font-medium text-primary">Modifier la prestation</summary><ActionForm action={saveService} hidden={{ org: org.slug, id: s.id }} className="mt-3 space-y-3 rounded-md bg-muted p-4"><ServiceFields s={s} /><Check name="active" label="Prestation proposée" defaultChecked={s.active} /><Submit size="sm">Enregistrer</Submit></ActionForm></details></div> : null}
            </Card>); })}
          {services.length ? null : <Card><Empty title="Aucune prestation" /></Card>}
          {admin ? <Card title="Nouvelle prestation"><ActionForm action={saveService} hidden={{ org: org.slug }} resetOnSuccess className="space-y-3"><ServiceFields /><Submit variant="outline">Ajouter</Submit></ActionForm></Card> : null}
        </div>
        <Card title="Tester un calcul" description="Aucun devis n'est créé." className="xl:sticky xl:top-6"><Simulator services={services} rules={rules} fields={fields} /></Card>
      </div>
    </>
  );
}
