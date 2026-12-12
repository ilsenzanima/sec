"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  NOME_TIPO,
  assegnaRilievo,
  calcoliDelProgetto,
  creaRilievoNelProgetto,
  eliminaCalcolo,
  leggiContenitore,
  rilieviDelProgetto,
  rilieviNonAssegnati,
  type CalcoloSalvato,
  type Progetto,
  type RilievoVoce,
} from "@/lib/progetti";

const data = (iso: string) =>
  new Date(iso).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Dentro un progetto: rilievi delle stanze e calcoli collegati
export default function DettaglioProgetto({ id }: { id: string }) {
  const router = useRouter();
  const [progetto, setProgetto] = useState<Progetto | null | undefined>(undefined);
  const [rilievi, setRilievi] = useState<RilievoVoce[]>([]);
  const [liberi, setLiberi] = useState<RilievoVoce[]>([]);
  const [calcoli, setCalcoli] = useState<CalcoloSalvato[]>([]);
  const [errore, setErrore] = useState<string | null>(null);
  const [scelto, setScelto] = useState("");
  const [aperto, setAperto] = useState<string | null>(null);
  const [occupato, setOccupato] = useState(false);

  const ricarica = useCallback(async () => {
    try {
      const p = await leggiContenitore(id);
      setProgetto(p);
      if (!p) return;
      const [r, l, c] = await Promise.all([rilieviDelProgetto(id), rilieviNonAssegnati(), calcoliDelProgetto(id)]);
      setRilievi(r);
      setLiberi(l);
      setCalcoli(c);
      setErrore(null);
    } catch (e) {
      setErrore((e as Error).message);
      setProgetto((x) => x ?? null);
    }
  }, [id]);
  useEffect(() => {
    ricarica();
  }, [ricarica]);

  async function nuovoRilievo() {
    setOccupato(true);
    try {
      const rid = await creaRilievoNelProgetto(id, `Planimetria ${rilievi.length + 1}`);
      router.push(`/mappatura-stanza/${rid}`);
    } catch (e) {
      setErrore((e as Error).message);
      setOccupato(false);
    }
  }

  async function sposta(rid: string, verso: string | null) {
    try {
      await assegnaRilievo(rid, verso);
      setScelto("");
      await ricarica();
    } catch (e) {
      setErrore((e as Error).message);
    }
  }

  async function togliCalcolo(cid: string) {
    try {
      await eliminaCalcolo(cid);
      await ricarica();
    } catch (e) {
      setErrore((e as Error).message);
    }
  }

  if (progetto === undefined) return <p className="muted">Carico il progetto…</p>;
  if (progetto === null)
    return (
      <>
        {errore && <p className="error">{errore}</p>}
        <p className="muted">Progetto non trovato.</p>
        <Link href="/progetti">← Tutti i progetti</Link>
      </>
    );

  return (
    <>
      <p className="small" style={{ margin: 0 }}><Link href="/progetti">← Tutti i progetti</Link></p>
      <h1>{progetto.nome}</h1>
      {errore && <p className="error" style={{ marginBottom: "1rem" }}>{errore}</p>}

      <div className="card stack">
        <h2>Planimetrie</h2>
        {rilievi.length === 0 && <p className="muted" style={{ margin: 0 }}>Nessuna planimetria in questo progetto.</p>}
        {rilievi.map((r) => (
          <div key={r.id} className="riga-lato" style={{ alignItems: "center" }}>
            <Link href={`/progetti/${id}/planimetria/${r.id}`} style={{ flex: 1 }}>
              <strong>{r.nome}</strong>
              <br />
              <span className="muted small">{r.stanze} {r.stanze === 1 ? "stanza" : "stanze"} · aggiornato {data(r.updated_at)}</span>
            </Link>
            <button type="button" className="secondary piccolo" onClick={() => sposta(r.id, null)}>Togli dal progetto</button>
          </div>
        ))}
        <button type="button" disabled={occupato} onClick={nuovoRilievo}>Nuova planimetria in questo progetto</button>
        {liberi.length > 0 && (
          <div className="riga-lato">
            <label>
              Aggiungi una planimetria già salvata
              <select value={scelto} onChange={(e) => setScelto(e.target.value)}>
                <option value="">Scegli…</option>
                {liberi.map((l) => (
                  <option key={l.id} value={l.id}>{l.nome} ({l.stanze} {l.stanze === 1 ? "stanza" : "stanze"})</option>
                ))}
              </select>
            </label>
            <button type="button" className="piccolo" disabled={!scelto} onClick={() => sposta(scelto, id)}>Aggiungi</button>
          </div>
        )}
      </div>

      <div className="card stack" style={{ marginTop: "1rem" }}>
        <h2>Calcoli</h2>
        {calcoli.length === 0 && <p className="muted" style={{ margin: 0 }}>Nessun calcolo salvato. Fai un calcolo e salvalo in questo progetto.</p>}
        {calcoli.map((c) => (
          <div key={c.id} className="stack">
            <div className="riga-lato" style={{ alignItems: "center" }}>
              <button type="button" className="secondary piccolo" style={{ flex: 1, textAlign: "left" }} onClick={() => setAperto(aperto === c.id ? null : c.id)}>
                <strong>{c.nome}</strong> · {NOME_TIPO[c.tipo]} · {data(c.created_at)}
              </button>
              <button type="button" className="secondary piccolo" onClick={() => togliCalcolo(c.id)}>Elimina</button>
            </div>
            {aperto === c.id && (
              <div className="muted small">
                {c.risultato.riepilogo && <p style={{ margin: "0 0 .5rem" }}>{c.risultato.riepilogo}</p>}
                <table className="risultati">
                  <tbody>
                    {(c.risultato.voci ?? []).map((v, i) => (
                      <tr key={i}><td>{v.nome}</td><td className="nowrap">{v.quantita} {v.unita}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
        <div className="riga-lato">
          {(["parete", "controparete", "controsoffitto"] as const).map((t) => (
            <Link key={t} href={`/lastre/${t}?progetto=${id}`} className="secondary" style={{ padding: ".6rem .75rem", borderRadius: 12, background: "var(--surf2)" }}>
              + {NOME_TIPO[t]}
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
