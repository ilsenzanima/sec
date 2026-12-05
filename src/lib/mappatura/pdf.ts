import { costruisciPiantina, fmtMetri, fmtMq, type Punto } from "./geometria";

// Esporta la piantina in PDF (A4 verticale), disegnata in vettoriale.
// jsPDF viene caricato solo quando serve, per non appesantire la pagina.
export async function esportaPdf(
  punti: Punto[],
  nomeStanza: string,
  metodo: string,
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  const titolo = nomeStanza.trim() || "Piantina stanza";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(titolo, 15, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(
    `Data: ${new Date().toLocaleDateString("it-IT")}  ·  Rilievo: ${metodo}`,
    15,
    27,
  );
  doc.setTextColor(0);

  // Riquadro del disegno: 180 x 170 mm sotto il titolo
  const X0 = 15;
  const Y0 = 35;
  const p = costruisciPiantina(punti, 180, 170, 22, 6);

  doc.setFillColor(232, 240, 255);
  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(0.8);
  // poligono pieno: lines() usa spostamenti relativi
  const rel = p.punti.map((q, i) => {
    const prec = i === 0 ? q : p.punti[i - 1];
    return [q.x - prec.x, q.y - prec.y];
  });
  rel.shift();
  rel.push([p.punti[0].x - p.punti[p.punti.length - 1].x, p.punti[0].y - p.punti[p.punti.length - 1].y]);
  doc.lines(rel, X0 + p.punti[0].x, Y0 + p.punti[0].y, [1, 1], "FD", true);

  // Quote dei lati
  doc.setFontSize(9);
  doc.setTextColor(28, 37, 48);
  p.lati.forEach((l) => {
    doc.text(fmtMetri(l.lunghezza), X0 + l.testo.x, Y0 + l.testo.y, {
      align: "center",
      angle: -l.testo.angolo, // jsPDF ruota in senso antiorario
      baseline: "middle",
    });
  });

  // Area al centro (media dei vertici)
  const cx = p.punti.reduce((s, q) => s + q.x, 0) / p.punti.length;
  const cy = p.punti.reduce((s, q) => s + q.y, 0) / p.punti.length;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(fmtMq(p.area), X0 + cx, Y0 + cy, { align: "center" });

  // Riepilogo
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`Area: ${fmtMq(p.area)}`, 15, 220);
  doc.text(`Perimetro: ${fmtMetri(p.perimetro)}`, 15, 227);
  doc.text(`Lati: ${p.lati.length}`, 15, 234);

  doc.setFontSize(8);
  doc.setTextColor(120);
  doc.text(
    "Piantina schematica da rilievo con smartphone: precisione indicativa (circa 1-3 cm in buone condizioni). Verificare le misure critiche con il metro.",
    15,
    285,
    { maxWidth: 180 },
  );

  const nomeFile = titolo.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "piantina";
  doc.save(`${nomeFile}.pdf`);
}
