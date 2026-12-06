import type { Metadata } from "next";
import { listServices } from "@/lib/data";
import { eur } from "@/lib/format";
import BookingFlow from "@/components/BookingFlow";

export const metadata: Metadata = { title: "Prendre rendez-vous" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const [{ service }, services] = await Promise.all([searchParams, listServices()]);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-semibold">Prendre rendez-vous</h1>
      <p className="mt-2 text-muted">Quatre étapes, moins d&apos;une minute.</p>
      <div className="mt-8">
        {services.length === 0 ? (
          <p>Aucune prestation n&apos;est disponible pour le moment.</p>
        ) : (
          <BookingFlow
            initialServiceId={service ? Number(service) : undefined}
            services={services.map((s) => ({ id: s.id, name: s.name, description: s.description, duration_min: s.duration_min, price: eur(s.price_cents) }))}
          />
        )}
      </div>
    </div>
  );
}
