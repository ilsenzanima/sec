import CalcolatoreControsoffitto from "@/components/calcolatori/CalcolatoreControsoffitto";

export default async function ControsoffittoCalcoloPage({ searchParams }: { searchParams: Promise<{ progetto?: string }> }) {
  const { progetto } = await searchParams;
  return <CalcolatoreControsoffitto progettoId={progetto} />;
}
