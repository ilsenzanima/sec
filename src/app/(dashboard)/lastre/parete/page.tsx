import CalcolatoreParete from "@/components/calcolatori/CalcolatoreParete";

export default async function PareteCalcoloPage({ searchParams }: { searchParams: Promise<{ progetto?: string }> }) {
  const { progetto } = await searchParams;
  return <CalcolatoreParete tipo="parete" progettoId={progetto} />;
}
