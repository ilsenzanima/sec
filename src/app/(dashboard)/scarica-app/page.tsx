// Pagina pubblica nel menu: link all'APK Android (file in public/app/, pubblicato dal workflow GitHub)
export default function ScaricaAppPage() {
  return (
    <>
      <h1>Scarica app Android</h1>
      <div className="card">
        <p>
          L&apos;app apre questo stesso sito e aggiunge la <strong>misura AR nativa</strong> (ARCore)
          per lo strumento &quot;Mappatura stanza&quot;. Il sito si aggiorna da solo; l&apos;app
          ti avvisa quando esce una nuova versione.
        </p>
        <p>
          <a href="/app/strumenti-di-calcolo.apk" download>
            <button type="button">Scarica l&apos;APK</button>
          </a>
        </p>
        <ol>
          <li>Apri questa pagina dal telefono Android e tocca &quot;Scarica l&apos;APK&quot;.</li>
          <li>Apri il file scaricato. Se Android lo chiede, consenti l&apos;installazione da questa fonte.</li>
          <li>Apri &quot;Strumenti di calcolo&quot; e accedi come sempre.</li>
        </ol>
        <p className="muted small">Solo Android. Serve un telefono compatibile con ARCore.</p>
      </div>
    </>
  );
}
