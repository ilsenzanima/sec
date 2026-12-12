// Progetti di rilievo salvati online (tabella Supabase "progetti_rilievo").
// Ogni progetto = una planimetria; "dati" ha lo stesso formato del file .json esportato.

import { createClient } from "@/lib/supabase/client";
import { leggiProgetto, progettoVuoto, type Progetto } from "./progetto";

export type VocePrg = { id: string; nome: string; updated_at: string; stanze: number };
export type ProgettoCaricato = { id: string; nome: string; updated_at: string; dati: Progetto; progetto_id: string | null };

const TABELLA = "progetti_rilievo";

export async function elencaProgetti(): Promise<VocePrg[]> {
  const sb = createClient();
  const { data, error } = await sb
    .from(TABELLA)
    .select("id, nome, updated_at, dati")
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    nome: r.nome as string,
    updated_at: r.updated_at as string,
    stanze: Array.isArray((r.dati as Progetto | null)?.stanze) ? (r.dati as Progetto).stanze.length : 0,
  }));
}

export async function creaProgetto(nome: string, dati: Progetto = progettoVuoto()): Promise<string> {
  const sb = createClient();
  const { data, error } = await sb.from(TABELLA).insert({ nome, dati }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function rinominaProgetto(id: string, nome: string): Promise<void> {
  const sb = createClient();
  const { error } = await sb.from(TABELLA).update({ nome }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function eliminaProgetto(id: string): Promise<void> {
  const sb = createClient();
  const { error } = await sb.from(TABELLA).delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function caricaProgetto(id: string): Promise<ProgettoCaricato | null> {
  const sb = createClient();
  const { data, error } = await sb.from(TABELLA).select("id, nome, updated_at, dati, progetto_id").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  // Passa dalla lettura sicura: scarta stanze malformate
  const dati = leggiProgetto(JSON.stringify(data.dati)) ?? progettoVuoto();
  return { id: data.id as string, nome: data.nome as string, updated_at: data.updated_at as string, dati, progetto_id: (data.progetto_id as string | null) ?? null };
}

// Salva i dati. Se un altro dispositivo ha salvato nel frattempo (updated_at diverso da quello che
// conosciamo) NON sovrascrive e restituisce "conflitto".
export async function salvaDati(
  id: string,
  dati: Progetto,
  ultimoAggiornamento: string,
): Promise<{ stato: "ok"; updated_at: string } | { stato: "conflitto" }> {
  const sb = createClient();
  const { data, error } = await sb
    .from(TABELLA)
    .update({ dati })
    .eq("id", id)
    .eq("updated_at", ultimoAggiornamento)
    .select("updated_at");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) return { stato: "conflitto" };
  return { stato: "ok", updated_at: data[0].updated_at as string };
}

// Stesso formato salvato fino alla fase 1 sul dispositivo
export function leggiRilievoLocale(chiave: string): Progetto | null {
  try {
    const t = localStorage.getItem(chiave);
    const p = t ? leggiProgetto(t) : null;
    return p && (p.stanze.length > 0 || (p.linee?.length ?? 0) > 0) ? p : null;
  } catch {
    return null;
  }
}
