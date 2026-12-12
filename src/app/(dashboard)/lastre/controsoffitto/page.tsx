import { misureValide } from "@/lib/calcoli/iniziale";
import CalcolatoreControsoffitto from "@/components/calcolatori/CalcolatoreControsoffitto";

export default async function ControsoffittoCalcoloPage({ searchParams }: { searchParams: Promise<{ progetto?: string; larghezza?: string; altezza?: string; lunghezza?: string; aperture?: string }> }) {
  const { progetto, ...misure } = await searchParams;
  const iniziale = misureValide(misure);
  return <CalcolatoreControsoffitto progettoId={progetto} iniziale={iniziale} />;
}
