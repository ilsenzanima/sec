"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { REGOLE_DEFAULT, regoleComplete, type Regole } from "@/lib/calcoli";

const CHIAVE = "calcoli.regole.v1";

type Testi = Record<keyof Regole, string>;

const inTesti = (r: Regole): Testi =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "number" ? String(v).replace(".", ",") : String(v)])) as Testi;

const daTesti = (t: Testi): Regole => {
  const num: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(t)) {
    const n = Number(String(v).trim().replace(",", "."));
    num[k] = String(v).trim() !== "" && Number.isFinite(n) ? n : v;
  }
  return regoleComplete(num as Partial<Record<keyof Regole, unknown>>);
};

/**
 * Le Regole dell'operatore: valori modificabili a mano, salvati in questo browser.
 * Un campo vuoto o non valido torna al valore di partenza.
 */
export function useRegole() {
  const [testi, setTesti] = useState<Testi>(() => inTesti(REGOLE_DEFAULT));

  // carico quelle salvate dopo il primo disegno (così server e browser mostrano la stessa cosa all'inizio)
  useEffect(() => {
    try {
      const salvate = window.localStorage.getItem(CHIAVE);
      if (salvate) setTesti({ ...inTesti(REGOLE_DEFAULT), ...(JSON.parse(salvate) as Partial<Testi>) });
    } catch {
      /* regole salvate illeggibili: restano quelle di partenza */
    }
  }, []);

  const salva = useCallback((t: Testi) => {
    try {
      window.localStorage.setItem(CHIAVE, JSON.stringify(t));
    } catch {
      /* browser senza archivio locale: le regole valgono solo finché la pagina è aperta */
    }
  }, []);

  const imposta = useCallback(
    (k: keyof Regole, v: string) =>
      setTesti((t) => {
        const nuovo = { ...t, [k]: v };
        salva(nuovo);
        return nuovo;
      }),
    [salva],
  );

  const ripristina = useCallback(() => {
    const t = inTesti(REGOLE_DEFAULT);
    setTesti(t);
    salva(t);
  }, [salva]);

  const regole = useMemo(() => daTesti(testi), [testi]);
  const predefiniti = useMemo(() => inTesti(REGOLE_DEFAULT), []);
  return { regole, testi, predefiniti, imposta, ripristina };
}
