import Link from "next/link";

// Elenco dei calcolatori di lastre / cartongesso
const calcolatori = [
  { href: "/lastre/parete", titolo: "Parete", testo: "Lastre, guide, montanti, viti e isolante di una parete in cartongesso." },
  { href: "/lastre/controparete", titolo: "Controparete", testo: "Rivestimento di un muro esistente con struttura e lastre." },
  { href: "/lastre/controsoffitto", titolo: "Controsoffitto", testo: "Lastre, profili, pendini e viti di un controsoffitto." },
];

export default function LastrePage() {
  return (
    <>
      <h1>Lastre</h1>
      <p className="muted">Scegli cosa vuoi calcolare. I valori vengono suggeriti in base alle misure e puoi sempre cambiarli a mano.</p>
      <div className="grid">
        {calcolatori.map((c) => (
          <Link key={c.href} href={c.href} className="card tool">
            <h2>{c.titolo}</h2>
            <p className="muted">{c.testo}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
