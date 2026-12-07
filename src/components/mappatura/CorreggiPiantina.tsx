"use client";

import { useState } from "react";
import { distanza, fmtMetri, type Punto } from "@/lib/mappatura/geometria";

const num = (v: string) => parseFloat(v.replace(",", "."));

// Correzioni a mano della piantina: scala da un lato noto, lunghezza di un singolo lato.
// (Gli angoli si trascinano direttamente sul disegno.)
export default function CorreggiPiantina({
  punti,
  modificata,
  onChange,
  onRipristina,
}: {
  punti: Punto[];
  modificata: boolean;
  onChange: (p: Punto[]) => void;
  onRipristina: () => void;
}) {
  const n = punti.length;
  const lato = (i: number) => distanza(punti[i], punti[(i + 1) % n]);

  const [latoScala, setLatoScala] = useState(0);
  const [reale, setReale] = useState("");
  const [bozze, setBozze] = useState<Record<number, string>>({});

  // 1) Riscala tutta la piantina: il lato scelto diventa lungo quanto la misura reale
  function applicaScala() {
    const r = num(reale);
    const attuale = lato(latoScala);
    if (!(r > 0) || !(attuale > 0)) return;
    const f = r / attuale;
    onChange(punti.map((q) => ({ x: q.x * f, y: q.y * f })));
    setReale("");
  }

  // 2) Cambia un solo lato: l'angolo di arrivo scorre lungo la direzione del lato
  function applicaLato(i: number) {
    const v = num(bozze[i] ?? "");
    const a = punti[i];
    const b = punti[(i + 1) % n];
    const len = distanza(a, b);
    setBozze((d) => {
      const { [i]: _, ...resto } = d;
      return resto;
    });
    if (!(v > 0) || !(len > 0)) return;
    const f = v / len;
    const nuovo = [...punti];
    nuovo[(i + 1) % n] = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    onChange(nuovo);
  }

  return (
    <details className="stack">
      <summary>Correggi la piantina a mano</summary>
      <div className="stack" style={{ marginTop: ".75rem" }}>
        <p className="muted small">
          Le misure della fotocamera possono avere qualche errore. Qui puoi correggerle col metro: la piantina
          resta proporzionata e area e perimetro si aggiornano. Gli angoli si possono anche trascinare sul disegno.
        </p>

        <div className="riga-lato">
          <label>
            Lato che hai misurato
            <select value={latoScala} onChange={(e) => setLatoScala(Number(e.target.value))}>
              {punti.map((_, i) => (
                <option key={i} value={i}>
                  Lato {i + 1}: angolo {i + 1} → {((i + 1) % n) + 1} (ora {fmtMetri(lato(i))})
                </option>
              ))}
            </select>
          </label>
          <label>
            Misura reale (m)
            <input inputMode="decimal" value={reale} onChange={(e) => setReale(e.target.value)} placeholder="Es. 3,40" />
          </label>
          <button type="button" className="piccolo" onClick={applicaScala} disabled={!(num(reale) > 0)}>
            Riscala tutto
          </button>
        </div>

        <p className="muted small">Oppure correggi un lato alla volta (si sposta solo l&apos;angolo di arrivo):</p>
        {punti.map((_, i) => (
          <div key={i} className="riga-lato">
            <span className="n">{i + 1}</span>
            <label>
              Lato {i + 1} (m)
              <input
                inputMode="decimal"
                value={bozze[i] ?? lato(i).toFixed(2).replace(".", ",")}
                onChange={(e) => setBozze((d) => ({ ...d, [i]: e.target.value }))}
                onBlur={() => bozze[i] !== undefined && applicaLato(i)}
                onKeyDown={(e) => e.key === "Enter" && applicaLato(i)}
              />
            </label>
          </div>
        ))}

        {modificata && (
          <button type="button" className="secondary" onClick={onRipristina}>
            Ripristina le misure originali
          </button>
        )}
      </div>
    </details>
  );
}
