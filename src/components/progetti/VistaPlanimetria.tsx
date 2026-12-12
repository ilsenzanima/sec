"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import EditorPianta, { type SelEditor } from "@/components/mappatura/EditorPianta";
import { distanza, fmtMetri, impostaUnita, unitaAttuale, type Unita } from "@/lib/mappatura/geometria";
import { altezzaBase, altezzeAngoliDi, puntiMondo, type Progetto } from "@/lib/mappatura/progetto";
import { caricaProgetto } from "@/lib/mappatura/progetti-online";

const nulla = () => {};

// Vista «Calcolo materiali» di una planimetria: è lo STESSO canvas dell'editor (muri, numeri stanze, quote, zoom e pan,
// etichette che cambiano con lo zoom) ma in SOLA LETTURA: le misure rilevate sono fisse e nulla si può spostare o modificare.
// Si tocca un muro e compare la barra con le azioni possibili. Per ora c'è «+ Controparete»;
// le fasi successive (segnare pareti, soffitti...) si aggiungono qui dentro, in `azioniMuro`, senza toccare l'editor.
export default function VistaPlanimetria({ progettoId, planimetriaId }: { progettoId: string; planimetriaId: string }) {
  const [dati, setDati] = useState<{ nome: string; prog: Progetto } | null | undefined>(undefined);
  const [errore, setErrore] = useState<string | null>(null);
  const [unita, setUnita] = useState<Unita>(() => unitaAttuale());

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
    function Azioni(sel: SelEditor) {
      if (!prog || !sel || sel.t !== "lato") {
        return <span className="ed-chip"><span>Tocca un muro</span><small>per vedere le azioni</small></span>;
      }
      const stanza = prog.stanze.find((s) => s.id === sel.s);
      if (!stanza) return null;
      const pm = puntiMondo(stanza);
      const lungh = distanza(pm[sel.i], pm[(sel.i + 1) % pm.length]);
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
          <Link href={`/lastre/controparete?${q.toString()}`} className="ed-ib ed-ib-lab" style={{ background: "var(--accento)", color: "#fff", textDecoration: "none" }}>
            + Controparete
          </Link>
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

  return (
    <EditorPianta
      prog={prog}
      lettura={{
        titolo: dati.nome,
        indietro: `/progetti/${progettoId}`,
        modifica: `/mappatura-stanza/${planimetriaId}`,
        azioni: azioniMuro,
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
  );
}
