"use client";

import { useMemo, useState } from "react";
import {
  PARAMETRI_DEFAULT,
  calcolaParete,
  validaParametri,
  type ParametriParete,
} from "@/lib/calcoli/parete";

// Un campo numerico: lo teniamo come testo per poter scrivere liberamente (anche la virgola)
type Campo = {
  chiave: keyof ParametriParete;
  etichetta: string;
  unita: string;
  aiuto?: string;
};

const campiBase: Campo[] = [
  { chiave: "altezza", etichetta: "Altezza parete", unita: "m" },
  { chiave: "larghezza", etichetta: "Larghezza parete", unita: "m" },
];

const campiAvanzati: Campo[] = [
  {
    chiave: "passoMontantiCm",
    etichetta: "Passo dei montanti",
    unita: "cm",
    aiuto: "Distanza tra un montante e il successivo. Il manuale Knauf indica 60, 40 o 30 cm.",
  },
  {
    chiave: "superficieLastraMq",
    etichetta: "Superficie di una lastra",
    unita: "mq",
    aiuto: "Base per altezza della lastra. 3 mq corrisponde ad esempio a 1,20 x 2,50 m.",
  },
  {
    chiave: "stratiPerLato",
    etichetta: "Strati di lastre per lato",
    unita: "n.",
    aiuto: "1 = lastra semplice, 2 = doppia lastra su ogni lato.",
  },
  {
    chiave: "sfridoPercentuale",
    etichetta: "Sfrido (scarto)",
    unita: "%",
    aiuto: "Percentuale in più per i tagli. 0 = nessuno sfrido.",
  },
  {
    chiave: "lunghezzaBarraGuidaM",
    etichetta: "Lunghezza barra guida",
    unita: "m",
    aiuto: "Lunghezza commerciale delle guide (Knauf: 3 o 4 m).",
  },
  {
    chiave: "lunghezzaBarraMontanteM",
    etichetta: "Lunghezza barra montante",
    unita: "m",
    aiuto: "Lunghezza commerciale dei montanti (Knauf: 3, 3,5 o 4 m).",
  },
  {
    chiave: "riduzioneMontanteMm",
    etichetta: "Riduzione del montante",
    unita: "mm",
    aiuto: "Il montante si taglia più corto dell'altezza per inserirlo nelle guide (manuale Knauf: 15 mm).",
  },
  {
    chiave: "interasseVitiCm",
    etichetta: "Interasse delle viti",
    unita: "cm",
    aiuto: "Distanza tra le viti sulle lastre (manuale Knauf: 25 cm).",
  },
  {
    chiave: "interasseFissaggiGuideCm",
    etichetta: "Interasse fissaggi guide",
    unita: "cm",
    aiuto: "Distanza tra i tasselli delle guide a pavimento e soffitto (manuale Knauf: max 50 cm).",
  },
];

const aTesto = (v: number) => String(v).replace(".", ",");
const aNumero = (t: string) => Number(t.trim().replace(",", "."));
const fmt = (n: number) => n.toLocaleString("it-IT", { maximumFractionDigits: 2 });

export default function PareteCalcoloPage() {
  const [testi, setTesti] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(PARAMETRI_DEFAULT).map(([k, v]) => [k, aTesto(v as number)]),
    ),
  );
  const [lati, setLati] = useState<1 | 2>(PARAMETRI_DEFAULT.lati);

  const parametri: ParametriParete = useMemo(() => {
    const p: Record<string, number> = {};
    for (const c of [...campiBase, ...campiAvanzati]) p[c.chiave] = aNumero(testi[c.chiave] ?? "");
    return { ...(p as unknown as ParametriParete), lati };
  }, [testi, lati]);

  const errori = useMemo(() => validaParametri(parametri), [parametri]);
  const r = useMemo(() => (errori.length === 0 ? calcolaParete(parametri) : null), [errori, parametri]);

  const campo = (c: Campo) => (
    <label key={c.chiave}>
      {c.etichetta} ({c.unita})
      <input
        inputMode="decimal"
        value={testi[c.chiave]}
        onChange={(e) => setTesti({ ...testi, [c.chiave]: e.target.value })}
      />
      {c.aiuto && <span className="muted small hint">{c.aiuto}</span>}
    </label>
  );

  return (
    <>
      <h1>Parete in cartongesso</h1>
      <p className="muted">
        Inserisci altezza e larghezza: il resto ha già dei valori di partenza che puoi modificare.
      </p>

      <div className="card form-grid">
        {campiBase.map(campo)}
        <label>
          Lati rivestiti
          <select value={lati} onChange={(e) => setLati(Number(e.target.value) as 1 | 2)}>
            <option value={2}>2 lati (parete)</option>
            <option value={1}>1 lato (controparete)</option>
          </select>
        </label>
      </div>

      <details className="card" style={{ marginTop: "1rem" }}>
        <summary>Parametri modificabili</summary>
        <div className="form-grid" style={{ marginTop: "1rem" }}>
          {campiAvanzati.map(campo)}
        </div>
      </details>

      {errori.length > 0 && (
        <div className="error" style={{ marginTop: "1rem" }}>
          {errori.map((e) => (
            <div key={e}>{e}</div>
          ))}
        </div>
      )}

      {r && (
        <div className="card" style={{ marginTop: "1rem" }}>
          <h2>Risultato</h2>
          <p className="muted">Superficie della parete: {fmt(r.superficieMq)} mq</p>
          <table className="risultati">
            <thead>
              <tr>
                <th>Materiale</th>
                <th>Quantità</th>
                <th>Dettaglio</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Guide</td>
                <td>{r.guide.barre} barre</td>
                <td>{fmt(r.guide.lunghezzaTotaleM)} m in totale (base sopra + base sotto)</td>
              </tr>
              <tr>
                <td>Montanti</td>
                <td>{r.montanti.quantita} pezzi</td>
                <td>
                  ciascuno da {fmt(r.montanti.lunghezzaCadaunoM)} m, {fmt(r.montanti.lunghezzaTotaleM)} m
                  in totale (circa {r.montanti.barre} barre)
                </td>
              </tr>
              <tr>
                <td>Lastre</td>
                <td>{r.lastre.quantita} lastre</td>
                <td>{fmt(r.lastre.superficieDaCoprireMq)} mq da coprire</td>
              </tr>
              <tr>
                <td>Viti per lastre</td>
                <td>circa {r.viti.perLastre}</td>
                <td>stima</td>
              </tr>
              <tr>
                <td>Fissaggi guide</td>
                <td>circa {r.viti.fissaggiGuide}</td>
                <td>tasselli a pavimento e soffitto (stima)</td>
              </tr>
            </tbody>
          </table>
          <p className="muted small" style={{ marginTop: "1rem" }}>
            Come si calcola: guide = 2 x larghezza; montanti = larghezza / passo (arrotondato per
            eccesso) + 2, lunghi quanto l&apos;altezza meno la riduzione; lastre = superficie x lati x
            strati / superficie lastra (arrotondato per eccesso). Viti e fissaggi sono stime basate
            sugli interassi indicati nel manuale Knauf e non includono porte, finestre o sfridi.
          </p>
        </div>
      )}
    </>
  );
}
