import assert from "node:assert/strict";
import test from "node:test";
import { ALTEZZA_DEFAULT, altezzaBase, altezzeAngoliDi, creaStanza, impostaAltezzaAngolo } from "./progetto";

const quadrato = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];

test("una stanza nuova ha altezza 2,50 m", () => {
  const s = creaStanza("Prova", quadrato, "editor");
  assert.equal(s.altezza, ALTEZZA_DEFAULT);
  assert.equal(ALTEZZA_DEFAULT, 2.5);
});

test("una stanza salvata senza altezza conta 2,50 m ovunque", () => {
  const { altezza: _a, ...senza } = creaStanza("Vecchia", quadrato, "editor");
  void _a;
  assert.equal(altezzaBase(senza), 2.5);
  assert.deepEqual(altezzeAngoliDi(senza), [2.5, 2.5, 2.5, 2.5]);
});

test("altezza di un solo angolo: nasce la spiovenza, e se si rimette uguale torna uniforme", () => {
  let s = creaStanza("Mansarda", quadrato, "editor");
  s = impostaAltezzaAngolo(s, 2, 3.1);
  assert.deepEqual(altezzeAngoliDi(s), [2.5, 2.5, 3.1, 2.5]);
  assert.equal(s.altezza, 2.5);
  s = impostaAltezzaAngolo(s, 2, 2.5);
  assert.equal(s.altezzeAngoli, undefined);
  assert.equal(s.altezza, 2.5);
});
