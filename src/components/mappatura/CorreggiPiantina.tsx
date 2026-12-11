"use client";

import { useState } from "react";
import { distanza, fmtMetri, type Punto } from "@/lib/mappatura/geometria";
import type { StatoLato } from "@/lib/mappatura/progetto";

const num = (v: string) => parseFloat(v.replace(",", "."));

// Misure dei lati di una stanza: si scrive la misura presa col metro e si segna «Verificata».
// Correggendo un lato si sposta solo l'angolo di arrivo (il lato corretto diventa verificato, il successivo torna abbozzato).
export default function CorreggiPiantina({
  punti,
  stati,
  verificati,
  onChange,
  onStato,
}: {
  punti: Punto[];
  stati: StatoLato[];
  verificati: number;
  onChange: (p: Punto[], verificati: number[], daInvalidare?: number[]) => void;
  onStato: (lato: number, stato: StatoLato) => void;
}) {
  const n = punti.length;
  const lato = (i: number) => distanza(punti[i], punti[(i + 1) % n]);
  const [bozze, setBozze] = useState<Record<number, string>>({});

  // un lato verificato (o uno vicino, che condivide l'angolo da spostare) non si corregge finché non si toglie la spunta
  const bloccato = (i: number) => stati[i] === "verificata" || stati[(i + 1) % n] === "verificata";

  function applicaLato(i: number) {
    if (bloccato(i)) {
      setBozze((d) => {
        const { [i]: _, ...resto } = d;
        return resto;
      });
      return;
    }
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
    onChange(nuovo, [i], [(i + 1) % n]);
  }

  return (
    <div className="card stack">
      <h2>Misure dei lati</h2>
      <p className="muted small" style={{ margin: 0 }}>
        <strong>{verificati} di {n}</strong> lati verificati (misurati col metro). Scrivi la misura giusta e spunta «Verificata»: i lati verificati restano bloccati (🔒) finché non togli la spunta.
      </p>
      {punti.map((_, i) => (
        <div key={i} className="riga-lato">
          <span className="n">{i + 1}</span>
          <label>
            Lato {i + 1} ({"→"} angolo {((i + 1) % n) + 1}), m{bloccato(i) ? " 🔒" : ""}
            <input
              disabled={bloccato(i)}
              inputMode="decimal"
              value={bozze[i] ?? lato(i).toFixed(2).replace(".", ",")}
              onChange={(e) => setBozze((d) => ({ ...d, [i]: e.target.value }))}
              onBlur={() => bozze[i] !== undefined && applicaLato(i)}
              onKeyDown={(e) => e.key === "Enter" && applicaLato(i)}
            />
          </label>
          <label className="spunta">
            <input type="checkbox" checked={stati[i] === "verificata"} onChange={(e) => onStato(i, e.target.checked ? "verificata" : "abbozzata")} />
            Verificata
          </label>
        </div>
      ))}
      <p className="muted small" style={{ margin: 0 }}>{fmtMetri(punti.reduce((t, _, i) => t + lato(i), 0))} di perimetro in totale.</p>
    </div>
  );
}
