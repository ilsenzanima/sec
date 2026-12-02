import Link from "next/link";

const tools = [
  {
    href: "/parete",
    title: "Parete in cartongesso",
    text: "Inserisci altezza e larghezza e ottieni guide, montanti, lastre e viti.",
    pronto: true,
  },
  {
    href: "/controparete",
    title: "Controparete in cartongesso",
    text: "Rivestimento di un muro esistente: profili, lastre, viti, lana e stucco.",
    pronto: true,
  },
  {
    href: "/controsoffitto",
    title: "Controsoffitto in cartongesso",
    text: "Profili, pendini, lastre e viti a orditura singola o doppia.",
    pronto: true,
  },
  {
    href: "/lastre",
    title: "Lastre",
    text: "Calcola quante lastre servono per pareti e controsoffitti.",
  },
  {
    href: "/viti-struttura",
    title: "Viti e struttura",
    text: "Calcola viti, montanti e guide della struttura.",
  },
];

export default function HomePage() {
  return (
    <>
      <h1>Dashboard</h1>
      <p className="muted">Scegli uno strumento di calcolo.</p>
      <div className="grid">
        {tools.map((t) => (
          <Link key={t.href} href={t.href} className="card tool">
            <h2>{t.title}</h2>
            <p className="muted">{t.text}</p>
            {"pronto" in t && t.pronto ? (
              <span className="badge ok">Disponibile</span>
            ) : (
              <span className="badge">In arrivo</span>
            )}
          </Link>
        ))}
      </div>
    </>
  );
}
