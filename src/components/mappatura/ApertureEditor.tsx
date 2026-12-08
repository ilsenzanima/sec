"use client";

import { useState } from "react";
import { descriviApertura, distanza, fmtMetri, sigle, type Apertura, type Punto, type TipoApertura } from "@/lib/mappatura/geometria";

const num = (v: string) => parseFloat(v.replace(",", "."));

// Aggiunge porte e finestre SU un lato (il lato non si spezza). I lati si contano dagli angoli numerati nel disegno:
// lato 1 = dall'angolo 1 all'angolo 2, e così via.
export default function ApertureEditor({
  punti,
  aperture,
  onChange,
  aperto = false,
}: {
  punti: Punto[];
  aperture: Apertura[];
  onChange: (a: Apertura[]) => void;
  aperto?: boolean;
}) {
  const n = punti.length;
  const lato = (i: number) => distanza(punti[i], punti[(i + 1) % n]);

  const [sceltoLato, setSceltoLato] = useState(0);
  const [tipo, setTipo] = useState<TipoApertura>("porta");
  const [pos, setPos] = useState("");
  const [larg, setLarg] = useState("");
  const [alt, setAlt] = useState("");
  const sig = sigle(aperture);

  const posN = num(pos);
  const largN = num(larg);
  const altN = num(alt);
  const lungh = lato(sceltoLato);
  const valida = posN >= 0 && largN > 0 && posN + largN <= lungh + 0.005;

  function aggiungi() {
    if (!valida) return;
    const id = aperture.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    onChange([
      ...aperture,
      { id, lato: sceltoLato, tipo, posizione: posN, larghezza: largN, ...(altN > 0 ? { altezza: altN } : {}) },
    ]);
    setPos("");
    setLarg("");
    setAlt("");
  }

  return (
    <details className="stack" open={aperto || undefined}>
      <summary>Porte e finestre{aperture.length ? ` (${aperture.length})` : ""}</summary>
      <div className="stack" style={{ marginTop: ".75rem" }}>
        <p className="muted small">
          Segna porte, finestre e fori di passaggio su un lato senza spezzarlo. La posizione è la distanza, in metri, dall&apos;angolo di
          inizio del lato (i numeri sono scritti vicino agli angoli nel disegno) fino al bordo della porta o finestra.
        </p>
        <div className="riga-lato">
          <label>
            Tipo
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoApertura)}>
              <option value="porta">Porta</option>
              <option value="finestra">Finestra</option>
              <option value="passaggio">Foro passaggio (senza porta)</option>
            </select>
          </label>
          <label>
            Lato
            <select value={sceltoLato} onChange={(e) => setSceltoLato(Number(e.target.value))}>
              {punti.map((_, i) => (
                <option key={i} value={i}>
                  Lato {i + 1} (angolo {i + 1} → {((i + 1) % n) + 1}, {fmtMetri(lato(i))})
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="riga-lato">
          <label>
            Distanza dall&apos;angolo (m)
            <input inputMode="decimal" value={pos} onChange={(e) => setPos(e.target.value)} placeholder="Es. 0,50" />
          </label>
          <label>
            Larghezza (m)
            <input inputMode="decimal" value={larg} onChange={(e) => setLarg(e.target.value)} placeholder="Es. 0,90" />
          </label>
          <label>
            Altezza (m, facoltativa)
            <input inputMode="decimal" value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="Es. 2,10" />
          </label>
        </div>
        {pos !== "" && larg !== "" && !valida && (
          <p className="error">L&apos;apertura deve stare dentro il lato (lungo {fmtMetri(lungh)}): controlla distanza e larghezza.</p>
        )}
        <button type="button" onClick={aggiungi} disabled={!valida}>
          Aggiungi {tipo === "porta" ? "la porta" : tipo === "finestra" ? "la finestra" : "il foro passaggio"}
        </button>

        {aperture.map((a) => (
          <div key={a.id} className="riga-lato">
            <span style={{ flex: 1 }} className="small">
              {descriviApertura(a, sig[a.id])}
            </span>
            <button type="button" className="secondary piccolo" onClick={() => onChange(aperture.filter((x) => x.id !== a.id))}>
              Togli
            </button>
          </div>
        ))}
      </div>
    </details>
  );
}
