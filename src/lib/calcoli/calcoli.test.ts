import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PARAMETRI_DEFAULT,
  PARAMETRI_CONTROSOFFITTO_DEFAULT,
  altezzaMassima,
  calcolaControsoffitto,
  calcolaParete,
  classeDiCarico,
  lunghezzaViteMm,
  suggerisciStruttura,
  validaParametri,
} from "./index";

const voce = (r: { voci: { id: string; quantita: number }[] }, id: string) =>
  r.voci.find((v) => v.id === id)?.quantita;

test("montanti: larghezza/passo arrotondato per eccesso + 1 (3 m a passo 60 = 6)", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, larghezza: 3, passoMontantiCm: 60 });
  assert.equal(voce(r, "montanti"), 6);
});

test("guide = 2 x larghezza", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, larghezza: 4 });
  assert.equal(voce(r, "guide"), 8);
});

test("lastre: superficie x lati x strati / mq lastra, per eccesso (senza sfrido)", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 3, larghezza: 3, sfridoPercentuale: 0 });
  assert.equal(voce(r, "lastre"), 6); // 9 m² x 2 lati / 3 m²
  const c = calcolaParete({ ...PARAMETRI_DEFAULT, tipo: "controparete", altezza: 3, larghezza: 3, sfridoPercentuale: 0 });
  assert.equal(voce(c, "lastre"), 3);
});

test("altezze massime da tabella", () => {
  assert.equal(altezzaMassima("C75", false, 60, 1), 3.7);
  assert.equal(altezzaMassima("C75", false, 40, 1), 4.5);
  assert.equal(altezzaMassima("C100", true, 30, 2), 8.2);
  assert.equal(altezzaMassima("C75", false, 50, 1), 3.7); // passo non in tabella: prudente
  assert.equal(altezzaMassima("C75", false, 70, 1), null);
});

test("suggerimento: la struttura scelta copre sempre l'altezza e passo cresce con l'altezza", () => {
  for (const h of [2, 2.5, 3, 3.5, 4, 4.5, 5]) {
    const s = suggerisciStruttura(h, 1, false);
    assert.ok(s.copreAltezza, `altezza ${h}`);
    assert.ok((s.hmaxM as number) >= h - 1e-9);
  }
  assert.equal(suggerisciStruttura(3, 1, false).sezione, "C75");
  // con le piastrelle il passo non supera 40
  assert.ok(suggerisciStruttura(2, 1, true).passoCm <= 40);
  // oltre i limiti delle tabelle
  assert.equal(suggerisciStruttura(15, 2, false).copreAltezza, false);
});

test("valori manuali battono il suggerimento", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 2.7, sezione: "C100", passoMontantiCm: 40, dorsoDorso: false });
  assert.equal(r.struttura.sezione, "C100");
  assert.equal(r.struttura.passoCm, 40);
  assert.equal(r.struttura.sezioneAutomatica, false);
});

test("avviso se l'altezza supera il massimo scelto", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 3.5, sezione: "C50", passoMontantiCm: 60, dorsoDorso: false });
  assert.ok(r.avvisi.some((a) => a.includes("oltre il massimo")));
});

test("viti: lunghezza = spessore + 1 cm, misura commerciale", () => {
  assert.equal(lunghezzaViteMm(12.5), 25);
  assert.equal(lunghezzaViteMm(25), 35);
  assert.equal(lunghezzaViteMm(37.5), 55);
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, stratiPerLato: 2 });
  assert.ok(r.voci.some((v) => v.id === "viti-25"));
  assert.ok(r.voci.some((v) => v.id === "viti-35"));
});

test("consumi: ~0,7 kg stucco e 1,8 m nastro per m² di parete a 2 facce", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 3, larghezza: 10, sfridoPercentuale: 0 });
  assert.equal(voce(r, "stucco"), 21); // 30 m² x 0,7
  assert.equal(voce(r, "nastro-giunti"), 54); // 30 m² x 1,8
});

test("rasatura Q3/Q4 aumenta lo stucco ed è modificabile", () => {
  const base = voce(calcolaParete({ ...PARAMETRI_DEFAULT }), "stucco") as number;
  const q3 = voce(calcolaParete({ ...PARAMETRI_DEFAULT, livelloFinitura: "Q3" }), "stucco") as number;
  const q3b = voce(calcolaParete({ ...PARAMETRI_DEFAULT, livelloFinitura: "Q3", rasaturaKgMq: 0 }), "stucco") as number;
  assert.ok(q3 > base);
  assert.equal(q3b, base);
});

test("porta: detrae la superficie e aggiunge rinforzi", () => {
  const senza = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 2.7, larghezza: 4, passoMontantiCm: 60, sezione: "C75", dorsoDorso: false, sfridoPercentuale: 0 });
  const con = calcolaParete({
    ...PARAMETRI_DEFAULT, altezza: 2.7, larghezza: 4, passoMontantiCm: 60, sezione: "C75", dorsoDorso: false, sfridoPercentuale: 0,
    aperture: [{ tipo: "porta", larghezzaM: 0.9, altezzaM: 2.1, quotaDavanzaleM: 0, quantita: 1 }],
  });
  assert.equal(con.superficieNettaMq, 10.8 - 1.89);
  assert.ok((voce(con, "lastre") as number) <= (voce(senza, "lastre") as number));
  assert.ok(con.voci.some((v) => v.id === "montanti-corti"));
  assert.ok((voce(con, "guide") as number) !== (voce(senza, "guide") as number));
});

test("validazione", () => {
  assert.ok(validaParametri({ ...PARAMETRI_DEFAULT, altezza: 0 }).length > 0);
  assert.ok(validaParametri({ ...PARAMETRI_DEFAULT, stratiPerLato: 0 }).length > 0);
  assert.throws(() => calcolaParete({ ...PARAMETRI_DEFAULT, larghezza: -1 }));
  assert.ok(
    validaParametri({
      ...PARAMETRI_DEFAULT,
      aperture: [{ tipo: "porta", larghezzaM: 5, altezzaM: 2, quotaDavanzaleM: 0, quantita: 1 }],
    }).length > 0,
  );
});

test("controsoffitto orditura singola: interassi per classe di carico", () => {
  assert.equal(classeDiCarico(10), 15);
  assert.equal(classeDiCarico(16), 30);
  assert.equal(classeDiCarico(70), null);
  const r = calcolaControsoffitto({ ...PARAMETRI_CONTROSOFFITTO_DEFAULT, larghezza: 4, lunghezza: 5 });
  assert.equal(r.superficieMq, 20);
  assert.equal(r.classeCarico, 15);
  assert.equal(r.interassi.pendiniMm, 1000); // orditura singola, c=500, classe 15
  assert.equal(voce(r, "pendini"), 40); // 20 / (1,0 x 0,5)
  assert.equal(voce(r, "guida-perimetrale"), 18);
});

test("controsoffitto doppia orditura: primari automatici e pendini da tabella", () => {
  const r = calcolaControsoffitto({ ...PARAMETRI_CONTROSOFFITTO_DEFAULT, sistema: "doppia", larghezza: 4, lunghezza: 5 });
  assert.equal(r.interassi.primariMm, 1200); // classe 15: massimo b ammesso
  assert.equal(r.interassi.pendiniMm, 900);
  const m = calcolaControsoffitto({ ...PARAMETRI_CONTROSOFFITTO_DEFAULT, sistema: "doppia", interassePrimariMm: 1000, sovraccaricoKgMq: 30 });
  assert.equal(m.classeCarico, 50);
  assert.ok(m.avvisi.some((a) => a.includes("non è ammesso")));
});

test("controsoffitto: validazione", () => {
  assert.throws(() => calcolaControsoffitto({ ...PARAMETRI_CONTROSOFFITTO_DEFAULT, larghezza: 0 }));
});

/* --- parete a trapezio (altezze diverse ai due estremi) --- */
import { altezzeParete } from "./parete";

test("trapezio: superficie sull'area reale e montanti con altezza locale", () => {
  const piana = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 3, larghezza: 4 });
  const trap = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 2.5, altezzaFine: 3.5, larghezza: 4 });
  assert.equal(trap.superficieLordaMq, piana.superficieLordaMq); // media 3 m
  const mont = trap.voci.find((v) => v.id === "montanti")!;
  assert.match(mont.dettaglio ?? "", /da 2[,.]\d+ a 3[,.]\d+ m/);
  const guide = trap.voci.find((v) => v.id === "guide")!;
  assert.ok(guide.quantita > 4 + 4); // guida in alto più lunga di 4 m per la pendenza
});

test("trapezio: il profilo si sceglie sull'altezza massima", () => {
  const trap = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 2.5, altezzaFine: 5, larghezza: 4 });
  const alta = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 5, larghezza: 4 });
  assert.equal(trap.struttura.sezione, alta.struttura.sezione);
  assert.equal(altezzeParete({ altezza: 2.5, altezzaFine: 5 }).inclinata, true);
});

test("senza altezzaFine il risultato non cambia", () => {
  const a = calcolaParete({ ...PARAMETRI_DEFAULT });
  const b = calcolaParete({ ...PARAMETRI_DEFAULT, altezzaFine: PARAMETRI_DEFAULT.altezza });
  assert.deepEqual(a.voci, b.voci);
});

import { sommaVoci } from "./resoconto";
test("resoconto: somma le voci con stesso nome e unità", () => {
  const t = sommaVoci([
    [{ nome: "Lastre", quantita: 3, unita: "lastre" }, { nome: "Guide", quantita: 4.5, unita: "m" }],
    [{ nome: "Lastre", quantita: 2, unita: "lastre" }, { nome: "Lana", quantita: 5, unita: "m²" }],
  ]);
  assert.equal(t.find((v) => v.nome === "Lastre")?.quantita, 5);
  assert.equal(t.length, 3);
});

/* --- Regole, tratti, montante 49x27, materiali del Magazzino --- */
import { REGOLE_DEFAULT, altezzaA, regoleComplete, trattiParete } from "./index";

test("montante 49x27: spessore = guida 28 + lastre, con la schiena verso la lastra", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, tipo: "controparete", sezione: "M49x27", spessoreLastraMm: 12.5 });
  assert.equal(r.struttura.spessori.guidaMm, 28);
  assert.equal(r.struttura.spessori.montanteMm, 27);
  assert.equal(r.struttura.spessoreFinitoMm, 28 + 12.5);
  assert.equal(r.struttura.schienaVersoLastra, true);
  assert.equal(r.voci.find((v) => v.id === "guide")?.codice, "GUI-----241"); // barra da 3 m
});

test("spessore: guida + lastre su tutti i lati rivestiti", () => {
  const due = calcolaParete({ ...PARAMETRI_DEFAULT, sezione: "C75", stratiPerLato: 2, spessoreLastraMm: 12.5 });
  assert.equal(due.struttura.spessoreFinitoMm, 75 + 2 * 2 * 12.5);
  const uno = calcolaParete({ ...PARAMETRI_DEFAULT, sezione: "C75", lati: 1 });
  assert.equal(uno.struttura.spessoreFinitoMm, 75 + 12.5);
});

test("passo e profilo di partenza vengono dalle Regole e si possono cambiare", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT });
  assert.equal(r.struttura.passoCm, 60);
  assert.equal(r.struttura.sezione, "C75");
  const m = calcolaParete({ ...PARAMETRI_DEFAULT, regole: { ...REGOLE_DEFAULT, passoMontantiCm: 40, profiloParete: "C100" } });
  assert.equal(m.struttura.passoCm, 40);
  assert.equal(m.struttura.sezione, "C100");
});

test("regole: valori non validi tornano al default", () => {
  const r = regoleComplete({ passoMontantiCm: -3, sfridoPercentuale: "abc", stuccoKgMqFaccia: 0.5, profiloParete: "C99" });
  assert.equal(r.passoMontantiCm, 60);
  assert.equal(r.sfridoPercentuale, 5);
  assert.equal(r.stuccoKgMqFaccia, 0.5);
  assert.equal(r.profiloParete, "C75");
});

test("regole: stucco e nastro cambiano il consumo", () => {
  const base = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 3, larghezza: 10, sfridoPercentuale: 0 });
  const piu = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 3, larghezza: 10, sfridoPercentuale: 0, regole: { ...REGOLE_DEFAULT, stuccoKgMqFaccia: 0.5, nastroGiuntiMMqFaccia: 1.5 } });
  assert.equal(voce(base, "stucco"), 21);
  assert.equal(voce(piu, "stucco"), 30);
  assert.equal(voce(piu, "nastro-giunti"), 90);
});

test("viti: interasse delle Regole (strato singolo 25 cm) e articoli del Magazzino", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 2.7, larghezza: 4, sfridoPercentuale: 0 });
  const v = r.voci.find((x) => x.id === "viti-25")!;
  assert.equal(v.codice, "VIT-NUL-903");
  const attese = (1 / 0.6 + 2 / 2.7) * (100 / 25) * 10.8 * 2;
  assert.ok(Math.abs(v.quantita - Math.ceil(attese)) <= 1);
  const radi = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 2.7, larghezza: 4, sfridoPercentuale: 0, regole: { ...REGOLE_DEFAULT, viteInterasseStratoSingoloCm: 50 } });
  assert.ok((radi.voci.find((x) => x.id === "viti-25")!.quantita) < v.quantita);
});

test("lana dal Magazzino: spessore che sta nel profilo; con il 49x27 non ce n'è", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, sezione: "C75" });
  assert.equal(r.voci.find((v) => v.id === "lana")?.codice, "LAN-ROC-253"); // 60 mm
  const p = calcolaParete({ ...PARAMETRI_DEFAULT, tipo: "controparete", sezione: "M49x27" });
  assert.equal(p.voci.find((v) => v.id === "lana")?.codice, undefined);
  assert.ok(p.avvisi.some((a) => a.includes("non c'è lana")));
});

test("lastra scelta dal Magazzino compare nella distinta", () => {
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, lastraCodice: "LAS-GYP-368", lastraNome: "Lastra GyprocA" });
  const l = r.voci.find((v) => v.id === "lastre")!;
  assert.equal(l.codice, "LAS-GYP-368");
});

test("tratti: spiovente, trapezio con gradino e larghezza totale", () => {
  // due tratti: 2 m alti 3 m, poi 2 m alti 2 m  => area 10 m²
  const r = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 3, larghezza: 2, tratti: [{ larghezzaM: 2, altezzaM: 2 }], sfridoPercentuale: 0 });
  assert.equal(r.larghezzaTotaleM, 4);
  assert.equal(r.superficieLordaMq, 10);
  assert.ok(r.avvisi.some((a) => a.includes("gradino")));
  const G = { altezza: 3, larghezza: 2, tratti: [{ larghezzaM: 2, altezzaM: 2 }] };
  assert.equal(altezzaA(G, 1), 3);
  assert.equal(altezzaA(G, 3), 2);
  assert.equal(trattiParete(G).length, 2);
  // spiovente in un solo tratto: altezza che scende da 3 a 2
  const sp = calcolaParete({ ...PARAMETRI_DEFAULT, altezza: 3, altezzaFine: 2, larghezza: 4, sfridoPercentuale: 0 });
  assert.equal(sp.superficieLordaMq, 10);
});

test("le aperture si confrontano con la larghezza totale dei tratti", () => {
  const ok = validaParametri({ ...PARAMETRI_DEFAULT, larghezza: 1, tratti: [{ larghezzaM: 3, altezzaM: 2.7 }], aperture: [{ tipo: "porta", larghezzaM: 2, altezzaM: 2.1, quotaDavanzaleM: 0, quantita: 1 }] });
  assert.equal(ok.length, 0);
});

import { LASTRE_PREDEFINITE, cercaLastre } from "./index";

test("lastre: tutte le 41 del Magazzino, senza codici doppi", () => {
  assert.equal(LASTRE_PREDEFINITE.length, 41);
  assert.equal(new Set(LASTRE_PREDEFINITE.map((l) => l.codice)).size, 41);
});

test("ricerca lastre: nome, codice, marca, spessore e misure", () => {
  assert.equal(cercaLastre("").length, 41);
  assert.ok(cercaLastre("fireline").every((l) => l.nome.toLowerCase().includes("fireline")));
  assert.equal(cercaLastre("LAS-SIN-079").length, 1);
  assert.ok(cercaLastre("siniat 15").every((l) => l.marca === "Siniat" && l.spessoreMm === 15));
  assert.ok(cercaLastre("1200x2500").length > 5);
  assert.ok(cercaLastre("2,5 gyproc").length >= 1);
  assert.equal(cercaLastre("zzzz").length, 0);
});
