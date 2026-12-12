import CalcolatoreControsoffitto from "@/components/calcolatori/CalcolatoreControsoffitto";

<<<<<<< HEAD
export default async function ControsoffittoCalcoloPage({ searchParams }: { searchParams: Promise<{ progetto?: string }> }) {
  const { progetto } = await searchParams;
  return <CalcolatoreControsoffitto progettoId={progetto} />;
=======
export default function ControsoffittoCalcoloPage() {
  return <CalcolatoreControsoffitto />;
>>>>>>> origin/main
}
