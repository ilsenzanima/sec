# App Android "Strumenti di calcolo"

App Android "ibrida" (Capacitor): apre il **sito online** dentro l'app e aggiunge un piccolo modulo
nativo (Kotlin + ARCore) per misurare con la fotocamera. Piantina e PDF restano nel sito.

## Come funziona (in breve)

- **Sito nell'app**: l'app apre l'indirizzo `APP_URL`. Ogni modifica al sito si vede subito, senza reinstallare.
- **Misura AR**: nel tool "Mappatura stanza", il pulsante "Misura" chiama `measureNative()`
  (`src/lib/native-ar.ts`). Si apre la schermata AR con un puntino al centro: allinei il puntino,
  premi "Fissa punto" due volte e "Conferma". Al sito torna solo il numero (mm).
- **Nel browser normale** il modulo non esiste: `isNativeArAvailable()` dà `false` e il sito usa il ripiego (WebXR / manuale).
- **Stato del tracciamento**: la schermata AR avvisa di muoversi lentamente, di avere luce, di inquadrare superfici
  con dettagli. Usa la fotocamera principale scelta da ARCore: non è garantito l'uso di tutte le lenti.
- **Aggiornamenti dell'app**: all'avvio l'app legge `/app/version.json` del sito; se c'è una versione più nuova
  propone di scaricarla e installarla.

## Prima configurazione (una volta sola)

1. Su GitHub: **Settings > Secrets and variables > Actions > Variables > New repository variable**
   - Nome: `APP_URL`
   - Valore: l'indirizzo del sito online, es. `https://il-tuo-sito.vercel.app` (senza `/` finale)
2. **Settings > Actions > General > Workflow permissions**: scegli "Read and write permissions".
3. Se `main` è protetto, consenti a GitHub Actions di scrivere (altrimenti il passo di pubblicazione non riesce).

## Pubblicare una nuova versione dell'app

1. GitHub > **Actions** > **Android APK** > **Run workflow** (sul ramo `main`). Facoltativo: scrivi cosa c'è di nuovo.
2. Dopo qualche minuto il workflow compila l'APK, lo firma e lo salva in `public/app/` insieme a `version.json`.
   Vercel ripubblica il sito da solo.
3. Chi ha l'app installata, al prossimo avvio vede "Nuova versione disponibile" e tocca **Aggiorna**.
   La prima volta Android chiede di consentire l'installazione di app da «Strumenti di calcolo».

Il numero di versione cresce da solo (è il numero del giro del workflow).

## Prima installazione sul telefono

Apri dal telefono la pagina **Scarica app** del sito (nel menu), tocca "Scarica l'APK", aprilo e consenti
l'installazione quando Android lo chiede.

## Firma dell'app (importante)

Per poter aggiornare un'app già installata, la firma deve essere **sempre la stessa**. Per semplicità
la chiave è in `keystore/release.jks` (password nel file `app/build.gradle`). Va bene per uso interno;
non cambiarla e non cancellarla, altrimenti bisogna disinstallare e reinstallare l'app.

## Passare all'uso offline (in futuro)

`capacitor.config.ts` usa `APP_URL` se presente; se manca usa i file nella cartella `www/`.
Basta esportare il sito dentro `www/`, togliere `APP_URL` e rigenerare l'APK. Nota: il sito attuale usa
login Supabase e pagine server, quindi un vero uso offline richiede qualche adattamento.

## Provarla in locale (facoltativo, serve Android Studio)

```bash
cd android-app
npm install
APP_URL=https://il-tuo-sito.vercel.app npx cap sync android
npx cap open android   # poi Run
```

## Cambiare l'icona dell'app

L'icona (piantina bianca con puntino giallo su sfondo blu) è generata da `android-app/tools/icona.py`.
Per cambiarla: modifica colori e forme nello script, poi da `android-app/` lancia
`python3 tools/icona.py android/app/src/main/res` (serve Python con la libreria Pillow) e fai il commit.
Il colore di sfondo è in `android/app/src/main/res/values/ic_launcher_background.xml`.
Se preferisci un'immagine tua, sostituisci i file `ic_launcher*.png` nelle cartelle `mipmap-*`
(l'immagine adattiva deve tenere il disegno nel 60% centrale). Poi rilancia il workflow "Android APK".
