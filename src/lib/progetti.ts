// Progetti contenitore (tabelle "progetti", "calcoli_progetto" e colonna progetti_rilievo.progetto_id).
// Un progetto raccoglie rilievi e calcoli. Il formato dei rilievi NON cambia.

import { createClient } from "@/lib/supabase/client";
import { progettoVuoto } from "@/lib/mappatura/progetto";

export type TipoCalcolo = "parete" | "controparete" | "controsoffitto";
export type Progetto = { id: string; nome: string; updated_at: string; note?: string | null };
export type RilievoVoce = { id: string; nome: string; updated_at: string; stanze: number };
export type CalcoloSalvato = {
  id: string;
  tipo: TipoCalcolo;
  nome: string;
  created_at: string;
  /** Per le lavorazioni del canvas: { parametri, riferimento: { planimetriaId, stanzaId, lato } } */
  input?: { riferimento?: { planimetriaId?: string; stanzaId?: string; lato?: number; ingombroMm?: number; colore?: string } } | null;
  risultato: { riepilogo?: string; voci?: { nome: string; quantita: number; unita: string }[] };
};

export const NOME_TIPO: Record<TipoCalcolo, string> = {
  parete: "Parete",
  controparete: "Controparete",
  controsoffitto: "Controsoffitto",
};

// Messaggio chiaro se la migrazione del database non è ancora stata applicata
function errore(e: { message: string; code?: string }): Error {
  if (e.code === "42P01" || e.code === "PGRST205" || /progetto_id|schema cache|does not exist/i.test(e.message)) {
    return new Error("Il database non è ancora aggiornato per i progetti (manca la migrazione).");
  }
  return new Error(e.message);
}

function contaStanze(dati: unknown): number {
  const s = (dati as { stanze?: unknown } | null)?.stanze;
  return Array.isArray(s) ? s.length : 0;
}

export async function elencaContenitori(): Promise<(Progetto & { rilievi: number; calcoli: number })[]> {
  const sb = createClient();
  const [p, r, c] = await Promise.all([
    sb.from("progetti").select("id, nome, updated_at").order("updated_at", { ascending: false }),
    sb.from("progetti_rilievo").select("progetto_id").not("progetto_id", "is", null),
    sb.from("calcoli_progetto").select("progetto_id"),
  ]);
  if (p.error) throw errore(p.error);
  if (r.error) throw errore(r.error);
  if (c.error) throw errore(c.error);
  const conta = (righe: { progetto_id: string }[] | null, id: string) => (righe ?? []).filter((x) => x.progetto_id === id).length;
  return (p.data ?? []).map((x) => ({
    id: x.id as string,
    nome: x.nome as string,
    updated_at: x.updated_at as string,
    rilievi: conta(r.data as { progetto_id: string }[], x.id as string),
    calcoli: conta(c.data as { progetto_id: string }[], x.id as string),
  }));
}

export async function creaContenitore(nome: string, note?: string): Promise<string> {
  // "note" va inviata solo se compilata: così funziona anche prima della migrazione che aggiunge la colonna
  const riga: { nome: string; note?: string } = { nome };
  if (note && note.trim()) riga.note = note.trim();
  const { data, error } = await createClient().from("progetti").insert(riga).select("id").single();
  if (error) throw errore(error);
  return data.id as string;
}

export async function rinominaContenitore(id: string, nome: string): Promise<void> {
  const { error } = await createClient().from("progetti").update({ nome }).eq("id", id);
  if (error) throw errore(error);
}

// Elimina solo il contenitore: i rilievi restano (tornano "non assegnati"), i calcoli salvati vengono eliminati
export async function eliminaContenitore(id: string): Promise<void> {
  const { error } = await createClient().from("progetti").delete().eq("id", id);
  if (error) throw errore(error);
}

export async function leggiContenitore(id: string): Promise<Progetto | null> {
  const sb = createClient();
  const conNote = await sb.from("progetti").select("id, nome, updated_at, note").eq("id", id).maybeSingle();
  if (!conNote.error) return conNote.data as Progetto | null;
  // Colonna "note" non ancora creata: si legge senza
  const { data, error } = await sb.from("progetti").select("id, nome, updated_at").eq("id", id).maybeSingle();
  if (error) throw errore(error);
  return data as Progetto | null;
}

// Elimina DEFINITIVAMENTE una planimetria (e le sue stanze)
export async function eliminaPlanimetria(id: string): Promise<void> {
  const { error } = await createClient().from("progetti_rilievo").delete().eq("id", id);
  if (error) throw errore(error);
}

type RigaRilievo = { id: string; nome: string; updated_at: string; dati: unknown };
const aVoce = (r: RigaRilievo): RilievoVoce => ({ id: r.id, nome: r.nome, updated_at: r.updated_at, stanze: contaStanze(r.dati) });

export async function rilieviDelProgetto(id: string): Promise<RilievoVoce[]> {
  const { data, error } = await createClient()
    .from("progetti_rilievo")
    .select("id, nome, updated_at, dati")
    .eq("progetto_id", id)
    .order("updated_at", { ascending: false });
  if (error) throw errore(error);
  return ((data ?? []) as RigaRilievo[]).map(aVoce);
}

// Rilievi già salvati prima dei progetti (es. "Prova", "Atm"): nessun progetto assegnato
export async function rilieviNonAssegnati(): Promise<RilievoVoce[]> {
  const { data, error } = await createClient()
    .from("progetti_rilievo")
    .select("id, nome, updated_at, dati")
    .is("progetto_id", null)
    .order("updated_at", { ascending: false });
  if (error) throw errore(error);
  return ((data ?? []) as RigaRilievo[]).map(aVoce);
}

export async function assegnaRilievo(rilievoId: string, progettoId: string | null): Promise<void> {
  const { error } = await createClient().from("progetti_rilievo").update({ progetto_id: progettoId }).eq("id", rilievoId);
  if (error) throw errore(error);
}

export async function creaRilievoNelProgetto(progettoId: string, nome: string): Promise<string> {
  const { data, error } = await createClient()
    .from("progetti_rilievo")
    .insert({ nome, dati: progettoVuoto(), progetto_id: progettoId })
    .select("id")
    .single();
  if (error) throw errore(error);
  return data.id as string;
}

export async function calcoliDelProgetto(id: string): Promise<CalcoloSalvato[]> {
  const { data, error } = await createClient()
    .from("calcoli_progetto")
    .select("id, tipo, nome, created_at, input, risultato")
    .eq("progetto_id", id)
    .order("created_at", { ascending: false });
  if (error) throw errore(error);
  return (data ?? []) as CalcoloSalvato[];
}

export async function salvaCalcolo(
  progettoId: string,
  tipo: TipoCalcolo,
  nome: string,
  input: unknown,
  risultato: unknown,
): Promise<void> {
  const { error } = await createClient().from("calcoli_progetto").insert({ progetto_id: progettoId, tipo, nome, input, risultato });
  if (error) throw errore(error);
}

export async function eliminaCalcolo(id: string): Promise<void> {
  const { error } = await createClient().from("calcoli_progetto").delete().eq("id", id);
  if (error) throw errore(error);
}
