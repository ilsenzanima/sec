/**
 * Articoli REALI del Magazzino usati dai calcoli (codice, nome, misure).
 *
 * È una copia (snapshot) letta dal database del Magazzino il 13/12/2026, senza prezzi né giacenze.
 * Il resto del codice la usa solo tramite `catalogo.ts`: quando arriverà la chiamata live al Magazzino
 * basterà cambiare quel file, i calcoli non cambiano.
 * Le lastre sono TUTTE quelle della categoria "Lastre" (41 articoli, anche non in cartongesso: Promatect, Supalux, Celenit...).
 */

export type ArticoloMagazzino = { codice: string; nome: string; marca: string };

/** Le misure sono null se nella scheda dell'articolo non sono state inserite */
export type LastraMagazzino = ArticoloMagazzino & { larghezzaMm: number | null; lunghezzaMm: number | null; spessoreMm: number | null };

const L = (codice: string, nome: string, marca: string, spessoreMm: number | null, larghezzaMm: number | null, lunghezzaMm: number | null): LastraMagazzino => ({
  codice,
  nome,
  marca,
  spessoreMm,
  larghezzaMm,
  lunghezzaMm,
});

export const LASTRE_MAGAZZINO: LastraMagazzino[] = [
  L("LAS-GYP-368", "Lastra GyprocA", "Gyproc", 12.5, 1200, 2500),
  L("LAS-GYP-343", "Gyproc Wallboard 13", "Gyproc", 12.5, 1200, 2000),
  L("LAS-GYP-344", "Lastra Cartongesso A1", "Gyproc", 12.5, 1200, 3000),
  L("LAS-GYP-367", "Lisaplac A1", "Gyproc", 12.5, 1200, 3000),
  L("ART-00080", "Gyproc Fireline 13", "Gyproc", 12.5, 1200, 2500),
  L("ART-00191", "Gyproc Fireline 13", "Gyproc", 12.5, 1200, 3000),
  L("LAS-SIN-080", "PregyPlac plus BA 13-250", "Siniat", 12.5, 1200, 2500),
  L("LAS-SIN-497", "PregyPlac BA 13-270", "Siniat", 12.5, 1200, 2700),
  L("LAS-SIN-079", "PregyPlac BA 18-250", "Siniat", 18, 1200, 2500),
  L("LAS-SIN-076", "Pregydro H2 BA 13-250", "Siniat", 12.5, 1200, 2500),
  L("ART-00079", "PregyFlam BA 13-200", "Siniat", 12.5, 1200, 2000),
  L("ART-00078", "PregyFlam BA 13-250", "Siniat", 12.5, 1200, 2500),
  L("LAS-SIN-077", "PregyFlam BA 15-200", "Siniat", 15, 1200, 2000),
  L("LAS-SIN-078", "PregyFlam BA 15-250", "Siniat", 15, 1200, 2500),
  L("LAS-KNA-534", "H13 idro", "Knauf", 12.5, 1200, 3000),
  L("LAS-MUL-558", "H13 idro", "MULTI", 12.5, 1200, 2500),
  L("LAS-KNA-302", "F-Zero 13 igni", "Knauf", 12.5, 1200, 2000),
  L("LAS-KNA-338", "F-Zero 13 igni", "Knauf", 12.5, 1200, 3000),
  L("LAS-KNA-242", "Flexi", "Knauf", 6.5, 1200, 3000),
  L("ART-00129", "FireBoard 25", "Knauf", 25, 1250, 2000),
  L("LAS-GLO-081", "Fireguard 13", "Global Building", 12.7, 1200, 2500),
  L("LAS-GLO-082", "Fireguard 45", "Global Building", 45, 1200, 2000),
  L("LAS-GYP-896", "Lastra Habito Forte Hydro 13", "Gyproc", null, null, null),
  L("LAS-BFI-083", "Supersil", "Bfire", 12, 1200, 2000),
  L("LAS-PRO-070", "Promatect 100x", "Promat", 12, 1200, 2500),
  L("LAS-PRO-402", "Promatect 100x", "Promat", 12, 1200, 2000),
  L("LAS-PRO-071", "Promatect 100x", "Promat", 20, 1200, 2000),
  L("LAS-PRO-073", "Promatect H", "Promat", 12, 1250, 2500),
  L("ART-00169", "Promatect H", "Promat", 15, 1250, 2500),
  L("LAS-PRO-074", "Promatect L500", "Promat", 25, 1200, 2500),
  L("LAS-PRO-255", "Promatect L500", "Promat", 30, 1200, 2500),
  L("LAS-PRO-243", "Promatect L500", "Promat", 50, 1200, 2500),
  L("LAS-PRO-075", "Promatect XG", "Promat", 15, 1200, 2500),
  L("LAS-SUP-086", "Supalux-EG", "Supalux", 10, 1200, 2500),
  L("LAS-SUP-085", "Supalux-EA", "Supalux", 15, 1200, 2500),
  L("LAS-SUP-087", "Supalux-S", "Supalux", 15, 1200, 2500),
  L("LAS-SUP-088", "Supalux-V30", "Supalux", 30, 1220, 1220),
  L("LAS-SUP-089", "Supalux-V50", "Supalux", 50, 1220, 1220),
  L("LAS-TEC-084", "Tecbor B 40", "Tecbor", 40, 1200, 2500),
  L("LAS-CEL-249", "Celenit AB S08/15", "Celenit", 35, 1200, 600),
  L("LAS-CEL-250", "Celenit AB S16/18", "Celenit", 35, 1200, 600),
];

/** Lastra proposta di partenza */
export const CODICE_LASTRA_STANDARD = "LAS-GYP-368";

/** Profili in acciaio (tutti spessore 6/10, brand MULTI): barre disponibili per ogni larghezza (mm) */
export type BarraMagazzino = { codice: string; lunghezzaM: number };

/** Guide U: chiave = larghezza dell'anima (mm), cioè la profondità della guida */
export const GUIDE_MAGAZZINO: Record<number, { alaMm: number; barre: BarraMagazzino[] }> = {
  28: { alaMm: 30, barre: [{ codice: "GUI-----241", lunghezzaM: 3 }, { codice: "GUI-----220", lunghezzaM: 4 }] },
  50: { alaMm: 40, barre: [{ codice: "GUI-----221", lunghezzaM: 3 }, { codice: "GUI-----216", lunghezzaM: 4 }] },
  75: { alaMm: 40, barre: [{ codice: "GUI-----217", lunghezzaM: 3 }, { codice: "GUI-----370", lunghezzaM: 4 }] },
  100: { alaMm: 40, barre: [{ codice: "GUI-----215", lunghezzaM: 3 }, { codice: "GUI-----262", lunghezzaM: 4 }] },
  150: { alaMm: 40, barre: [{ codice: "GUI-----218", lunghezzaM: 4 }] },
};

/** Montanti C: chiave = "larghezza x ala" (mm) come scritto nella scheda dell'articolo del Magazzino */
export const MONTANTI_MAGAZZINO: Record<string, BarraMagazzino[]> = {
  "49x50": [
    { codice: "MON-MUL-469", lunghezzaM: 3 },
    { codice: "MON-MUL-496", lunghezzaM: 3.5 },
    { codice: "MON-----198", lunghezzaM: 4 },
  ],
  "74x50": [
    { codice: "ART-00124", lunghezzaM: 2.5 },
    { codice: "ART-00139", lunghezzaM: 2.8 },
    { codice: "MON-----254", lunghezzaM: 3 },
    { codice: "MON-----347", lunghezzaM: 3.2 },
    { codice: "MON-----266", lunghezzaM: 3.5 },
    { codice: "MON-----199", lunghezzaM: 4 },
  ],
  "99x50": [
    { codice: "MON-----200", lunghezzaM: 3 },
    { codice: "MON-----267", lunghezzaM: 3.5 },
    { codice: "MON-----201", lunghezzaM: 4 },
    { codice: "MON-MUL-423", lunghezzaM: 5 },
    { codice: "MON-MUL-422", lunghezzaM: 6 },
  ],
  "149x50": [
    { codice: "MON-----202", lunghezzaM: 2.8 },
    { codice: "MON-----197", lunghezzaM: 4 },
    { codice: "MON-----204", lunghezzaM: 5 },
    { codice: "MON-----205", lunghezzaM: 6 },
    { codice: "MON-----206", lunghezzaM: 7 },
    { codice: "MON-----207", lunghezzaM: 7.4 },
  ],
  "49x27": [
    { codice: "MON-----209", lunghezzaM: 3 },
    { codice: "MON-----210", lunghezzaM: 3.5 },
    { codice: "MON-----371", lunghezzaM: 4 },
  ],
};

/** Viti per cartongesso: lunghezza (mm) -> articoli */
export const VITI_MAGAZZINO: { lunghezzaMm: number; codice: string; nome: string }[] = [
  { lunghezzaMm: 25, codice: "VIT-NUL-903", nome: "Vite cartongesso punta chiodo 3,5x25 nero" },
  { lunghezzaMm: 30, codice: "VIT-NUL-905", nome: "Vite cartongesso punta chiodo 3,5x30 nero" },
  { lunghezzaMm: 35, codice: "VIT-NUL-904", nome: "Vite cartongesso punta chiodo 3,5x35 nero" },
];

/** Pannelli e rotoli di lana per l'intercapedine (spessore in mm) */
export type LanaMagazzino = ArticoloMagazzino & { spessoreMm: number; tipo: "roccia" | "vetro" };
export const LANE_MAGAZZINO: LanaMagazzino[] = [
  { codice: "LAN-ROO-464", nome: "Acoustic EXTRA 225 plus 40 mm", marca: "", spessoreMm: 40, tipo: "roccia" },
  { codice: "LAN-MUL-305", nome: "Lana di roccia 50 mm", marca: "", spessoreMm: 50, tipo: "roccia" },
  { codice: "LAN-TER-319", nome: "Lana di vetro imbustata 50 mm", marca: "", spessoreMm: 50, tipo: "vetro" },
  { codice: "LAN-ROC-253", nome: "AIRROCK DD VENTIROCK DUO 60 mm", marca: "", spessoreMm: 60, tipo: "roccia" },
  { codice: "LAN-MUL-563", nome: "Lana di roccia 80 mm", marca: "", spessoreMm: 80, tipo: "roccia" },
  { codice: "LAN-MUL-573", nome: "Lana di vetro in rotolo con kraft 80 mm", marca: "", spessoreMm: 80, tipo: "vetro" },
  { codice: "LAN-MUL-575", nome: "Lana di vetro Isover IBR K 4+ con kraft 140 mm", marca: "", spessoreMm: 140, tipo: "vetro" },
];

/** Altri articoli: nel Magazzino c'è un solo stucco per giunti da usare come riferimento */
export const STUCCO_MAGAZZINO: ArticoloMagazzino = { codice: "STU-SIN-114", nome: "Stucco P25", marca: "Siniat" };

/**
 * Nastro per giunti in carta e guarnizione delle guide: nel Magazzino hanno altri nomi, quindi sono CANDIDATI
 * da confermare (non c'è un campo che li identifichi con certezza).
 * Giunti: "Nastro microforato" (carta microforata); alternative: "Banda armata" NAS-AKI-128, "Nastro in fibra di vetro" NAS-KNA-273.
 * Guarnizione: "Nastro Monoadesivo" Akifix da 50 o 70 mm (alternativa: biadesivo NAS-AKI-130/131).
 */
export const NASTRO_GIUNTI_MAGAZZINO: ArticoloMagazzino = { codice: "NAS-NUL-134", nome: "Nastro microforato", marca: "MULTI" };
export const GUARNIZIONE_MAGAZZINO: { codice: string; nome: string; larghezzaMm: number }[] = [
  { codice: "NAS-AKI-132", nome: "Nastro Monoadesivo 50 mm", larghezzaMm: 50 },
  { codice: "NAS-AKI-133", nome: "Nastro Monoadesivo 70 mm", larghezzaMm: 70 },
];
