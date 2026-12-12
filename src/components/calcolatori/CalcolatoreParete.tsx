"use client";

import { useMemo, useState } from "react";
import {
  LASTRE_PREDEFINITE,
  PARAMETRI_DEFAULT,
  PROFILI,
  SEZIONI,
  calcolaParete,
  superficieLastraMq,
  validaParametri,
  type Apertura,
  type LivelloFinitura,
  type ParametriParete,
  type Sezione,
} from "@/lib/calcoli";
import { SezioneParete, VistaFrontaleParete } from "./Disegni";
import type { MisureIniziali } from "@/lib/calcoli/iniziale";
import SalvaNelProgetto from "./SalvaNelProgetto";
import AggiungiLavorazione from "./AggiungiLavorazione";
import { Avvisi, Campo, Selettore, Spunta, TabellaVoci, aNumero, aNumeroOpz, aTesto, fmt } from "./campi";

/** Uso dentro il canvas dei materiali: senza titolo, e il risultato si aggiunge alle lavorazioni della planimetria */
export type Incorporato = { riferimento: Record<string, unknown>; onAggiunta: () => void };

type AperturaTesto = { tipo: Apertura["tipo"]; larghezza: string; altezza: string; quota: string; quantita: string };

const FINITURE: { valore: LivelloFinitura; testo: string }[] = [
  { valore: "Q1", testo: "Q1: solo riempimento giunti" },
  { valore: "Q2", testo: "Q2: standard (pitture opache)" },
  { valore: "Q3", testo: "Q3: Q2 + velo di rasatura" },
  { valore: "Q4", testo: "Q4: rasatura completa" },
];

export default function CalcolatoreParete({ tipo, progettoId, iniziale, incorporato }: { tipo: "parete" | "controparete"; progettoId?: string; iniziale?: MisureIniziali; incorporato?: Incorporato }) {
  const D = PARAMETRI_DEFAULT;
  const controparete = tipo === "controparete";

  const [t, setT] = useState({
    altezza: iniziale?.altezza ?? aTesto(D.altezza),
    altezzaFine: iniziale?.altezzaFine ?? "",
    larghezza: iniziale?.larghezza ?? aTesto(D.larghezza),
    passo: "",
    spessoreLastra: aTesto(D.spessoreLastraMm),
    superficieLastra: aTesto(D.superficieLastraMq),
    strati: String(D.stratiPerLato),
    sfrido: aTesto(D.sfridoPercentuale),
    rasatura: "",
    barraGuida: aTesto(D.lunghezzaBarraGuidaM),
    fissaggi: aTesto(D.interasseFissaggiGuideCm),
    riduzione: aTesto(D.riduzioneMontanteMm),
    confViti: aTesto(D.confezioneVitiPezzi),
    confStucco: aTesto(D.confezioneStuccoKg),
    confNastro: aTesto(D.confezioneNastroM),
    confGuarnizione: aTesto(D.confezioneGuarnizioneM),
  });
  const imposta = (k: keyof typeof t) => (v: string) => setT((x) => ({ ...x, [k]: v }));

  const [sezione, setSezione] = useState<Sezione | "auto">("auto");
  const [dorso, setDorso] = useState<"auto" | "si" | "no">("auto");
  const [finitura, setFinitura] = useState<LivelloFinitura>("Q2");
  const [piastrelle, setPiastrelle] = useState(false);
  const [lana, setLana] = useState(true);
  const [detrai, setDetrai] = useState(true);
  const [lastra, setLastra] = useState("0");
  const [aperture, setAperture] = useState<AperturaTesto[]>(iniziale?.aperture ?? []);

  const scegliLastra = (indice: string) => {
    setLastra(indice);
    const l = LASTRE_PREDEFINITE[Number(indice)];
    if (l) setT((x) => ({ ...x, spessoreLastra: aTesto(l.spessoreMm), superficieLastra: aTesto(superficieLastraMq(l)) }));
  };

  const parametri: ParametriParete = useMemo(
    () => ({
      tipo,
      altezza: aNumero(t.altezza),
      // vuoto = stessa altezza dall'inizio alla fine; compilato = parete a trapezio
      altezzaFine: t.altezzaFine.trim() ? aNumero(t.altezzaFine) : undefined,
      larghezza: aNumero(t.larghezza),
      sezione: sezione === "auto" ? null : sezione,
      dorsoDorso: dorso === "auto" ? null : dorso === "si",
      passoMontantiCm: aNumeroOpz(t.passo),
      piastrelle,
      stratiPerLato: aNumero(t.strati),
      spessoreLastraMm: aNumero(t.spessoreLastra),
      superficieLastraMq: aNumero(t.superficieLastra),
      sfridoPercentuale: aNumero(t.sfrido),
      livelloFinitura: finitura,
      rasaturaKgMq: aNumeroOpz(t.rasatura),
      lana,
      lunghezzaBarraGuidaM: aNumero(t.barraGuida),
      interasseFissaggiGuideCm: aNumero(t.fissaggi),
      riduzioneMontanteMm: aNumero(t.riduzione),
      confezioneVitiPezzi: aNumero(t.confViti),
      confezioneStuccoKg: aNumero(t.confStucco),
      confezioneNastroM: aNumero(t.confNastro),
      confezioneGuarnizioneM: aNumero(t.confGuarnizione),
      aperture: aperture.map((a) => ({
        tipo: a.tipo,
        larghezzaM: aNumero(a.larghezza),
        altezzaM: aNumero(a.altezza),
        quotaDavanzaleM: a.tipo === "finestra" ? aNumero(a.quota) : 0,
        quantita: aNumero(a.quantita),
      })),
      detraiAperture: detrai,
    }),
    [t, sezione, dorso, finitura, piastrelle, lana, detrai, aperture, tipo],
  );

  const errori = useMemo(() => validaParametri(parametri), [parametri]);
  const r = useMemo(() => (errori.length === 0 ? calcolaParete(parametri) : null), [errori, parametri]);

  const aggiornaApertura = (i: number, k: keyof AperturaTesto, v: string) =>
    setAperture((l) => l.map((a, j) => (j === i ? { ...a, [k]: v } : a)));

  const titolo = controparete ? "Controparete in cartongesso" : "Parete in cartongesso";
  const s = r?.struttura;
  const datiDisegno = {
    controparete,
    altezzaMm: parametri.altezza * 1000,
    larghezzaMm: parametri.larghezza * 1000,
    passoMm: (s?.passoCm ?? 60) * 10,
    animaMm: s ? PROFILI[s.sezione].animaMm : 75,
    lanaMm: s && parametri.lana ? PROFILI[s.sezione].lanaMm : 0,
    spessoreLastraMm: parametri.spessoreLastraMm,
    stratiPerLato: parametri.stratiPerLato,
    dorsoDorso: s?.dorsoDorso ?? false,
    interasseFissaggiMm: parametri.interasseFissaggiGuideCm * 10,
    riduzioneMontanteMm: parametri.riduzioneMontanteMm,
    aperture: parametri.aperture.map((a) => ({
      tipo: a.tipo,
      larghezzaMm: a.larghezzaM * 1000,
      altezzaMm: a.altezzaM * 1000,
      quotaDavanzaleMm: a.quotaDavanzaleM * 1000,
      quantita: a.quantita,
    })),
  };
  const sugg = r?.suggerimento;

  return (
    <>
      {!incorporato && <h1>{titolo}</h1>}
      <p className="muted" hidden={!!incorporato}>
        Inserisci altezza e larghezza: profilo e passo dei montanti vengono proposti in base all&apos;altezza, e tutto
        si può cambiare a mano.
      </p>

      <div className="card form-grid">
        <Campo etichetta="Altezza" unita="m" valore={t.altezza} onChange={imposta("altezza")} />
        <Campo etichetta="Altezza a fine parete (se diversa)" unita="m" valore={t.altezzaFine} onChange={imposta("altezzaFine")} />
        <Campo etichetta="Larghezza" unita="m" valore={t.larghezza} onChange={imposta("larghezza")} />
        <Selettore
          etichetta="Lastra"
          valore={lastra}
          onChange={scegliLastra}
          opzioni={LASTRE_PREDEFINITE.map((l, i) => ({ valore: String(i), testo: l.nome }))}
          aiuto="Un domani l'elenco arriverà dal magazzino."
        />
        <Campo
          etichetta="Strati di lastre per lato"
          valore={t.strati}
          onChange={imposta("strati")}
          aiuto="1 = lastra semplice, 2 = doppia lastra."
        />
        <Selettore etichetta="Finitura" valore={finitura} onChange={setFinitura} opzioni={FINITURE} />
      </div>

      <details className="card" style={{ marginTop: "1rem" }} open>
        <summary>Struttura (automatica, modificabile)</summary>
        <div className="form-grid" style={{ marginTop: "1rem" }}>
          <Selettore
            etichetta="Profilo montante"
            valore={sezione}
            onChange={setSezione}
            opzioni={[
              { valore: "auto", testo: `Automatico${sugg && !controparete ? ` (${sugg.sezione})` : ""}` },
              ...SEZIONI.map((x) => ({ valore: x, testo: `${x}/50 (anima ${PROFILI[x].animaMm} mm)` })),
            ]}
          />
          {!controparete && (
            <Selettore
              etichetta="Montanti"
              valore={dorso}
              onChange={setDorso}
              opzioni={[
                { valore: "auto", testo: `Automatico${sugg ? (sugg.dorsoDorso ? " (dorso-dorso)" : " (singoli)") : ""}` },
                { valore: "no", testo: "Singoli" },
                { valore: "si", testo: "Dorso-dorso (doppi)" },
              ]}
            />
          )}
          <Campo
            etichetta="Passo dei montanti"
            unita="cm"
            valore={t.passo}
            onChange={imposta("passo")}
            segnaposto={sugg && !controparete ? `automatico: ${sugg.passoCm}` : "automatico"}
            aiuto="Vuoto = automatico. Il manuale usa 60, 40 o 30 cm."
          />
          <Spunta
            etichetta="Piastrelle incollate"
            valore={piastrelle}
            onChange={setPiastrelle}
            aiuto="Il passo non può superare 40 cm."
          />
          <Spunta etichetta="Lana minerale in intercapedine" valore={lana} onChange={setLana} />
        </div>
      </details>

      <details className="card" style={{ marginTop: "1rem" }}>
        <summary>Porte e finestre {aperture.length > 0 ? `(${aperture.length})` : ""}</summary>
        <div style={{ marginTop: "1rem" }}>
          {aperture.map((a, i) => (
            <div className="form-grid apertura" key={i}>
              <Selettore
                etichetta="Tipo"
                valore={a.tipo}
                onChange={(v) => aggiornaApertura(i, "tipo", v)}
                opzioni={[
                  { valore: "porta", testo: "Porta" },
                  { valore: "finestra", testo: "Finestra" },
                ]}
              />
              <Campo etichetta="Larghezza" unita="m" valore={a.larghezza} onChange={(v) => aggiornaApertura(i, "larghezza", v)} />
              <Campo etichetta="Altezza" unita="m" valore={a.altezza} onChange={(v) => aggiornaApertura(i, "altezza", v)} />
              {a.tipo === "finestra" && (
                <Campo etichetta="Altezza davanzale" unita="m" valore={a.quota} onChange={(v) => aggiornaApertura(i, "quota", v)} />
              )}
              <Campo etichetta="Quantità" valore={a.quantita} onChange={(v) => aggiornaApertura(i, "quantita", v)} />
              <button type="button" className="secondary" onClick={() => setAperture((l) => l.filter((_, j) => j !== i))}>
                Togli
              </button>
            </div>
          ))}
          <button
            type="button"
            className="secondary"
            onClick={() => setAperture((l) => [...l, { tipo: "porta", larghezza: "0,9", altezza: "2,1", quota: "0,9", quantita: "1" }])}
          >
            + Aggiungi porta o finestra
          </button>
          <div style={{ marginTop: "1rem" }}>
            <Spunta
              etichetta="Togli la superficie delle aperture da lastre, stucco e lana"
              valore={detrai}
              onChange={setDetrai}
              aiuto="Spegnilo per contare vuoto per pieno (si ha più scorta)."
            />
          </div>
        </div>
      </details>

      <details className="card" style={{ marginTop: "1rem" }}>
        <summary>Altri parametri</summary>
        <div className="form-grid" style={{ marginTop: "1rem" }}>
          <Campo etichetta="Spessore lastra" unita="mm" valore={t.spessoreLastra} onChange={imposta("spessoreLastra")} />
          <Campo etichetta="Superficie lastra" unita="mq" valore={t.superficieLastra} onChange={imposta("superficieLastra")} />
          <Campo
            etichetta="Sfrido"
            unita="%"
            valore={t.sfrido}
            onChange={imposta("sfrido")}
            aiuto="Scarto su lastre, lana e viti. 0 = nessuno."
          />
          <Campo
            etichetta="Rasatura (Q3/Q4)"
            unita="kg/mq per faccia"
            valore={t.rasatura}
            onChange={imposta("rasatura")}
            segnaposto="stima automatica"
            aiuto="Stima: nessun produttore dà un valore. Vuoto = Q3 0,5 e Q4 1,5."
          />
          <Campo etichetta="Barra guida" unita="m" valore={t.barraGuida} onChange={imposta("barraGuida")} />
          <Campo etichetta="Interasse fissaggi guide" unita="cm" valore={t.fissaggi} onChange={imposta("fissaggi")} />
          <Campo
            etichetta="Riduzione del montante"
            unita="mm"
            valore={t.riduzione}
            onChange={imposta("riduzione")}
            aiuto="Il montante si taglia più corto per entrare nelle guide (15 mm)."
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

      {r && s && (
        <div className="card" style={{ marginTop: "1rem" }}>
          <h2>Risultato</h2>
          <p className="riepilogo">
            <strong>
              {s.sezione}/50{s.dorsoDorso ? " dorso-dorso" : ""}, passo {fmt(s.passoCm)} cm
            </strong>{" "}
            {(s.sezioneAutomatica || s.passoAutomatico || s.dorsoAutomatico) && <span className="badge ok">proposto</span>}
            <br />
            <span className="muted">
              {s.hmaxM !== null ? `Altezza massima ${fmt(s.hmaxM)} m. ` : ""}Spessore parete finita {fmt(s.spessoreFinitoMm)} mm. Superficie{" "}
              {fmt(r.superficieNettaMq)} mq
              {r.superficieNettaMq !== r.superficieLordaMq ? ` (lorda ${fmt(r.superficieLordaMq)} mq)` : ""}.
            </span>
          </p>
          <div className="disegni">
            <VistaFrontaleParete {...datiDisegno} />
            <SezioneParete {...datiDisegno} />
          </div>
          <TabellaVoci voci={r.voci} />
          <Avvisi avvisi={r.avvisi} />
          <p className="muted small" style={{ marginTop: "1rem" }}>
            Altezze massime, consumi, profili, interassi e regole di posa: valori medi di manuali tecnici di posa. I valori segnati &quot;stima&quot; non sono nei manuali. Non include sagome speciali, giunti di dilatazione,
            paraspigoli e accessori.
          </p>
          {incorporato && progettoId ? (
            <AggiungiLavorazione
              tipo={tipo}
              progettoId={progettoId}
              input={parametri}
              voci={r.voci}
              riepilogo={`${titolo}: ${fmt(parametri.larghezza)} × ${fmt(parametri.altezza)} m, ${fmt(r.superficieNettaMq)} mq`}
              riferimento={incorporato.riferimento}
              ingombroMm={s?.spessoreFinitoMm}
              onAggiunta={incorporato.onAggiunta}
            />
          ) : (
          <SalvaNelProgetto
            tipo={tipo}
            progettoId={progettoId}
            input={parametri}
            voci={r.voci}
            riepilogo={`${titolo}: ${fmt(parametri.larghezza)} × ${fmt(parametri.altezza)} m, ${fmt(r.superficieNettaMq)} mq`}
          />
          )}
        </div>
      )}
    </>
  );
}
