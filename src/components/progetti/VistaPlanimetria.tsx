"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import EditorPianta, { type AreaNetta, type MisureNette, type SelEditor } from "@/components/mappatura/EditorPianta";
import { distanza, fmtMetri, impostaUnita, unitaAttuale, type Unita } from "@/lib/mappatura/geometria";
import { altezzaBase, altezzeAngoliDi, puntiMondo, type Progetto } from "@/lib/mappatura/progetto";
import { caricaProgetto } from "@/lib/mappatura/progetti-online";
import { calcoliDelProgetto, eliminaCalcolo, NOME_TIPO, type CalcoloSalvato } from "@/lib/progetti";
import { sommaVoci } from "@/lib/calcoli/resoconto";
import CalcolatoreParete from "@/components/calcolatori/CalcolatoreParete";
import CalcolatoreControsoffitto from "@/components/calcolatori/CalcolatoreControsoffitto";
import { misureValide } from "@/lib/calcoli/iniziale";

const nulla = () => {};

// Vista «Calcolo materiali» di una planimetria: è lo STESSO canvas dell'editor (muri, numeri stanze, quote, zoom e pan,
// etichette che cambiano con lo zoom) ma in SOLA LETTURA: le misure rilevate sono fisse e nulla si può spostare o modificare.
// Si tocca un muro e compare la barra con le azioni possibili. Per ora c'è «+ Controparete»;
// le fasi successive (segnare pareti, soffitti...) si aggiungono qui dentro, in `azioniMuro`, senza toccare l'editor.
export default function VistaPlanimetria({ progettoId, planimetriaId }: { progettoId: string; planimetriaId: string }) {
  const [dati, setDati] = useState<{ nome: string; prog: Progetto } | null | undefined>(undefined);
  const [errore, setErrore] = useState<string | null>(null);
  const [unita, setUnita] = useState<Unita>(() => unitaAttuale());
  // Lavorazioni di QUESTA planimetria (salvate nel progetto) e pannello in basso
  const [lavorazioni, setLavorazioni] = useState<CalcoloSalvato[]>([]);
  const [pannello, setPannello] = useState<
    | null
    | { tipo: "calcolo"; misure: Record<string, string>; stanzaId: string; lato: number }
    | { tipo: "soffitto"; misure: Record<string, string>; stanzaId: string; nota: string }
    | { tipo: "elenco" }
  >(null);
  const [erroreLav, setErroreLav] = useState<string | null>(null);

  const ricaricaLavorazioni = useCallback(() => {
    calcoliDelProgetto(progettoId)
      .then((l) => setLavorazioni(l.filter((c) => c.input?.riferimento?.planimetriaId === planimetriaId)))
      .catch((e) => setErroreLav((e as Error).message));
  }, [progettoId, planimetriaId]);
  useEffect(ricaricaLavorazioni, [ricaricaLavorazioni]);

  useEffect(() => {
    caricaProgetto(planimetriaId)
      .then((r) => setDati(r ? { nome: r.nome, prog: r.dati } : null))
      .catch((e) => {
        setErrore((e as Error).message);
        setDati(null);
      });
  }, [planimetriaId]);

  const prog = dati?.prog;

  // Barra azioni per il muro scelto: misure del muro, altezza della stanza e porte/finestre di quel muro
  const azioniMuro = useMemo(() => {
    function Azioni(sel: SelEditor, misure: MisureNette, areaNetta: AreaNetta) {
      if (prog && sel?.t === "stanza") {
        // Controsoffitto sull'area NETTA: stanza meno le fasce delle contropareti (rettangolo equivalente: stessa area, stessa larghezza)
        const st = prog.stanze.find((s) => s.id === sel.s);
        const netta = st ? areaNetta(st.id) : null;
        if (!st || !netta) return null;
        const xs = netta.poligono.map((p) => p.x);
        const larg = Math.max(...xs) - Math.min(...xs);
        const lung = larg > 0 ? netta.areaM2 / larg : 0;
        const nota = `Area netta ${netta.areaM2.toFixed(2).replace(".", ",")} m² (stanza meno le contropareti), calcolata come rettangolo equivalente ${larg.toFixed(2).replace(".", ",")} × ${lung.toFixed(2).replace(".", ",")} m.`;
        return (
          <>
            <span className="ed-chip">
              <span>{st.nome.trim() || "Stanza"}</span>
              <small>soffitto netto {netta.areaM2.toFixed(2).replace(".", ",")} m²</small>
            </span>
            <button
              type="button"
              className="ed-ib ed-ib-lab"
              style={{ background: "var(--accento)", color: "#fff" }}
              disabled={!(larg > 0.1 && lung > 0.1)}
              onClick={() => setPannello({ tipo: "soffitto", misure: { progetto: progettoId, larghezza: larg.toFixed(2), lunghezza: lung.toFixed(2) }, stanzaId: st.id, nota })}
            >
              + Controsoffitto
            </button>
          </>
        );
      }
      if (!prog || !sel || sel.t !== "lato") {
        return <span className="ed-chip"><span>Tocca un muro o una stanza</span><small>per vedere le azioni</small></span>;
      }
      const stanza = prog.stanze.find((s) => s.id === sel.s);
      if (!stanza) return null;
      const pm = puntiMondo(stanza);
      // lunghezza NETTA: tra le facce dei muri vicini e delle contropareti già inserite (non la linea dei punti)
      const netta = misure(sel.s, sel.i).lungM;
      const lungh = netta > 0.05 ? netta : distanza(pm[sel.i], pm[(sel.i + 1) % pm.length]);
      // Altezze ai due estremi del muro (possono essere diverse: soffitto inclinato)
      const angoli = altezzeAngoliDi(stanza);
      const altezza = angoli[sel.i] ?? altezzaBase(stanza);
      const altezzaFine = angoli[(sel.i + 1) % pm.length] ?? altezza;
      const ap = stanza.aperture
        .filter((a) => a.lato === sel.i && (a.tipo === "porta" || a.tipo === "finestra") && a.larghezza > 0)
        .map((a) => `${a.tipo}:${a.larghezza.toFixed(2)}:${(a.altezza ?? (a.tipo === "porta" ? 2.1 : 1.2)).toFixed(2)}:${(a.davanzale ?? 0.9).toFixed(2)}`);
      const q = new URLSearchParams({ progetto: progettoId, larghezza: lungh.toFixed(2) });
      if (altezza > 0) q.set("altezza", altezza.toFixed(2));
      if (altezzaFine > 0 && Math.abs(altezzaFine - altezza) > 0.004) q.set("altezzaFine", altezzaFine.toFixed(2));
      if (ap.length) q.set("aperture", ap.join("|"));
      return (
        <>
          <span className="ed-chip">
            <span>{stanza.nome.trim() || "Stanza"} · muro {sel.i + 1}</span>
            <small>{fmtMetri(lungh)}{altezza > 0 ? ` × ${fmtMetri(altezza)}${altezzaFine > 0 && Math.abs(altezzaFine - altezza) > 0.004 ? ` → ${fmtMetri(altezzaFine)}` : ""}` : ""}{ap.length ? ` · ${ap.length} ${ap.length === 1 ? "apertura" : "aperture"}` : ""}</small>
          </span>
          <button
            type="button"
            className="ed-ib ed-ib-lab"
            style={{ background: "var(--accento)", color: "#fff" }}
            onClick={() => setPannello({ tipo: "calcolo", misure: Object.fromEntries(q.entries()), stanzaId: stanza.id, lato: sel.i })}
          >
            + Controparete
          </button>
        </>
      );
    }
    return Azioni;
  }, [prog, progettoId]);

  if (dati === undefined) return <p className="muted">Carico la planimetria…</p>;
  if (!dati || !prog)
    return (
      <>
        {errore && <p className="error">{errore}</p>}
        <p className="muted">Planimetria non trovata.</p>
        <Link href={`/progetti/${progettoId}`}>← Torna al progetto</Link>
      </>
    );

  const resoconto = sommaVoci(lavorazioni.map((l) => l.risultato.voci ?? []));

  return (
    <>
    <EditorPianta
      prog={prog}
      lettura={{
        titolo: dati.nome,
        indietro: `/progetti/${progettoId}`,
        modifica: `/mappatura-stanza/${planimetriaId}`,
        azioni: azioniMuro,
        // ogni lavorazione con muro di riferimento si vede sul disegno con il suo ingombro e il suo colore
        // dalla più vecchia (priorità 0): agli incroci vince lei, la più nuova si accorcia
        sovrapposizioni: [...lavorazioni]
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .flatMap((l, k) => {
            const r = l.input?.riferimento;
            if (!r?.stanzaId || typeof r.lato !== "number" || !r.ingombroMm) return [];
            return [{ id: l.id, stanzaId: r.stanzaId, lato: r.lato, spessoreM: r.ingombroMm / 1000, colore: r.colore ?? "#f59e0b", priorita: k }];
          }),
      }}
      // in sola lettura niente di quanto segue viene mai usato: sono segnaposto
      onApplica={nulla}
      onInizio={nulla}
      onSeleziona={nulla}
      annulla={nulla}
      ripeti={nulla}
      puoAnnullare={false}
      puoRipetere={false}
      stato="salvato"
      unita={unita}
      onUnita={(u) => {
        impostaUnita(u);
        setUnita(u);
      }}
      onRileva={nulla}
      onCompletaLato={nulla}
      renderPannello={() => null}
    />
    <div className="lav-barra">
      <button type="button" onClick={() => setPannello({ tipo: "elenco" })}>
        Lavorazioni ({lavorazioni.length})
      </button>
    </div>
    {pannello && (
      <div className="lav-pannello" role="dialog" aria-label={pannello.tipo === "calcolo" ? "Calcolo controparete" : pannello.tipo === "soffitto" ? "Calcolo controsoffitto" : "Lavorazioni"}>
        <div className="testata">
          <strong>{pannello.tipo === "calcolo" ? "Controparete sul muro scelto" : pannello.tipo === "soffitto" ? "Controsoffitto della stanza" : "Lavorazioni e resoconto"}</strong>
          <button type="button" onClick={() => setPannello(null)}>Chiudi</button>
        </div>
        {erroreLav && <p className="error">{erroreLav}</p>}
        {pannello.tipo === "calcolo" ? (
          <CalcolatoreParete
            key={`${pannello.stanzaId}-${pannello.lato}`}
            tipo="controparete"
            progettoId={progettoId}
            iniziale={misureValide(pannello.misure)}
            incorporato={{
              riferimento: { planimetriaId, stanzaId: pannello.stanzaId, lato: pannello.lato },
              onAggiunta: () => {
                ricaricaLavorazioni();
                setPannello({ tipo: "elenco" });
              },
            }}
          />
        ) : pannello.tipo === "soffitto" ? (
          <>
            <p className="muted small">{pannello.nota}</p>
            <CalcolatoreControsoffitto
              key={`soffitto-${pannello.stanzaId}`}
              progettoId={progettoId}
              iniziale={misureValide(pannello.misure)}
              incorporato={{
                riferimento: { planimetriaId, stanzaId: pannello.stanzaId },
                onAggiunta: () => {
                  ricaricaLavorazioni();
                  setPannello({ tipo: "elenco" });
                },
              }}
            />
          </>
        ) : (
          <div className="stack">
            {lavorazioni.length === 0 && <p className="muted">Nessuna lavorazione: tocca un muro per «+ Controparete» o una stanza per «+ Controsoffitto».</p>}
            {lavorazioni.map((l) => (
              <div key={l.id} className="card stack">
                <div className="testata">
                  <span>
                    <strong>{l.nome}</strong>
                    <br />
                    <small className="muted">{NOME_TIPO[l.tipo]}</small>
                  </span>
                  <button
                    type="button"
                    onClick={() => eliminaCalcolo(l.id).then(ricaricaLavorazioni).catch((e) => setErroreLav((e as Error).message))}
                  >
                    Elimina
                  </button>
                </div>
                <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                  {(l.risultato.voci ?? []).map((v, i) => (
                    <li key={i}>{v.nome}: {v.quantita} {v.unita}</li>
                  ))}
                </ul>
              </div>
            ))}
            {resoconto.length > 0 && (
              <div className="card stack">
                <strong>Resoconto complessivo</strong>
                <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                  {resoconto.map((v, i) => (
                    <li key={i}>{v.nome}: {v.quantita} {v.unita}</li>
                  ))}
                </ul>
                <small className="muted">Somma delle quantità di ogni lavorazione (già arrotondate): il totale può essere un poco prudente.</small>
              </div>
            )}
          </div>
        )}
      </div>
    )}
    </>
  );
}
