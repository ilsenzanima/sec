// Porte, finestre e fori segnati sui punti presi con la realtà aumentata.
// Si rileva prima il contorno con TUTTI i punti (anche inizio e fine di una porta); poi si segnano i tratti
// "porta / finestra / foro". I punti dentro i tratti segnati spariscono: resta la linea da angolo ad angolo
// e l'apertura viene inserita con distanza dall'angolo e larghezza. Logica pura, misure in METRI.

import { distanza, type Apertura, type Punto, type TipoApertura } from "./geometria";

// Il tratto i va dal punto i al punto i+1 (l'ultimo torna al primo)
export type Marcatura = { tratto: number; tipo: TipoApertura };

export const LARGHEZZA_MINIMA = 0.05; // m

export type EsitoAperture = {
  punti: Punto[]; // gli angoli veri, senza i punti delle aperture
  dubbi: number[]; // indici dei punti dubbi, riportati sui nuovi punti
  aperture: Apertura[];
  errore?: string;
};

// "riferimenti": indici dei punti che sono punti di riferimento sul muro (non angoli): spariscono dai punti e diventano
// un punto di riferimento sul muro tra l'angolo prima e quello dopo.
export function applicaAperture(punti: Punto[], dubbi: number[], marcature: Marcatura[], riferimenti: number[] = []): EsitoAperture {
  const n = punti.length;
  const nessuna: EsitoAperture = { punti, dubbi, aperture: [] };
  if (!marcature.length && !riferimenti.length) return nessuna;

  // un punto che è inizio o fine di un'apertura non è un angolo
  const tolto = new Array<boolean>(n).fill(false);
  for (const m of marcature) {
    tolto[m.tratto] = true;
    tolto[(m.tratto + 1) % n] = true;
  }
  // un punto già inizio/fine di un'apertura non può anche essere di riferimento
  const rifValidi = [...new Set(riferimenti)].filter((i) => i >= 0 && i < n && !tolto[i]).sort((a, b) => a - b);
  for (const i of rifValidi) tolto[i] = true;
  const tenuti = punti.map((_, i) => i).filter((i) => !tolto[i]);
  if (tenuti.length < 3) return { ...nessuna, errore: "Dopo aver tolto le aperture restano meno di 3 angoli: segna solo i tratti che sono davvero porte o fori." };

  const nuovoIndice = new Map<number, number>();
  tenuti.forEach((v, k) => nuovoIndice.set(v, k));

  const aperture: Apertura[] = [];
  let id = 1;
  const ordinate = [...marcature].sort((a, b) => a.tratto - b.tratto);
  for (const m of ordinate) {
    const i = m.tratto;
    const j = (i + 1) % n;
    // angolo precedente e successivo (il primo punto tenuto prima e dopo il tratto)
    let p = (i - 1 + n) % n;
    while (tolto[p]) p = (p - 1 + n) % n;
    let q = (j + 1) % n;
    while (tolto[q]) q = (q + 1) % n;
    const A = punti[p];
    const B = punti[q];
    const lung = distanza(A, B);
    if (!(lung > 0)) return { ...nessuna, errore: "Due angoli coincidono: ripeti il rilievo di quel muro." };
    const ux = (B.x - A.x) / lung;
    const uy = (B.y - A.y) / lung;
    // distanza dall'angolo = proiezione sulla linea del muro
    const t = (r: Punto) => (r.x - A.x) * ux + (r.y - A.y) * uy;
    let t0 = Math.min(t(punti[i]), t(punti[j]));
    let t1 = Math.max(t(punti[i]), t(punti[j]));
    t0 = Math.min(Math.max(t0, 0), lung);
    t1 = Math.min(Math.max(t1, 0), lung);
    if (t1 - t0 < LARGHEZZA_MINIMA) return { ...nessuna, errore: "Un'apertura è larga meno di 5 cm: controlla i due punti." };
    aperture.push({
      id: id++,
      lato: nuovoIndice.get(p)!,
      tipo: m.tipo,
      posizione: Math.round(t0 * 1000) / 1000,
      larghezza: Math.round((t1 - t0) * 1000) / 1000,
    });
  }

  // punti di riferimento: proiezione sulla linea tra l'angolo prima e quello dopo
  for (const i of rifValidi) {
    let p = (i - 1 + n) % n;
    while (tolto[p]) p = (p - 1 + n) % n;
    let q = (i + 1) % n;
    while (tolto[q]) q = (q + 1) % n;
    const A = punti[p];
    const B = punti[q];
    const lung = distanza(A, B);
    if (!(lung > 0)) return { ...nessuna, errore: "Due angoli coincidono: ripeti il rilievo di quel muro." };
    const t = ((punti[i].x - A.x) * (B.x - A.x) + (punti[i].y - A.y) * (B.y - A.y)) / lung;
    aperture.push({
      id: id++,
      lato: nuovoIndice.get(p)!,
      tipo: "riferimento",
      posizione: Math.round(Math.min(Math.max(t, 0), lung) * 1000) / 1000,
      larghezza: 0,
    });
  }

  return {
    punti: tenuti.map((i) => ({ x: punti[i].x, y: punti[i].y })),
    dubbi: dubbi.filter((d) => !tolto[d]).map((d) => nuovoIndice.get(d)!),
    aperture,
  };
}
