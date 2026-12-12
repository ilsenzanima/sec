import { redirect } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { createClient } from "@/lib/supabase/server";
import { nomeUtente } from "@/lib/nome-utente";

// Layout di tutte le pagine protette: menu a sinistra + contenuto
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Seconda difesa oltre al middleware
  if (!user) redirect("/login");

  return (
    <div className="shell">
      <Sidebar email={nomeUtente(user)} />
      <main className="content">{children}</main>
    </div>
  );
}
