import { misureValide } from "@/lib/calcoli/iniziale";
import CalcolatoreParete from "@/components/calcolatori/CalcolatoreParete";

export default async function ContropareteCalcoloPage({ searchParams }: { searchParams: Promise<{ progetto?: string; larghezza?: string; altezza?: string; lunghezza?: string; aperture?: string }> }) {
  const { progetto, ...misure } = await searchParams;
  const iniziale = misureValide(misure);
  return <CalcolatoreParete tipo="controparete" progettoId={progetto} iniziale={iniziale} />;
}
