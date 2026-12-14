"use client";

import { useMemo, useState } from "react";
import { LASTRE_PREDEFINITE, cercaLastre, type Lastra } from "@/lib/calcoli";

/**
 * Scelta della lastra tra tutte quelle del Magazzino, con ricerca per nome, codice, marca, spessore o misure.
 * `valore` è il codice dell'articolo, oppure "personalizzata" se le misure sono state corrette a mano.
 */
export default function SelettoreLastra({ valore, onChange }: { valore: string; onChange: (l: Lastra) => void }) {
  const [ricerca, setRicerca] = useState("");
  const trovate = useMemo(() => cercaLastre(ricerca), [ricerca]);
  const scelta = LASTRE_PREDEFINITE.find((l) => l.codice === valore);
  // la lastra in uso resta sempre nell'elenco, anche se la ricerca non la trova
  const elenco = scelta && !trovate.includes(scelta) ? [scelta, ...trovate] : trovate;

  return (
    <>
      <label>
        Cerca la lastra
        <input value={ricerca} onChange={(e) => setRicerca(e.target.value)} placeholder="es. gyproc 12,5 · 1200x2500 · fireline · LAS-SIN" />
        <span className="muted small hint">
          {ricerca.trim() ? `${trovate.length} su ${LASTRE_PREDEFINITE.length} lastre` : `Tutte le ${LASTRE_PREDEFINITE.length} lastre del Magazzino`}: cerca per nome, codice, marca, spessore o misure.
        </span>
      </label>
      <label>
        Lastra (dal Magazzino)
        <select
          value={scelta ? valore : "personalizzata"}
          onChange={(e) => {
            const l = LASTRE_PREDEFINITE.find((x) => x.codice === e.target.value);
            if (l) onChange(l);
          }}
        >
          {!scelta && <option value="personalizzata">Misure modificate a mano</option>}
          {elenco.length === 0 && <option value="">Nessuna lastra trovata</option>}
          {elenco.map((l) => (
            <option key={l.codice} value={l.codice}>
              {l.codice} · {l.nome}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
