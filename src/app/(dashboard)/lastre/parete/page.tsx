import CalcolatoreParete from "@/components/calcolatori/CalcolatoreParete";

<<<<<<< HEAD
export default async function PareteCalcoloPage({ searchParams }: { searchParams: Promise<{ progetto?: string }> }) {
  const { progetto } = await searchParams;
  return <CalcolatoreParete tipo="parete" progettoId={progetto} />;
=======
export default function PareteCalcoloPage() {
  return <CalcolatoreParete tipo="parete" />;
>>>>>>> origin/main
}
