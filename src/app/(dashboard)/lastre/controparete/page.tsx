import CalcolatoreParete from "@/components/calcolatori/CalcolatoreParete";

<<<<<<< HEAD
export default async function ContropareteCalcoloPage({ searchParams }: { searchParams: Promise<{ progetto?: string }> }) {
  const { progetto } = await searchParams;
  return <CalcolatoreParete tipo="controparete" progettoId={progetto} />;
=======
export default function ContropareteCalcoloPage() {
  return <CalcolatoreParete tipo="controparete" />;
>>>>>>> origin/main
}
