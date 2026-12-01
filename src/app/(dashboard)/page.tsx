import Link from "next/link";

const tools = [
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
            <span className="badge">In arrivo</span>
          </Link>
        ))}
      </div>
    </>
  );
}
