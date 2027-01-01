import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { qualificationSchema, settingsSchema, type OrgSettings, type QualificationConfig } from "@/core/types";
import { userClient, type Db, type Row } from "./supabase";

export type Role = "owner" | "admin" | "member" | "viewer";
const RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };
export const atLeast = (role: Role, min: Role) => RANK[role] >= RANK[min];

export interface Org { id: string; name: string; slug: string; sector: string; is_demo: boolean; settings: OrgSettings; qualification: QualificationConfig }
export interface Context { db: Db; org: Org; role: Role; user: { id: string; email: string; name: string } }

export const parseOrg = (o: Row<"organizations">): Org => ({
  id: o.id, name: o.name, slug: o.slug, sector: o.sector, is_demo: o.is_demo,
  settings: settingsSchema.parse(o.settings ?? {}), qualification: qualificationSchema.parse(o.qualification ?? {}),
});

export const getUser = cache(async () => {
  const db = await userClient();
  const { data } = await db.auth.getUser();
  return data.user ? { db, id: data.user.id, email: data.user.email ?? "" } : null;
});

/** Session + appartenance à l'organisation. Une organisation étrangère se comporte comme inexistante. */
export const getContext = cache(async (slug: string): Promise<Context> => {
  const u = await getUser();
  if (!u) redirect("/connexion");
  const { data } = await u.db.from("memberships").select("role, organizations!inner(*), users!inner(full_name)").eq("user_id", u.id).eq("organizations.slug", slug).maybeSingle();
  if (!data) notFound();
  return { db: u.db, org: parseOrg(data.organizations), role: data.role as Role, user: { id: u.id, email: u.email, name: data.users.full_name || u.email } };
});
