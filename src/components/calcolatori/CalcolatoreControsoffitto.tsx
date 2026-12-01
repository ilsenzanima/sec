"use client";

import { useMemo, useState } from "react";
import {
  LASTRE_PREDEFINITE,
  PARAMETRI_CONTROSOFFITTO_DEFAULT,
  calcolaControsoffitto,
  superficieLastraMq,
  validaParametriControsoffitto,
  type LivelloFinitura,
  type ParametriControsoffitto,
  type SistemaControsoffitto,
} from "@/lib/calcoli";
import { Avvisi, Campo, Selettore, TabellaVoci, aNumero, aNumeroOpz, aTesto, fmt } from "./campi";

export default function CalcolatoreControsoffitto() {
  const D = PARAMETRI_CONTROSOFFITTO_DEFAULT;
  const [t, setT] = useState({
    larghezza: aTesto(D.larghezza),
    lunghezza: aTesto(D.lunghezza),
    strati: String(D.stratiLastre),
    spessoreLastra: aTesto(D.spessoreLastraMm),
    superficieLastra: aTesto(D.superficieLastraMq),
    sfrido: aTesto(D.sfridoPercentuale),
    sovraccarico: aTesto(D.sovraccaricoKgMq),
    secondari: "",
    primari: "",
    pendini: "",
    barra: aTesto(D.lunghezzaBarraProfiloM),
    rasatura: "",
    confViti: aTesto(D.confezioneVitiPezzi),
    confStucco: aTesto(D.confezioneStuccoKg),
    confNastro: aTesto(D.confezioneNastroM),
    confGuarnizione: aTesto(D.confezioneGuarnizioneM),
  });
  const imposta = (k: keyof typeof t) => (v: string) => setT((x) => ({ ...x, [k]: v }));
  const [sistema, setSistema] = useState<SistemaControsoffitto>("D111");
  const [finitura, setFinitura] = useState<LivelloFinitura>("Q2");
  const [lastra, setLastra] = useState("0");

  const scegliLastra = (indice: string) => {
    setLastra(indice);
    const l = LASTRE_PREDEFINITE[Number(indice)];
    if (l) setT((x) => ({ ...x, spessoreLastra: aTesto(l.spessoreMm), superficieLastra: aTesto(superficieLastraMq(l)) }));
  };

  const parametri: ParametriControsoffitto = useMemo(
    () => ({
      sistema,
      larghezza: aNumero(t.larghezza),
      lunghezza: aNumero(t.lunghezza),
      stratiLastre: aNumero(t.strati),
      spessoreLastraMm: aNumero(t.spessoreLastra),
      superficieLastraMq: aNumero(t.superficieLastra),
      sfridoPercentuale: aNumero(t.sfrido),
      sovraccaricoKgMq: aNumero(t.sovraccarico),
      interasseSecondariMm: aNumeroOpz(t.secondari),
      interassePrimariMm: aNumeroOpz(t.primari),
      distanzaPendiniMm: aNumeroOpz(t.pendini),
      lunghezzaBarraProfiloM: aNumero(t.barra),
      livelloFinitura: finitura,
      rasaturaKgMq: aNumeroOpz(t.rasatura),
      confezioneVitiPezzi: aNumero(t.confViti),
      confezioneStuccoKg: aNumero(t.confStucco),
      confezioneNastroM: aNumero(t.confNastro),
      confezioneGuarnizioneM: aNumero(t.confGuarnizione),
    }),
    [t, sistema, finitura],
  );
  const errori = useMemo(() => validaParametriControsoffitto(parametri), [parametri]);
  const r = useMemo(() => (errori.length === 0 ? calcolaControsoffitto(parametri) : null), [errori, parametri]);

  return (
    <>
      <h1>Controsoffitto in cartongesso</h1>
      <p className="muted">
        Inserisci le misure della stanza: interassi di profili e pendini vengono proposti in base al peso, e si possono
        modificare.
      </p>

      <div className="card form-grid">
        <Campo etichetta="Larghezza" unita="m" valore={t.larghezza} onChange={imposta("larghezza")} />
        <Campo etichetta="Lunghezza" unita="m" valore={t.lunghezza} onChange={imposta("lunghezza")} />
        <Selettore
          etichetta="Sistema"
          valore={sistema}
          onChange={setSistema}
          opzioni={[
            { valore: "D111", testo: "D111: orditura singola (aderente o poco ribassato)" },
            { valore: "D112", testo: "D112: doppia orditura (ribassato)" },
          ]}
        />
        <Selettore
          etichetta="Lastra"
          valore={lastra}
          onChange={scegliLastra}
          opzioni={LASTRE_PREDEFINITE.map((l, i) => ({ valore: String(i), testo: l.nome }))}
        />
        <Campo etichetta="Strati di lastre" valore={t.strati} onChange={imposta("strati")} />
        <Campo
          etichetta="Carichi aggiuntivi"
          unita="kg/mq"
          valore={t.sovraccarico}
          onChange={imposta("sovraccarico")}
          aiuto="Isolante, faretti, impianti appesi."
        />
        <Selettore
          etichetta="Finitura"
          valore={finitura}
          onChange={setFinitura}
          opzioni={[
            { valore: "Q1", testo: "Q1" },
            { valore: "Q2", testo: "Q2: standard" },
            { valore: "Q3", testo: "Q3" },
            { valore: "Q4", testo: "Q4" },
          ]}
        />
      </div>

      <details className="card" style={{ marginTop: "1rem" }}>
        <summary>Interassi (automatici, modificabili)</summary>
        <div className="form-grid" style={{ marginTop: "1rem" }}>
          <Campo
            etichetta="Interasse profili secondari"
            unita="mm"
            valore={t.secondari}
            onChange={imposta("secondari")}
            segnaposto="automatico: 500"
            aiuto="500 mm con lastre avvitate in trasversale, 400 mm in longitudinale."
          />
          {sistema === "D112" && (
            <Campo
              etichetta="Interasse profili primari"
              unita="mm"
              valore={t.primari}
              onChange={imposta("primari")}
              segnaposto={r?.interassi.primariMm ? `automatico: ${r.interassi.primariMm}` : "automatico"}
            />
          )}
          <Campo
            etichetta="Distanza pendini"
            unita="mm"
            valore={t.pendini}
            onChange={imposta("pendini")}
            segnaposto={r ? `automatico: ${r.interassi.pendiniMm}` : "automatico"}
            aiuto="Dalla tabella Knauf in base alla classe di carico."
          />
        </div>
      </details>

      <details className="card" style={{ marginTop: "1rem" }}>
        <summary>Altri parametri</summary>
        <div className="form-grid" style={{ marginTop: "1rem" }}>
          <Campo etichetta="Spessore lastra" unita="mm" valore={t.spessoreLastra} onChange={imposta("spessoreLastra")} />
          <Campo etichetta="Superficie lastra" unita="mq" valore={t.superficieLastra} onChange={imposta("superficieLastra")} />
          <Campo etichetta="Sfrido" unita="%" valore={t.sfrido} onChange={imposta("sfrido")} />
          <Campo etichetta="Barra dei profili" unita="m" valore={t.barra} onChange={imposta("barra")} />
          <Campo
            etichetta="Rasatura (Q3/Q4)"
            unita="kg/mq"
            valore={t.rasatura}
            onChange={imposta("rasatura")}
            segnaposto="stima automatica"
          />
          <Campo etichetta="Viti per confezione" unita="pz" valore={t.confViti} onChange={imposta("confViti")} />
          <Campo etichetta="Stucco per confezione" unita="kg" valore={t.confStucco} onChange={imposta("confStucco")} />
          <Campo etichetta="Rotolo di nastro giunti" unita="m" valore={t.confNastro} onChange={imposta("confNastro")} />
          <Campo etichetta="Rotolo di guarnizione" unita="m" valore={t.confGuarnizione} onChange={imposta("confGuarnizione")} />
        </div>
      </details>

      {errori.length > 0 && (
        <div className="error" style={{ marginTop: "1rem" }}>
          {errori.map((e) => (
            <div key={e}>{e}</div>
          ))}
        </div>
      )}

      {r && (
        <div className="card" style={{ marginTop: "1rem" }}>
          <h2>Risultato</h2>
          <p className="riepilogo">
            <strong>
              {fmt(r.superficieMq)} mq, classe di carico {r.classeCarico ?? "oltre 65"} kg/mq
            </strong>{" "}
            <span className="muted">(peso stimato {fmt(r.pesoStimatoKgMq)} kg/mq)</span>
            <br />
            <span className="muted">
              Profili secondari ogni {r.interassi.secondariMm} mm
              {r.interassi.primariMm ? `, primari ogni ${r.interassi.primariMm} mm` : ""}, pendini ogni {r.interassi.pendiniMm} mm.
            </span>
          </p>
          <TabellaVoci voci={r.voci} />
          <Avvisi avvisi={r.avvisi} />
          <p className="muted small" style={{ marginTop: "1rem" }}>
            Interassi: scheda Knauf D11. Stucco, nastro e viti: consumi Siniat e interassi Knauf. I valori &quot;stima&quot; non sono
            nei manuali. Non include botole, velette, giunti di dilatazione e requisiti di fuoco/acustica.
          </p>
        </div>
      )}
    </>
  );
}
