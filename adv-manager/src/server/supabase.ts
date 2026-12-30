import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { env } from "./env";

export type Db = SupabaseClient<Database>;
export type Tables = Database["public"]["Tables"];
export type Row<T extends keyof Tables> = Tables[T]["Row"];

/** Client lié à la session : toutes les requêtes passent par la RLS. */
export async function userClient(): Promise<Db> {
  const store = await cookies();
  return createServerClient<Database>(env().SUPABASE_URL, env().SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: env().APP_URL.startsWith("https") },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); }
        catch { /* Lecture seule dans un Server Component : le proxy rafraîchit la session. */ }
      },
    },
  });
}

let admin: Db | undefined;
/** Client privilégié, sans RLS. Réservé aux flux publics signés et aux traitements ; toujours filtrer par org_id. */
export function adminClient(): Db {
  return (admin ??= createClient<Database>(env().SUPABASE_URL, env().SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } }));
}

export class DbError extends Error {
  constructor(message: string, readonly code?: string) { super(message); }
}
export function must<T>(res: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (res.error) throw new DbError(res.error.message, res.error.code);
  if (res.data === null) throw new DbError("Élément introuvable", "PGRST116");
  return res.data as NonNullable<T>;
}
export function check(res: { error: { message: string; code?: string } | null }): void {
  if (res.error) throw new DbError(res.error.message, res.error.code);
}
