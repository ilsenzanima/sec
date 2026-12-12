/**
 * Resoconto complessivo: somma le voci di più lavorazioni (stesso nome e stessa unità).
 * Solo funzioni pure. Le quantità sommate sono quelle già arrotondate di ogni lavorazione,
 * quindi il totale può essere un poco più alto di un calcolo unico (stima prudente).
 */
export type VoceSemplice = { nome: string; quantita: number; unita: string };

export function sommaVoci(liste: VoceSemplice[][]): VoceSemplice[] {
  const mappa = new Map<string, VoceSemplice>();
  for (const voci of liste) {
    for (const v of voci) {
      const k = `${v.nome}|${v.unita}`;
      const x = mappa.get(k);
      if (x) x.quantita += v.quantita;
      else mappa.set(k, { ...v });
    }
  }
  return [...mappa.values()].map((v) => ({ ...v, quantita: Math.round(v.quantita * 100) / 100 }));
}
