import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const control = "w-full rounded-md border border-input bg-card px-3 text-sm placeholder:text-muted-foreground disabled:opacity-60 aria-invalid:border-destructive";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(control, "h-9", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea className={cn(control, "min-h-20 py-2", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cn(control, "h-9 pr-8", className)} {...p} />;
export const Checkbox = ({ className, ...p }: ComponentProps<"input">) => <input type="checkbox" className={cn("size-4 shrink-0 accent-primary", className)} {...p} />;

/** Libellé, aide et contrôle associés sans identifiant à gérer. */
export function Field({ label, help, className, children }: { label: ReactNode; help?: ReactNode; className?: string; children: ReactNode }) {
  return <label className={cn("block space-y-1.5", className)}><span className="block text-[13px] font-medium">{label}</span>{children}{help ? <span className="block text-xs text-muted-foreground">{help}</span> : null}</label>;
}
export const Check = ({ label, ...p }: ComponentProps<"input"> & { label: ReactNode }) => <label className="flex items-center gap-2 text-sm"><Checkbox {...p} /><span>{label}</span></label>;

export function Card({ title, description, action, className, children }: { title?: ReactNode; description?: ReactNode; action?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <section className={cn("rounded-lg border bg-card", className)}>
      {title ? (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0"><h2 className="font-semibold">{title}</h2>{description ? <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p> : null}</div>
          {action}
        </header>
      ) : null}
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

const TONES = {
  neutral: "bg-secondary text-secondary-foreground", blue: "bg-blue-100 text-blue-900", amber: "bg-amber-100 text-amber-900",
  green: "bg-emerald-100 text-emerald-900", red: "bg-red-100 text-red-900", violet: "bg-violet-100 text-violet-900",
};
export type Tone = keyof typeof TONES;
export const Badge = ({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) =>
  <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONES[tone], className)}>{children}</span>;

export function Notice({ tone = "blue", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <div className={cn("rounded-md px-4 py-3 text-sm", TONES[tone], className)}>{children}</div>;
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) =>
  <div className="px-4 py-10 text-center"><p className="font-medium">{title}</p>{children ? <div className="mx-auto mt-1 max-w-md text-muted-foreground">{children}</div> : null}</div>;

export function PageHeader({ title, description, children }: { title: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0"><h1 className="text-xl font-semibold text-balance">{title}</h1>{description ? <div className="mt-1 max-w-2xl text-muted-foreground">{description}</div> : null}</div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}
export const Table = ({ head, children }: { head: ReactNode[]; children: ReactNode }) => (
  <div className="overflow-x-auto rounded-lg border bg-card">
    <table className="w-full text-left text-sm">
      <thead className="border-b bg-muted text-xs text-muted-foreground"><tr>{head.map((h, i) => <th key={i} scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
      <tbody className="divide-y">{children}</tbody>
    </table>
  </div>
);
export const Td = ({ className, ...p }: ComponentProps<"td">) => <td className={cn("px-4 py-3 align-middle", className)} {...p} />;
