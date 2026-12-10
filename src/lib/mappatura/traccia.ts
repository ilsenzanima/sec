// Tracciamento continuo a mano: si parte da un punto, si scrive ogni quota (metri) e si sceglie dove girare.
// Il primo muro va verso destra sullo schermo; ogni punto raggiunto diventa l'inizio del muro dopo, e il muro dopo
// segue la direzione del vettore precedente girato di 0° (dritto), +90° (destra) o -90° (sinistra) o un angolo a scelta.
// Un punto può essere un ANGOLO oppure un PUNTO DI RIFERIMENTO (non gira e non spezza il muro). Logica pura.

import { distanza, type Apertura, type Punto } from "./geometria";

export type PassoTraccia = {
  lunghezza: number; // m, dal punto di prima a questo
  tipo: "angolo" | "riferimento";
  svolta: number; // gradi dopo questo punto: 0 dritto, + destra, - sinistra (ignorato per i punti di riferimento)
};

export const SCARTO_CHIUSURA = 0.6; // m: se l'ultimo punto cade entro questa distanza dal primo, arriva "sul primo punto"

const rad = (g: number) => (g * Math.PI) / 180;

// Tutti i punti del percorso (il primo è la partenza) e la direzione con cui continuerebbe
export function percorso(passi: PassoTraccia[]): { punti: Punto[]; angoloFinale: number } {
  const punti: Punto[] = [{ x: 0, y: 0 }];
  let a = 0; // gradi; 0 = verso destra sullo schermo, +90 = verso il basso (destra di chi cammina)
  for (const p of passi) {
    const u = punti[punti.length - 1];
    punti.push({ x: u.x + Math.cos(rad(a)) * p.lunghezza, y: u.y + Math.sin(rad(a)) * p.lunghezza });
    if (p.tipo === "angolo") a += p.svolta;
  }
  return { punti, angoloFinale: a };
}

export type EsitoTraccia = {
  punti: Punto[]; // angoli della stanza
  aperture: Apertura[]; // punti di riferimento sui muri
  scarto: number; // m tra l'ultimo punto e il primo
  avviso?: string;
  errore?: string;
};

// Chiude il percorso in una stanza. Se l'ultimo punto arriva vicino al primo, è l'arrivo sul primo punto e si
// unisce a lui; altrimenti la stanza si chiude con un muro dritto verso il primo punto.
export function chiudiTraccia(passi: PassoTraccia[]): EsitoTraccia {
  const { punti: tutti } = percorso(passi);
  const vuoto = { punti: [], aperture: [], scarto: 0 };
  if (passi.length < 2) return { ...vuoto, errore: "Servono almeno 3 punti per chiudere una stanza." };
  const ultimo = tutti[tutti.length - 1];
  const scarto = distanza(ultimo, tutti[0]);
  const arrivoSulPrimo = scarto <= SCARTO_CHIUSURA && passi.length >= 3;
  // angoli: il primo, poi i punti di tipo "angolo" (l'ultimo solo se non è l'arrivo sul primo)
  const idxAngoli: number[] = [0];
  const fine = arrivoSulPrimo ? passi.length - 1 : passi.length; // indice (1-based) dell'ultimo punto da considerare
  for (let k = 1; k <= fine; k++) {
    const p = passi[k - 1];
    if (p.tipo === "angolo") idxAngoli.push(k);
  }
  if (idxAngoli.length < 3) return { ...vuoto, errore: "Servono almeno 3 angoli (i punti di riferimento non contano)." };
  const punti = idxAngoli.map((k) => ({ x: tutti[k].x, y: tutti[k].y }));

  // punti di riferimento: su quale muro cadono e a che distanza dall'angolo di inizio
  const aperture: Apertura[] = [];
  let id = 1;
  for (let k = 1; k <= fine; k++) {
    if (passi[k - 1].tipo !== "riferimento") continue;
    let lato = 0;
    for (let i = 0; i < idxAngoli.length; i++) if (idxAngoli[i] < k) lato = i;
    const A = punti[lato];
    const B = punti[(lato + 1) % punti.length];
    const L = distanza(A, B);
    if (!(L > 0)) continue;
    const t = ((tutti[k].x - A.x) * (B.x - A.x) + (tutti[k].y - A.y) * (B.y - A.y)) / L;
    aperture.push({ id: id++, lato, tipo: "riferimento", posizione: Math.round(Math.min(Math.max(t, 0), L) * 1000) / 1000, larghezza: 0 });
  }

  // avviso (senza bloccare) solo se l'arrivo sul primo punto è lontano: in cantiere gli angoli perfetti sono rari
  const avviso = arrivoSulPrimo && scarto > 0.35 ? `Le misure non combaciano di ${(scarto * 100).toFixed(0)} cm: ho chiuso sul primo punto.` : undefined;
  return { punti, aperture, scarto, ...(avviso ? { avviso } : {}) };
}
