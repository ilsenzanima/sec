import DettaglioProgetto from "@/components/progetti/DettaglioProgetto";

export default async function ProgettoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DettaglioProgetto id={id} />;
}
