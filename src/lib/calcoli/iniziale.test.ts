import assert from "node:assert/strict";
import test from "node:test";
import { misureValide } from "./iniziale";

test("misure iniziali: accetta numeri positivi e scarta il resto", () => {
  const m = misureValide({ larghezza: "4,2", altezza: "-1", lunghezza: "abc" });
  assert.deepEqual(m, { larghezza: "4.2" });
});

test("misure iniziali: aperture valide e scartate", () => {
  const m = misureValide({ aperture: "porta:0.9:2.1:0|finestra:1.2:1.2:0.9|muro:1:1:1|porta:0:2:0" });
  assert.equal(m.aperture?.length, 2);
  assert.equal(m.aperture?.[1].quota, "0.9");
});
