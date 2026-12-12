"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  creaProgetto,
  elencaProgetti,
  eliminaProgetto,
  leggiRilievoLocale,
  rinominaProgetto,
  type VocePrg,
} from "@/lib/mappatura/progetti-online";
import { CHIAVE_SALVATAGGIO, type Progetto } from "@/lib/mappatura/progetto";

// Elenco dei progetti di rilievo (una planimetria = un progetto), salvati online
export default function ElencoProgetti() {
  const router = useRouter();
  const [voci, setVoci] = useState<VocePrg[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [occupato, setOccupato] = useState(false);
  const [rinomina, setRinomina] = useState<{ id: string; nome: string } | null>(null);
  const [elimina, setElimina] = useState<string | null>(null);
  const [locale, setLocale] = useState<Progetto | null>(null);

  const ricarica = useCallback(async () => {
    try {
      setVoci(await elencaProgetti());
      setErrore(null);
    } catch (e) {
      setErrore(`Non riesco a leggere le planimetrie: ${(e as Error).message}`);
      setVoci([]);
    }
  }, []);

  useEffect(() => {
    ricarica();
    setLocale(leggiRilievoLocale(CHIAVE_SALVATAGGIO));
  }, [ricarica]);

  async function crea() {
    setOccupato(true);
    try {
      const id = await creaProgetto(nome.trim() || "Nuova planimetria");
      router.push(`/mappatura-stanza/${id}`);
    } catch (e) {
      setErrore(`Non riesco a creare la planimetria: ${(e as Error).message}`);
      setOccupato(false);
    }
  }

  // Porta il rilievo salvato finora sul dispositivo dentro un progetto online.
  // La copia locale NON viene cancellata (resta come ulteriore sicurezza).
  async function importaLocale() {
    if (!locale) return;
    setOccupato(true);
    try {
      const id = await creaProgetto("Rilievo importato dal dispositivo", locale);
      router.push(`/mappatura-stanza/${id}`);
    } catch (e) {
      setErrore(`Importazione non riuscita: ${(e as Error).message}`);
      setOccupato(false);
    }
  }

  async function salvaNome() {
    if (!rinomina) return;
    try {
      await rinominaProgetto(rinomina.id, rinomina.nome.trim() || "Senza nome");
      setRinomina(null);
      await ricarica();
    } catch (e) {
      setErrore(`Non riesco a rinominare: ${(e as Error).message}`);
    }
  }

  async function conferma(id: string) {
    try {
      await eliminaProgetto(id);
      setElimina(null);
      await ricarica();
    } catch (e) {
      setErrore(`Non riesco a eliminare: ${(e as Error).message}`);
    }
  }

  const data = (iso: string) =>
    new Date(iso).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <h1>Planimetrie</h1>
      <p className="muted">
        Ogni rilievo è una planimetria, salvata online: lo ritrovi uguale dal computer e dal telefono con lo stesso accesso.
      </p>

      {errore && <p className="error" style={{ marginBottom: "1rem" }}>{errore}</p>}

      {locale && (
        <div className="card stack" style={{ marginBottom: "1rem" }}>
          <h2>Rilievo trovato su questo dispositivo</h2>
          <p className="muted small" style={{ margin: 0 }}>
            C&apos;è un rilievo con {locale.stanze.length} {locale.stanze.length === 1 ? "stanza" : "stanze"} salvato solo qui.
            Puoi portarlo online in una nuova planimetria: la copia sul dispositivo non viene cancellata.
          </p>
          <button type="button" disabled={occupato} onClick={importaLocale}>
            Importa come planimetria online
          </button>
        </div>
      )}

      <div className="card stack">
        <h2>Nuova planimetria</h2>
        <label>
          Nome (es. Piano terra)
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nuova planimetria" />
        </label>
        <button type="button" disabled={occupato} onClick={crea}>
          Crea planimetria
        </button>
      </div>

      <div className="stack" style={{ marginTop: "1rem" }}>
        {voci === null && <p className="muted">Carico le planimetrie…</p>}
        {voci?.length === 0 && !errore && <p className="muted">Nessuna planimetria ancora: creane una qui sopra.</p>}
        {voci?.map((v) => (
          <div key={v.id} className="card stack">
            {rinomina?.id === v.id ? (
              <div className="riga-lato">
                <input
                  style={{ flex: 1 }}
                  value={rinomina.nome}
                  onChange={(e) => setRinomina({ id: v.id, nome: e.target.value })}
                  autoFocus
                />
                <button type="button" className="piccolo" onClick={salvaNome}>Salva</button>
                <button type="button" className="secondary piccolo" onClick={() => setRinomina(null)}>Annulla</button>
              </div>
            ) : (
              <div className="riga-lato" style={{ alignItems: "center" }}>
                <Link href={`/mappatura-stanza/${v.id}`} style={{ flex: 1 }}>
                  <strong>{v.nome}</strong>
                  <br />
                  <span className="muted small">
                    {v.stanze} {v.stanze === 1 ? "stanza" : "stanze"} · aggiornato {data(v.updated_at)}
                  </span>
                </Link>
                <button type="button" className="secondary piccolo" onClick={() => setRinomina({ id: v.id, nome: v.nome })}>
                  Rinomina
                </button>
                {elimina === v.id ? (
                  <>
                    <button type="button" className="piccolo" onClick={() => conferma(v.id)}>Sì, elimina</button>
                    <button type="button" className="secondary piccolo" onClick={() => setElimina(null)}>No</button>
                  </>
                ) : (
                  <button type="button" className="secondary piccolo" onClick={() => setElimina(v.id)}>Elimina</button>
                )}
              </div>
            )}
            {elimina === v.id && (
              <p className="error small" style={{ margin: 0 }}>Eliminare «{v.nome}» con tutte le sue stanze? Non si può annullare.</p>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
