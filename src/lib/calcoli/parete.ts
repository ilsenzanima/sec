/**
 * Calcolo materiali per una parete in cartongesso.
 *
 * Sono solo funzioni pure (niente React, niente database): così la stessa
 * logica si può usare nella pagina e, in futuro, anche da una API richiamata
 * dal magazzino principale.
 *
 * Tutte le misure in ingresso sono in METRI (o metri quadri), tranne dove
 * il nome del campo dice altrimenti (es. passoMontantiCm).
 */

export type ParametriParete = {
  /** Altezza della parete (m) */
  altezza: number;
  /** Larghezza (lunghezza) della parete (m) */
  larghezza: number;
  /** Interasse tra i montanti (cm). Il manuale Knauf indica 60 / 40 / 30. */
  passoMontantiCm: number;
  /** Superficie di una lastra (mq). Default 3 mq (es. 1,20 x 2,50 m). */
  superficieLastraMq: number;
  /** Lati rivestiti: 1 (solo un lato, controparete) o 2 (parete). */
  lati: 1 | 2;
  /** Numero di lastre sovrapposte per lato (1 = semplice, 2 = doppia lastra). */
  stratiPerLato: number;
  /** Sfrido/scarto in percentuale sulle lastre (0 = nessuno). */
  sfridoPercentuale: number;
  /** Lunghezza commerciale di una barra di guida (m). */
  lunghezzaBarraGuidaM: number;
  /** Lunghezza commerciale di una barra di montante (m). */
  lunghezzaBarraMontanteM: number;
  /** Interasse delle viti sulle lastre (cm). Il manuale Knauf: 25 cm. */
  interasseVitiCm: number;
  /** Interasse dei fissaggi delle guide a pavimento/soffitto (cm). Manuale: max 50 cm. */
  interasseFissaggiGuideCm: number;
  /** Riduzione della lunghezza del montante per inserirlo nelle guide (mm). Manuale: 15 mm. */
  riduzioneMontanteMm: number;
};

export const PARAMETRI_DEFAULT: ParametriParete = {
  altezza: 2.7,
  larghezza: 4,
  passoMontantiCm: 60,
  superficieLastraMq: 3,
  lati: 2,
  stratiPerLato: 1,
  sfridoPercentuale: 0,
  lunghezzaBarraGuidaM: 3,
  lunghezzaBarraMontanteM: 3,
  interasseVitiCm: 25,
  interasseFissaggiGuideCm: 50,
  riduzioneMontanteMm: 15,
};

export type RisultatoParete = {
  superficieMq: number;
  guide: {
    /** Lunghezza totale = base superiore + base inferiore (m) */
    lunghezzaTotaleM: number;
    barre: number;
  };
  montanti: {
    quantita: number;
    /** Lunghezza di ogni montante (m) */
    lunghezzaCadaunoM: number;
    lunghezzaTotaleM: number;
    /** Barre commerciali necessarie (con più montanti ricavati da una barra se possibile) */
    barre: number;
  };
  lastre: {
    /** Superficie da rivestire, contando lati e strati (mq) */
    superficieDaCoprireMq: number;
    /** Numero di lastre arrotondato per eccesso */
    quantita: number;
  };
  viti: {
    /** Viti per le lastre (stima) */
    perLastre: number;
    /** Fissaggi (tasselli) delle guide a pavimento e soffitto (stima) */
    fissaggiGuide: number;
  };
};

/** Arrotonda a 2 decimali per mostrare numeri puliti. */
const arrotonda = (n: number) => Math.round(n * 100) / 100;

/** Controlla i dati e restituisce un elenco di messaggi di errore (vuoto = tutto ok). */
export function validaParametri(p: ParametriParete): string[] {
  const errori: string[] = [];
  const positivo = (valore: number, nome: string) => {
    if (!Number.isFinite(valore) || valore <= 0) {
      errori.push(`${nome} deve essere un numero maggiore di zero.`);
    }
  };
  positivo(p.altezza, "L'altezza");
  positivo(p.larghezza, "La larghezza");
  positivo(p.passoMontantiCm, "Il passo dei montanti");
  positivo(p.superficieLastraMq, "La superficie della lastra");
  positivo(p.lunghezzaBarraGuidaM, "La lunghezza della barra di guida");
  positivo(p.lunghezzaBarraMontanteM, "La lunghezza della barra di montante");
  positivo(p.interasseVitiCm, "L'interasse delle viti");
  positivo(p.interasseFissaggiGuideCm, "L'interasse dei fissaggi delle guide");
  if (!Number.isInteger(p.stratiPerLato) || p.stratiPerLato < 1) {
    errori.push("Gli strati di lastre per lato devono essere almeno 1.");
  }
  if (!Number.isFinite(p.sfridoPercentuale) || p.sfridoPercentuale < 0) {
    errori.push("Lo sfrido non può essere negativo.");
  }
  if (!Number.isFinite(p.riduzioneMontanteMm) || p.riduzioneMontanteMm < 0) {
    errori.push("La riduzione del montante non può essere negativa.");
  }
  if (
    Number.isFinite(p.altezza) &&
    p.altezza > 0 &&
    p.riduzioneMontanteMm / 1000 >= p.altezza
  ) {
    errori.push("La riduzione del montante è più grande dell'altezza.");
  }
  return errori;
}

/**
 * Calcola i materiali della parete.
 * Lancia un errore se i dati non sono validi (usa prima validaParametri).
 */
export function calcolaParete(p: ParametriParete): RisultatoParete {
  const errori = validaParametri(p);
  if (errori.length > 0) throw new Error(errori.join(" "));

  const superficie = p.altezza * p.larghezza;

  // GUIDE: base superiore + base inferiore = 2 x larghezza
  const guideTotaleM = 2 * p.larghezza;
  const guideBarre = Math.ceil(guideTotaleM / p.lunghezzaBarraGuidaM - 1e-9);

  // MONTANTI: lunghezza = altezza meno la riduzione per l'inserimento nelle guide.
  // Quantità = larghezza / passo (arrotondata per eccesso) + 1: gli intervalli tra i montanti
  // sono larghezza/passo, quindi i montanti sono uno in più (inizio e fine compresi).
  const montanteM = p.altezza - p.riduzioneMontanteMm / 1000;
  const passoM = p.passoMontantiCm / 100;
  const montantiQta = Math.ceil(p.larghezza / passoM - 1e-9) + 1;
  // Quanti montanti si ricavano da una barra intera (almeno 1; se il montante è più lungo
  // della barra servirebbe giuntare: in quel caso si contano le barre per lunghezza totale).
  const perBarra = Math.floor(p.lunghezzaBarraMontanteM / montanteM + 1e-9);
  const montantiBarre =
    perBarra >= 1
      ? Math.ceil(montantiQta / perBarra)
      : Math.ceil((montantiQta * montanteM) / p.lunghezzaBarraMontanteM - 1e-9);

  // LASTRE: superficie x lati x strati / superficie lastra, arrotondato per eccesso.
  const daCoprire = superficie * p.lati * p.stratiPerLato;
  const lastre = Math.ceil(
    (daCoprire * (1 + p.sfridoPercentuale / 100)) / p.superficieLastraMq - 1e-9,
  );

  // VITI (stima): ogni montante viene avvitato ogni "interasse viti" lungo l'altezza,
  // più una fila di viti lungo le due guide. Il tutto per ogni faccia (lato x strato).
  const interasseViti = p.interasseVitiCm / 100;
  const vitiPerFaccia =
    montantiQta * (p.altezza / interasseViti) + guideTotaleM / interasseViti;
  const viti = Math.ceil(vitiPerFaccia * p.lati * p.stratiPerLato);

  // FISSAGGI GUIDE: uno ogni "interasse fissaggi" per ognuna delle due guide, più uno finale.
  const perGuida = Math.ceil(p.larghezza / (p.interasseFissaggiGuideCm / 100) - 1e-9) + 1;
  const fissaggi = perGuida * 2;

  return {
    superficieMq: arrotonda(superficie),
    guide: { lunghezzaTotaleM: arrotonda(guideTotaleM), barre: guideBarre },
    montanti: {
      quantita: montantiQta,
      lunghezzaCadaunoM: arrotonda(montanteM),
      lunghezzaTotaleM: arrotonda(montantiQta * montanteM),
      barre: montantiBarre,
    },
    lastre: { superficieDaCoprireMq: arrotonda(daCoprire), quantita: lastre },
    viti: { perLastre: viti, fissaggiGuide: fissaggi },
  };
}
