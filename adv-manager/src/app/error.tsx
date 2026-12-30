"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return <main className="mx-auto max-w-md px-6 py-24 text-center"><h1 className="text-xl font-semibold">La page n&apos;a pas pu s&apos;afficher</h1><p className="my-3 text-muted-foreground">Vos données ne sont pas perdues. Réessayez dans un instant.</p><Button onClick={() => retry()}>Réessayer</Button></main>;
}
