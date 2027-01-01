"use client";
import { useActionState, useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/server/action";
import { Button } from "./ui/button";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** Formulaire relié à une Server Action, avec retour accessible. `hidden` porte l'organisation et les identifiants. */
export function ActionForm({ action, hidden, resetOnSuccess, confirm, className, children, quiet }: {
  action: Action; hidden?: Record<string, string | null | undefined>; resetOnSuccess?: boolean; confirm?: string; className?: string; children: ReactNode; quiet?: boolean;
}) {
  const [state, dispatch] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok && resetOnSuccess) ref.current?.reset(); }, [state, resetOnSuccess]);
  return (
    <form ref={ref} className={className} action={dispatch} onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {Object.entries(hidden ?? {}).map(([k, v]) => (v == null ? null : <input key={k} type="hidden" name={k} value={v} />))}
      {children}
      <div aria-live="polite" className="empty:hidden">
        {state.error ? <p className="mt-2 text-sm text-destructive">{state.error}</p> : null}
        {state.ok && state.message && !quiet ? <p className="mt-2 text-sm text-emerald-800">{state.message}</p> : null}
        {state.data ? <p className="mt-2 rounded-md bg-muted p-2 text-xs break-all select-all">{state.data}</p> : null}
      </div>
    </form>
  );
}
export function Submit({ children, pendingLabel, ...p }: ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" {...p} disabled={pending || p.disabled}>{pending ? pendingLabel ?? "En cours…" : children}</Button>;
}
