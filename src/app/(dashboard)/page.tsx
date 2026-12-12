import Link from "next/link";

const tools = [
  {
    href: "/progetti",
    title: "Progetti",
    icona: <path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />,
    text: "Raccogli in un progetto (es. Casa Rossi) i rilievi delle stanze e i calcoli di cartongesso.",
    pronto: true,
  },
  {
    href: "/lastre",
    title: "Lastre",
    icona: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M4 9h16M4 15h16M12 3v18" /></>,
    text: "Calcola quante lastre servono per pareti e controsoffitti.",
    pronto: true,
  },
];

export default function HomePage() {
  return (
    <>
      <h1>Dashboard</h1>
      <p className="muted intro">Scegli uno strumento di calcolo.</p>
      <div className="onda" aria-hidden="true" />
      <div className="grid">
        {tools.map((t) => (
          <Link key={t.href} href={t.href} className="card tool">
            <div className="tool-testa">
              <span className="tool-icona">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {t.icona}
                </svg>
              </span>
              <h2>{t.title}</h2>
            </div>
            <p className="muted">{t.text}</p>
            {!("pronto" in t) && <span className="badge">In arrivo</span>}
          </Link>
        ))}
      </div>
    </>
  );
}
