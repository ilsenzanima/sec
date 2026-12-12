import { test } from "node:test";
import assert from "node:assert/strict";
import { progettoVuoto, creaStanza } from "./progetto";
import { areaNettaM2, misureNetteM, trattoFacciaM, type Ingombro } from "./ingombri";

// Stanza 3 x 3 m, muri da 10 cm (predefinito, centrati sulla linea dei punti)
function stanza3x3() {
  const prog = progettoVuoto();
  const s = creaStanza("T", [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 3 }, { x: 0, y: 3 }], "manuale");
  s.muri = ["m0", "m1", "m2", "m3"];
  prog.stanze.push(s);
  return { prog, s };
}
const vicino = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("senza ingombri: netta = 3 - mezzo muro per lato = 2,90", () => {
  const { prog, s } = stanza3x3();
  for (let i = 0; i < 4; i++) {
    const m = misureNetteM(prog, s, i, []);
    vicino(m.lungM, 2.9);
    vicino(m.internaM, 2.9);
    vicino(m.spessoreMuroM, 0.1);
  }
});

test("una controparete da 6,25 cm sul lato sinistro (lato 3)", () => {
  const { prog, s } = stanza3x3();
  const ing: Ingombro[] = [{ id: "a", stanzaId: s.id, lato: 3, spessoreM: 0.0625, priorita: 0 }];
  // il lato sinistro: arriva fino ai muri vicini, 2,90 sia sul muro sia sulla faccia finita
  vicino(misureNetteM(prog, s, 3, ing).lungM, 2.9);
  vicino(misureNetteM(prog, s, 3, ing).internaM, 2.9);
  // sopra e sotto: tolgono anche lo spessore della controparete
  vicino(misureNetteM(prog, s, 0, ing).internaM, 2.9 - 0.0625);
  vicino(misureNetteM(prog, s, 2, ing).lungM, 2.9 - 0.0625);
  // il lato opposto non cambia
  vicino(misureNetteM(prog, s, 1, ing).internaM, 2.9);
});

test("due contropareti ad angolo: la più nuova si accorcia dello spessore della prima", () => {
  const { prog, s } = stanza3x3();
  const ing: Ingombro[] = [
    { id: "a", stanzaId: s.id, lato: 3, spessoreM: 0.0625, priorita: 0 },
    { id: "b", stanzaId: s.id, lato: 2, spessoreM: 0.1, priorita: 1 },
  ];
  // la vecchia (sinistra) non si accorcia; la nuova (sotto) sì, di 6,25 cm
  vicino(misureNetteM(prog, s, 3, ing).internaM, 2.9);
  vicino(misureNetteM(prog, s, 2, ing).lungM, 2.9 - 0.0625);
  vicino(misureNetteM(prog, s, 2, ing).internaM, 2.9 - 0.0625);
  // il tratto del lato sinistro sulla faccia finita parte dal muro in basso (non dalla fascia nuova)
  const t = trattoFacciaM(prog, s, 3, 0.05 + 0.0625, 0, ing)!;
  vicino(Math.abs(t[0].y - t[1].y), 2.9);
});

test("area netta: stanza 3x3, muri 10 cm, una controparete da 10 cm = 2,9 x 2,8", () => {
  const { prog, s } = stanza3x3();
  const senza = areaNettaM2(prog, s, [])!;
  vicino(senza.areaM2, 2.9 * 2.9);
  vicino(senza.perimetroM, 4 * 2.9);
  const con = areaNettaM2(prog, s, [{ id: "a", stanzaId: s.id, lato: 3, spessoreM: 0.1, priorita: 0 }])!;
  vicino(con.areaM2, 2.8 * 2.9);
  vicino(con.perimetroM, 2 * (2.8 + 2.9));
});
