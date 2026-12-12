import CalcolatoreParete from "@/components/calcolatori/CalcolatoreParete";

export default async function ContropareteCalcoloPage({ searchParams }: { searchParams: Promise<{ progetto?: string }> }) {
  const { progetto } = await searchParams;
  return <CalcolatoreParete tipo="controparete" progettoId={progetto} />;
}
