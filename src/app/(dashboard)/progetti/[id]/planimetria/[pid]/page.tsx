import VistaPlanimetria from "@/components/progetti/VistaPlanimetria";

export default async function PlanimetriaProgettoPage({ params }: { params: Promise<{ id: string; pid: string }> }) {
  const { id, pid } = await params;
  return <VistaPlanimetria progettoId={id} planimetriaId={pid} />;
}
