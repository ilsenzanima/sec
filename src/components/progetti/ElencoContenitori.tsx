"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { creaContenitore, elencaContenitori, eliminaContenitore, rinominaContenitore } from "@/lib/progetti";

type Voce = Awaited<ReturnType<typeof elencaContenitori>>[number];

// Elenco dei progetti (es. "Casa Rossi"): ognuno contiene rilievi e calcoli
export default function ElencoContenitori() {
  const router = useRouter();
  const [voci, setVoci] = useState<Voce[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [occupato, setOccupato] = useState(false);
  const [rinomina, setRinomina] = useState<{ id: string; nome: string } | null>(null);
  const [elimina, setElimina] = useState<string | null>(null);

  const ricarica = useCallback(async () => {
    try {
      setVoci(await elencaContenitori());
      setErrore(null);
    } catch (e) {
      setErrore((e as Error).message);
      setVoci([]);
    }
  }, []);
  useEffect(() => {
    ricarica();
  }, [ricarica]);

  async function crea() {
    setOccupato(true);
    try {
      const id = await creaContenitore(nome.trim() || "Nuovo progetto");
      router.push(`/progetti/${id}`);
    } catch (e) {
      setErrore((e as Error).message);
      setOccupato(false);
    }
  }

  async function salvaNome() {
    if (!rinomina) return;
    try {
      await rinominaContenitore(rinomina.id, rinomina.nome.trim() || "Senza nome");
      setRinomina(null);
      await ricarica();
    } catch (e) {
      setErrore((e as Error).message);
    }
  }

  async function conferma(id: string) {
    try {
      await eliminaContenitore(id);
      setElimina(null);
      await ricarica();
    } catch (e) {
      setErrore((e as Error).message);
    }
  }

  const data = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });

  return (
    <>
      <h1>Progetti</h1>
      <p className="muted">Un progetto (per esempio «Casa Rossi») raccoglie le planimetrie (anche più di una) e i calcoli di cartongesso.</p>

      {errore && <p className="error" style={{ marginBottom: "1rem" }}>{errore}</p>}

      <div className="card stack">
        <h2>Nuovo progetto</h2>
        <label>
          Nome (es. Casa Rossi)
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nuovo progetto" />
        </label>
        <button type="button" disabled={occupato} onClick={crea}>Crea progetto</button>
      </div>

      <div className="stack" style={{ marginTop: "1rem" }}>
        {voci === null && <p className="muted">Carico i progetti…</p>}
        {voci?.length === 0 && !errore && <p className="muted">Nessun progetto ancora: creane uno qui sopra.</p>}
        {voci?.map((v) => (
          <div key={v.id} className="card stack">
            {rinomina?.id === v.id ? (
              <div className="riga-lato">
                <input style={{ flex: 1 }} value={rinomina.nome} onChange={(e) => setRinomina({ id: v.id, nome: e.target.value })} autoFocus />
                <button type="button" className="piccolo" onClick={salvaNome}>Salva</button>
                <button type="button" className="secondary piccolo" onClick={() => setRinomina(null)}>Annulla</button>
              </div>
            ) : (
              <div className="riga-lato" style={{ alignItems: "center" }}>
                <Link href={`/progetti/${v.id}`} style={{ flex: 1 }}>
                  <strong>{v.nome}</strong>
                  <br />
                  <span className="muted small">
                    {v.rilievi} {v.rilievi === 1 ? "planimetria" : "planimetrie"} · {v.calcoli} {v.calcoli === 1 ? "calcolo" : "calcoli"} · aggiornato {data(v.updated_at)}
                  </span>
                </Link>
                <button type="button" className="secondary piccolo" onClick={() => setRinomina({ id: v.id, nome: v.nome })}>Rinomina</button>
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
              <p className="error small" style={{ margin: 0 }}>
                Eliminare «{v.nome}»? Le planimetrie NON vengono cancellate (tornano «non assegnate»); i calcoli salvati nel progetto sì.
              </p>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
