/**
 * Ponte con il modulo nativo di misura AR dell'app Android (cartella android-app/).
 *
 * Nel browser normale NON esiste: le funzioni qui sotto dicono "non disponibile" e il sito
 * deve usare il ripiego attuale (WebXR oppure misura manuale).
 * Nell'app Android il sito vede window.Capacitor.Plugins.ArMeasure (iniettato dall'app).
 */

type NativeArPlugin = {
  isSupported(): Promise<{ supported: boolean; status: string }>;
  measure(options?: { minPoints?: number; maxPoints?: number; autoSnap?: boolean }): Promise<{
    cancelled: boolean;
    distanceMm?: number; // distanza tra i due punti, in millimetri
    points?: { x: number; y: number; z: number }[]; // metri; y = altezza, x e z = pianta
    lShape?: boolean; // true = chiusura a L richiesta: 3 angoli presi, il quarto si ricava
    refs?: number[]; // indici dei punti segnati come riferimento sul muro (rombo dorato)
    closed?: boolean; // true = l'ultimo punto è stato fissato sul primo (chiusura del giro)
    lowConfidence?: number[]; // indici dei punti fissati con tracciamento ridotto
    source?: string;
    error?: string;
  }>;
};

type CapacitorWindow = {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: { ArMeasure?: NativeArPlugin };
  };
};

function plugin(): NativeArPlugin | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as CapacitorWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.ArMeasure ?? null;
}

/** true solo dentro l'app Android E se il telefono supporta ARCore. */
export async function isNativeArAvailable(): Promise<boolean> {
  const p = plugin();
  if (!p) return false;
  try {
    return (await p.isSupported()).supported;
  } catch {
    return false;
  }
}

/**
 * Apre la schermata AR nativa. Restituisce la distanza in millimetri,
 * oppure null se l'utente ha annullato (o c'è stato un errore).
 */
export async function measureNative(): Promise<number | null> {
  const p = plugin();
  if (!p) return null;
  const r = await p.measure();
  if (r.cancelled || typeof r.distanceMm !== "number") return null;
  return r.distanceMm;
}

type P3 = { x: number; y: number; z: number };

const sub = (a: P3, b: P3): P3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: P3, b: P3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: P3, b: P3): P3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const norm = (a: P3) => Math.hypot(a.x, a.y, a.z);
const unit = (a: P3): P3 => {
  const n = norm(a) || 1;
  return { x: a.x / n, y: a.y / n, z: a.z / n };
};

/**
 * Appiattisce punti 3D (metri, y = alto) sul piano che meglio li interpola.
 * Il piano si ricava dalla normale del poligono (metodo di Newell). Su un pavimento è la vista
 * dall'alto; su una parete o una superficie inclinata area e lati restano veri, non "accorciati".
 */
export function appiattisciSulPiano(pts: P3[]): { x: number; y: number }[] {
  const dallAlto = pts.map((q) => ({ x: q.x, y: q.z }));
  if (pts.length < 3) return dallAlto;
  let n: P3 = { x: 0, y: 0, z: 0 };
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    n = { x: n.x + (a.y - b.y) * (a.z + b.z), y: n.y + (a.z - b.z) * (a.x + b.x), z: n.z + (a.x - b.x) * (a.y + b.y) };
  });
  if (norm(n) < 1e-6) return dallAlto; // punti allineati: nessun piano
  n = unit(n);
  if (n.y < 0) n = { x: -n.x, y: -n.y, z: -n.z }; // normale verso l'alto
  // asse u: l'asse x del mondo proiettato sul piano (altrimenti il primo lato)
  let u: P3 = sub({ x: 1, y: 0, z: 0 }, { x: n.x * n.x, y: n.x * n.y, z: n.x * n.z });
  if (norm(u) < 0.2) {
    const e = sub(pts[1], pts[0]);
    const d = dot(e, n);
    u = sub(e, { x: n.x * d, y: n.y * d, z: n.z * d });
  }
  u = unit(u);
  const v = cross(u, n); // per un piano orizzontale coincide con l'asse z (come la vista dall'alto)
  const o = pts[0];
  return pts.map((q) => {
    const r = sub(q, o);
    return { x: dot(r, u), y: dot(r, v) };
  });
}

export type Pt = { x: number; y: number };

/**
 * Chiusura a L: da 3 angoli presi (2 lati consecutivi) di una stanza rettangolare si ricava il quarto.
 * Si assumono angoli retti: il secondo lato viene reso perpendicolare al primo (se ne tiene la componente
 * perpendicolare) e il quarto angolo chiude il rettangolo. I punti di riferimento restano dove sono.
 * `riferimenti` = indici dei punti che non sono angoli. Restituisce null se non ci sono esattamente 3 angoli
 * o se i tre punti sono allineati. Logica pura, metri.
 */
export function chiudiAL(pts: Pt[], riferimenti: number[]): Pt[] | null {
  const ang = pts.map((_, i) => i).filter((i) => !riferimenti.includes(i));
  if (ang.length !== 3) return null;
  const [a, b, c] = ang.map((i) => pts[i]);
  const ux = b.x - a.x, uy = b.y - a.y;
  const lu = Math.hypot(ux, uy);
  if (lu < 1e-6) return null;
  // perpendicolare unitaria al primo lato, dal lato dove sta il terzo punto
  let vx = -uy / lu, vy = ux / lu;
  const proiez = (c.x - b.x) * vx + (c.y - b.y) * vy;
  if (proiez < 0) { vx = -vx; vy = -vy; }
  const lv = Math.abs(proiez);
  if (lv < 0.05) return null;
  const c2 = { x: b.x + vx * lv, y: b.y + vy * lv };
  const d = { x: a.x + vx * lv, y: a.y + vy * lv };
  const out = pts.map((p, i) => (i === ang[2] ? c2 : p));
  out.push(d);
  return out;
}

export type Chiusura = { errore: number; perimetro: number };

/**
 * Compensazione dell'errore di chiusura. L'ultimo punto è stato fissato di nuovo sul primo: la loro distanza è
 * l'errore accumulato (deriva dell'AR). Si toglie l'ultimo punto e l'errore si distribuisce sugli altri in
 * proporzione al percorso fatto fino a ciascuno, invece di lasciarlo tutto nell'ultimo angolo.
 * Il primo punto resta fermo. Logica pura, metri.
 */
export function compensaChiusura(pts: { x: number; y: number }[]): { punti: { x: number; y: number }[]; chiusura: Chiusura } {
  const n = pts.length;
  const ultimo = pts[n - 1];
  const primo = pts[0];
  const ex = ultimo.x - primo.x;
  const ey = ultimo.y - primo.y;
  const cum: number[] = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const tot = cum[n - 1] || 1;
  const punti = pts.slice(0, n - 1).map((p, i) => ({ x: p.x - ex * (cum[i] / tot), y: p.y - ey * (cum[i] / tot) }));
  return { punti, chiusura: { errore: Math.hypot(ex, ey), perimetro: tot } };
}

/**
 * Misura i punti di una stanza (angoli) con la schermata AR nativa.
 * Restituisce i punti già appiattiti sul loro piano (metri) e gli indici dei punti poco affidabili,
 * oppure null se l'utente annulla.
 */
export async function measurePoints(
  minPoints = 3,
  maxPoints = 50,
  autoSnap = false, // false = il punto dipende solo dal tocco dell'utente (nessun aggancio a superfici rilevate)
): Promise<{ punti: { x: number; y: number }[]; dubbi: number[]; chiusura?: Chiusura; riferimenti?: number[]; anteprimaL?: { prima: Pt[]; dopo: Pt[] } } | null> {
  const p = plugin();
  if (!p) return null;
  const r = await p.measure({ minPoints, maxPoints, autoSnap });
  if (r.cancelled || !r.points || r.points.length < minPoints) return null;
  // Nella creazione di stanze conta solo l'orizzontale: ogni punto è proiettato sul piano del pavimento
  // (x e z, vista dall'alto) e l'altezza è ignorata, così un punto più in alto non allunga o accorcia i lati.
  const alto = r.points.map((q) => ({ x: q.x, y: q.z }));
  const dubbi = r.lowConfidence ?? [];
  const riferimenti = r.refs ?? [];
  if (r.lShape) {
    const dopo = chiudiAL(alto, riferimenti);
    if (dopo) return { punti: dopo, dubbi, riferimenti, anteprimaL: { prima: alto, dopo } };
  }
  if (r.closed && alto.length >= 4) {
    const c = compensaChiusura(alto);
    return { punti: c.punti, dubbi: dubbi.filter((i) => i < c.punti.length), chiusura: c.chiusura, riferimenti: riferimenti.filter((i) => i < c.punti.length) };
  }
  return { punti: alto, dubbi, riferimenti };
}
