import { redirect } from "next/navigation";
import { getUser } from "@/server/context";
import { must } from "@/server/supabase";

export default async function Home() {
  const u = await getUser();
  if (!u) redirect("/connexion");
  const orgs = must(await u.db.from("memberships").select("organizations!inner(slug)").eq("user_id", u.id).order("created_at").limit(1));
  redirect(orgs.length ? `/app/${orgs[0].organizations.slug}` : "/bienvenue");
}
