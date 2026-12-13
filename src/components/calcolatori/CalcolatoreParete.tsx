"use client";

import { useMemo, useState } from "react";
import {
  DEFINIZIONI_REGOLE,
  LASTRE_PREDEFINITE,
  LASTRA_STANDARD,
  PARAMETRI_DEFAULT,
  PROFILI,
  SEZIONI,
  altezzeParete,
  calcolaParete,
  laneCheStanno,
  profiloDi,
  superficieLastraMq,
  validaParametri,
  type Apertura,
  type LivelloFinitura,
  type ParametriParete,
  type TipoMontante,
} from "@/lib/calcoli";
import { SezioneParete, VistaFrontaleParete } from "./Disegni";
import type { MisureIniziali } from "@/lib/calcoli/iniziale";
import SalvaNelProgetto from "./SalvaNelProgetto";
import AggiungiLavorazione from "./AggiungiLavorazione";
import { useRegole } from "./useRegole";
import { Avvisi, Campo, Selettore, Spunta, TabellaVoci, aNumero, aNumeroOpz, aTesto, fmt } from "./campi";

/** Uso dentro il canvas dei materiali: senza titolo, e il risultato si aggiunge alle lavorazioni della planimetria */
export type Incorporato = { riferimento: Record<string, unknown>; onAggiunta: () => void };

type AperturaTesto = { tipo: Apertura["tipo"]; larghezza: string; altezza: string; quota: string; quantita: string };
type TrattoTesto = { larghezza: string; altezza: string; altezzaFine: string };
type Scheda = "geometria" | "composizione" | "regole";

const FINITURE: { valore: LivelloFinitura; testo: string }[] = [
  { valore: "Q1", testo: "Q1: solo riempimento giunti" },
  { valore: "Q2", testo: "Q2: standard (pitture opache)" },
  { valore: "Q3", testo: "Q3: Q2 + velo di rasatura" },
  { valore: "Q4", testo: "Q4: rasatura completa" },
];

const NOME_MONTANTE: Record<TipoMontante, string> = {
  C50: `${PROFILI.C50.nomeMontante} con guida ${PROFILI.C50.nomeGuida} (anima 50 mm)`,
  C75: `${PROFILI.C75.nomeMontante} con guida ${PROFILI.C75.nomeGuida} (anima 75 mm)`,
  C100: `${PROFILI.C100.nomeMontante} con guida ${PROFILI.C100.nomeGuida} (anima 100 mm)`,
  C150: `${PROFILI.C150.nomeMontante} con guida ${PROFILI.C150.nomeGuida} (anima 150 mm)`,
  M49x27: "Montante C 49x27 con guida U 28/30 (poco spessore: contropareti e soffitti)",
};
const TIPI_MONTANTE: TipoMontante[] = [...SEZIONI, "M49x27"];

export default function CalcolatoreParete({ tipo, progettoId, iniziale, incorporato }: { tipo: "parete" | "controparete"; progettoId?: string; iniziale?: MisureIniziali; incorporato?: Incorporato }) {
  const D = PARAMETRI_DEFAULT;
  const controparete = tipo === "controparete";
  const { regole, testi: testiRegole, predefiniti, imposta: impostaRegola, ripristina: ripristinaRegole } = useRegole();

  const [scheda, setScheda] = useState<Scheda>("geometria");

  // Geometria: il primo tratto è precompilato con le misure del muro o della stanza; si può correggere
  const [t, setT] = useState({
    altezza: iniziale?.altezza ?? aTesto(D.altezza),
    altezzaFine: iniziale?.altezzaFine ?? "",
    larghezza: iniziale?.larghezza ?? aTesto(D.larghezza),
    passo: "",
    spessoreLastra: aTesto(LASTRA_STANDARD.spessoreMm),
    superficieLastra: aTesto(superficieLastraMq(LASTRA_STANDARD)),
    strati: String(D.stratiPerLato),
    rasatura: "",
  });
  const imposta = (k: keyof typeof t) => (v: string) => setT((x) => ({ ...x, [k]: v }));
  const [altriTratti, setAltriTratti] = useState<TrattoTesto[]>([]);
  const [aperture, setAperture] = useState<AperturaTesto[]>(iniziale?.aperture ?? []);
  const [detrai, setDetrai] = useState(true);

  // Composizione
  const [sezione, setSezione] = useState<TipoMontante | "regola">("regola");
  const [dorso, setDorso] = useState<"no" | "si">("no");
  const [finitura, setFinitura] = useState<LivelloFinitura>("Q2");
  const [lana, setLana] = useState(true);
  const [lanaCodice, setLanaCodice] = useState("auto");
  const [lati, setLati] = useState<"auto" | "1" | "2">("auto");
  const [lastra, setLastra] = useState(String(LASTRE_PREDEFINITE.findIndex((l) => l.codice === LASTRA_STANDARD.codice)));

  const scegliLastra = (indice: string) => {
    setLastra(indice);
    const l = LASTRE_PREDEFINITE[Number(indice)];
    if (l) setT((x) => ({ ...x, spessoreLastra: aTesto(l.spessoreMm), superficieLastra: aTesto(Math.round(superficieLastraMq(l) * 100) / 100) }));
  };
  // se l'operatore corregge a mano spessore o superficie la lastra non è più quella del Magazzino
  const correggiLastra = (k: "spessoreLastra" | "superficieLastra") => (v: string) => {
    imposta(k)(v);
    setLastra("personalizzata");
  };
  const lastraScelta = LASTRE_PREDEFINITE[Number(lastra)];

  const aggiornaApertura = (i: number, k: keyof AperturaTesto, v: string) =>
    setAperture((l) => l.map((a, j) => (j === i ? { ...a, [k]: v } : a)));
  const aggiornaTratto = (i: number, k: keyof TrattoTesto, v: string) =>
    setAltriTratti((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const parametri: ParametriParete = useMemo(
    () => ({
      tipo,
      lati: lati === "auto" ? undefined : lati === "1" ? 1 : 2,
      altezza: aNumero(t.altezza),
      // vuoto = stessa altezza dall'inizio alla fine; compilato = altezza che cambia nel tratto
      altezzaFine: t.altezzaFine.trim() ? aNumero(t.altezzaFine) : undefined,
      larghezza: aNumero(t.larghezza),
      tratti: altriTratti.map((x) => ({
        larghezzaM: aNumero(x.larghezza),
        altezzaM: aNumero(x.altezza),
        altezzaFineM: x.altezzaFine.trim() ? aNumero(x.altezzaFine) : undefined,
      })),
      sezione: sezione === "regola" ? null : sezione,
      dorsoDorso: controparete || sezione === "M49x27" ? false : dorso === "si",
      passoMontantiCm: aNumeroOpz(t.passo),
      stratiPerLato: aNumero(t.strati),
      spessoreLastraMm: aNumero(t.spessoreLastra),
      superficieLastraMq: aNumero(t.superficieLastra),
      lastraCodice: lastraScelta?.codice,
      lastraNome: lastraScelta ? `${lastraScelta.nome}` : undefined,
      lanaCodice: lanaCodice === "auto" ? null : lanaCodice,
      sfridoPercentuale: regole.sfridoPercentuale,
      livelloFinitura: finitura,
      rasaturaKgMq: aNumeroOpz(t.rasatura),
      lana,
      regole,
      lunghezzaBarraGuidaM: regole.lunghezzaBarraGuidaM,
      interasseFissaggiGuideCm: regole.interasseFissaggiGuideCm,
      riduzioneMontanteMm: regole.riduzioneMontanteMm,
      confezioneVitiPezzi: regole.confezioneVitiPezzi,
      confezioneStuccoKg: regole.confezioneStuccoKg,
      confezioneNastroM: regole.confezioneNastroM,
      confezioneGuarnizioneM: regole.confezioneGuarnizioneM,
      aperture: aperture.map((a) => ({
        tipo: a.tipo,
        larghezzaM: aNumero(a.larghezza),
        altezzaM: aNumero(a.altezza),
        quotaDavanzaleM: a.tipo === "finestra" ? aNumero(a.quota) : 0,
        quantita: aNumero(a.quantita),
      })),
      detraiAperture: detrai,
    }),
    [t, altriTratti, sezione, dorso, finitura, lana, lanaCodice, lati, lastraScelta, regole, detrai, aperture, tipo, controparete],
  );

  const errori = useMemo(() => validaParametri(parametri), [parametri]);
  const r = useMemo(() => (errori.length === 0 ? calcolaParete(parametri) : null), [errori, parametri]);

  const titolo = controparete ? "Controparete in cartongesso" : "Parete in cartongesso";
  const s = r?.struttura;
  const G = useMemo(() => (errori.length === 0 ? altezzeParete(parametri) : null), [errori, parametri]);
  const sezioneInUso: TipoMontante = s?.sezione ?? (controparete ? regole.profiloControparete : regole.profiloParete);
  const profiloInUso = profiloDi(sezioneInUso);
  const lanePossibili = laneCheStanno(profiloInUso.animaMm);
  const datiDisegno = {
    controparete,
    altezzaMm: (G?.max ?? parametri.altezza) * 1000,
    larghezzaMm: (G?.larghezza ?? parametri.larghezza) * 1000,
    profilo: G?.inclinata ? G.tratti.map((x) => ({ larghezzaMm: x.larghezzaM * 1000, altezzaMm: x.altezzaM * 1000, altezzaFineMm: x.altezzaFineM * 1000 })) : undefined,
    passoMm: (s?.passoCm ?? regole.passoMontantiCm) * 10,
    animaMm: s ? s.spessori.sistemaMm : profiloInUso.animaMm,
    lanaMm: s && parametri.lana ? Math.min(profiloInUso.lanaMm, s.spessori.sistemaMm) : 0,
    spessoreLastraMm: parametri.spessoreLastraMm,
    stratiPerLato: parametri.stratiPerLato,
    lati: s?.spessori.lati ?? (controparete ? 1 : 2),
    dorsoDorso: s?.dorsoDorso ?? false,
    montanteSchiena: s?.schienaVersoLastra ? { larghezzaMm: 49, profonditaMm: profiloInUso.profonditaMontanteMm } : undefined,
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

  return (
    <>
      {!incorporato && <h1>{titolo}</h1>}
      <p className="muted" hidden={!!incorporato}>
        Tre schede: la geometria della superficie, la composizione (profili, lastre, lana) e le regole con i consumi
        che puoi correggere a mano. I materiali (lastre, profili, viti, lana) sono articoli del Magazzino.
      </p>

      <div className="tabs" role="tablist" style={{ marginBottom: "1rem" }}>
        {(
          [
            ["geometria", "1. Geometria"],
            ["composizione", "2. Composizione"],
            ["regole", "3. Regole"],
          ] as [Scheda, string][]
        ).map(([k, nome]) => (
          <button key={k} type="button" role="tab" aria-selected={scheda === k} className={`tab${scheda === k ? " attiva" : ""}`} onClick={() => setScheda(k)}>
            {nome}
          </button>
        ))}
      </div>

      {scheda === "geometria" && (
        <>
          <div className="card">
            <h2 style={{ marginTop: 0 }}>Geometria della superficie</h2>
            <p className="muted small">
              {iniziale?.larghezza || iniziale?.altezza ? "Precompilata con le misure del muro o della stanza: " : ""}
              puoi correggerle, per esempio per rivestire solo una porzione. Soffitto spiovente: metti anche l&apos;altezza a fine tratto. Muro a trapezio: aggiungi un
              tratto con la sua larghezza e la sua altezza.
            </p>
            <div className="form-grid">
              <Campo etichetta="Altezza" unita="m" valore={t.altezza} onChange={imposta("altezza")} />
              <Campo etichetta="Altezza a fine tratto (se diversa)" unita="m" valore={t.altezzaFine} onChange={imposta("altezzaFine")} />
              <Campo etichetta="Larghezza" unita="m" valore={t.larghezza} onChange={imposta("larghezza")} />
            </div>
            {altriTratti.map((x, i) => (
              <div className="form-grid apertura" key={i} style={{ marginTop: "1rem" }}>
                <Campo etichetta={`Tratto ${i + 2}: altezza`} unita="m" valore={x.altezza} onChange={(v) => aggiornaTratto(i, "altezza", v)} />
                <Campo etichetta="Altezza a fine tratto (se diversa)" unita="m" valore={x.altezzaFine} onChange={(v) => aggiornaTratto(i, "altezzaFine", v)} />
                <Campo etichetta="Larghezza" unita="m" valore={x.larghezza} onChange={(v) => aggiornaTratto(i, "larghezza", v)} />
                <button type="button" className="secondary" onClick={() => setAltriTratti((l) => l.filter((_, j) => j !== i))}>
                  Togli tratto
                </button>
              </div>
            ))}
            <div style={{ marginTop: "1rem" }}>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setAltriTratti((l) => {
                    const ultimo = l[l.length - 1];
                    const fine = ultimo ? ultimo.altezzaFine || ultimo.altezza : t.altezzaFine || t.altezza;
                    return [...l, { larghezza: "1", altezza: fine, altezzaFine: "" }];
                  })
                }
              >
                + Aggiungi un tratto con un&apos;altra altezza o larghezza
              </button>
            </div>
            {G && (
              <p className="muted small" style={{ marginTop: "1rem" }}>
                Larghezza totale {fmt(G.larghezza)} m, altezza {G.inclinata ? `da ${fmt(G.min)} a ${fmt(G.max)} m (media ${fmt(G.media)})` : `${fmt(G.max)} m`}, superficie {fmt(G.area)} mq.
              </p>
            )}
          </div>

          <div className="card" style={{ marginTop: "1rem" }}>
            <h3 style={{ marginTop: 0 }}>Porte e finestre {aperture.length > 0 ? `(${aperture.length})` : ""}</h3>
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
        </>
      )}

      {scheda === "composizione" && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Composizione</h2>
          <div className="form-grid">
            <Selettore
              etichetta="Tipo di montante"
              valore={sezione}
              onChange={setSezione}
              opzioni={[
                { valore: "regola", testo: `Predefinito delle Regole (${controparete ? regole.profiloControparete : regole.profiloParete})` },
                ...TIPI_MONTANTE.map((x) => ({ valore: x, testo: NOME_MONTANTE[x] })),
              ]}
              aiuto={
                sezioneInUso === "M49x27"
                  ? "Il montante sta con la schiena verso la lastra da avvitare: lo spessore del sistema è quello della guida (28 mm)."
                  : undefined
              }
            />
            {!controparete && sezioneInUso !== "M49x27" && (
              <Selettore
                etichetta="Montanti"
                valore={dorso}
                onChange={setDorso}
                opzioni={[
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
              segnaposto={`dalle Regole: ${fmt(regole.passoMontantiCm)}`}
              aiuto="Vuoto = il valore delle Regole. Rivedilo tu in base all'altezza e al carico."
            />
            <Selettore
              etichetta="Lati rivestiti"
              valore={lati}
              onChange={setLati}
              opzioni={[
                { valore: "auto", testo: `Predefinito (${controparete ? "1 lato" : "entrambi i lati"})` },
                { valore: "1", testo: "Un solo lato" },
                { valore: "2", testo: "Entrambi i lati" },
              ]}
            />
            <Campo etichetta="Strati di lastre per lato" valore={t.strati} onChange={imposta("strati")} aiuto="1 = lastra semplice, 2 = doppia lastra." />
            <Selettore
              etichetta="Lastra (dal Magazzino)"
              valore={lastra}
              onChange={scegliLastra}
              opzioni={[
                ...LASTRE_PREDEFINITE.map((l, i) => ({ valore: String(i), testo: `${l.codice} · ${l.nome}` })),
                ...(lastra === "personalizzata" ? [{ valore: "personalizzata", testo: "Misure modificate a mano" }] : []),
              ]}
            />
            <Campo etichetta="Spessore lastra" unita="mm" valore={t.spessoreLastra} onChange={correggiLastra("spessoreLastra")} />
            <Campo etichetta="Superficie lastra" unita="mq" valore={t.superficieLastra} onChange={correggiLastra("superficieLastra")} />
            <Selettore etichetta="Finitura" valore={finitura} onChange={setFinitura} opzioni={FINITURE} />
            <Spunta etichetta="Lana minerale in intercapedine" valore={lana} onChange={setLana} />
            {lana && (
              <Selettore
                etichetta="Lana (dal Magazzino)"
                valore={lanaCodice}
                onChange={setLanaCodice}
                opzioni={[
                  { valore: "auto", testo: lanePossibili[0] ? `Automatica (${lanePossibili[0].spessoreMm} mm)` : "Nessuna lana del Magazzino sta in questo profilo" },
                  ...lanePossibili.map((l) => ({ valore: l.codice, testo: `${l.codice} · ${l.nome}` })),
                ]}
              />
            )}
            <Campo
              etichetta="Rasatura (Q3/Q4)"
              unita="kg/mq per faccia"
              valore={t.rasatura}
              onChange={imposta("rasatura")}
              segnaposto={`dalle Regole: ${fmt(regole.rasaturaQ3KgMqFaccia)} (Q3), ${fmt(regole.rasaturaQ4KgMqFaccia)} (Q4)`}
              aiuto="Vuoto = il valore delle Regole."
            />
          </div>
          {r && s && (
            <p className="riepilogo" style={{ marginTop: "1rem" }}>
              <strong>Spessore finito {fmt(s.spessoreFinitoMm)} mm</strong>
              <br />
              <span className="muted">
                guida {fmt(s.spessori.guidaMm)} mm (montante {fmt(s.spessori.montanteMm)} mm dentro la guida
                {s.schienaVersoLastra ? ", schiena rivolta verso la lastra" : ""}) + {s.spessori.lati} {s.spessori.lati === 1 ? "lato" : "lati"} x {fmt(s.spessori.lastreLatoMm)} mm di lastre
              </span>
            </p>
          )}
        </div>
      )}

      {scheda === "regole" && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Regole</h2>
          <p className="muted small">
            Qui si impostano a mano i valori incerti del calcolo: consumi, interassi, passo, confezioni. Quello che vedi è il valore di partenza, e si può
            cambiare: le modifiche restano salvate in questo browser e valgono per tutti i calcoli. Campo vuoto = torna al valore di partenza.
          </p>
          {[...new Set(DEFINIZIONI_REGOLE.map((d) => d.gruppo))].map((g) => (
            <div key={g} style={{ marginTop: "1rem" }}>
              <h3>{g}</h3>
              <div className="form-grid">
                {DEFINIZIONI_REGOLE.filter((d) => d.gruppo === g).map((d) => {
                  const modificata = testiRegole[d.chiave].trim() !== predefiniti[d.chiave];
                  const aiuto = (
                    <>
                      Valore di partenza: {predefiniti[d.chiave]}
                      {d.unita ? ` ${d.unita}` : ""}
                      {d.origine === "stima" ? " (stima)" : ""}. {d.nota} {modificata && <span className="badge ok">modificata</span>}
                    </>
                  );
                  if (d.chiave === "profiloParete" || d.chiave === "profiloControparete") {
                    const ammessi = d.chiave === "profiloParete" ? SEZIONI : TIPI_MONTANTE;
                    return (
                      <Selettore
                        key={d.chiave}
                        etichetta={d.etichetta}
                        valore={testiRegole[d.chiave]}
                        onChange={(v) => impostaRegola(d.chiave, v)}
                        opzioni={ammessi.map((x) => ({ valore: x as string, testo: NOME_MONTANTE[x] }))}
                        aiuto={aiuto}
                      />
                    );
                  }
                  return (
                    <Campo
                      key={d.chiave}
                      etichetta={d.etichetta}
                      unita={d.unita}
                      valore={testiRegole[d.chiave]}
                      onChange={(v) => impostaRegola(d.chiave, v)}
                      aiuto={aiuto}
                    />
                  );
                })}
              </div>
            </div>
          ))}
          <div style={{ marginTop: "1rem" }}>
            <button type="button" className="secondary" onClick={ripristinaRegole}>
              Ripristina tutti i valori di partenza
            </button>
          </div>
        </div>
      )}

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
              {s.nomeMontante}
              {s.dorsoDorso ? " dorso-dorso" : ""}, passo {fmt(s.passoCm)} cm
            </strong>{" "}
            {(s.sezioneAutomatica || s.passoAutomatico) && <span className="badge ok">dalle Regole</span>}
            <br />
            <span className="muted">
              {s.hmaxM !== null ? `Altezza massima indicativa di tabella ${fmt(s.hmaxM)} m. ` : ""}Spessore finito {fmt(s.spessoreFinitoMm)} mm (guida {fmt(s.spessori.guidaMm)} + lastre {fmt(s.spessori.lati * s.spessori.lastreLatoMm)}). Superficie{" "}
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
            Lastre, profili, viti e lana sono articoli del Magazzino (codice nella tabella). Consumi, interassi e passo sono le Regole: i valori segnati &quot;stima&quot; non sono nei manuali. Non include
            sagome speciali, giunti di dilatazione, paraspigoli e accessori.
          </p>
          {incorporato && progettoId ? (
            <AggiungiLavorazione
              tipo={tipo}
              progettoId={progettoId}
              input={parametri}
              voci={r.voci}
              riepilogo={`${titolo}: ${fmt(r.larghezzaTotaleM)} × ${fmt(parametri.altezza)} m, ${fmt(r.superficieNettaMq)} mq`}
              riferimento={incorporato.riferimento}
              onAggiunta={incorporato.onAggiunta}
            />
          ) : (
          <SalvaNelProgetto
            tipo={tipo}
            progettoId={progettoId}
            input={parametri}
            voci={r.voci}
            riepilogo={`${titolo}: ${fmt(r.larghezzaTotaleM)} × ${fmt(parametri.altezza)} m, ${fmt(r.superficieNettaMq)} mq`}
          />
          )}
        </div>
      )}
    </>
  );
}
