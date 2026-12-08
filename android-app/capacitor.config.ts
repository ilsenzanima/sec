import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Come si apre il sito dentro l'app?
 *
 * - MODALITA' ONLINE (quella di oggi): se è impostata la variabile APP_URL,
 *   l'app apre direttamente quell'indirizzo (es. https://tuo-sito.vercel.app).
 * - MODALITA' OFFLINE (futura): se APP_URL NON è impostata, l'app usa i file
 *   dentro la cartella "www" (copiati nell'app). Basta mettere lì il sito
 *   esportato e ricompilare: non serve cambiare altro codice.
 */
const appUrl = process.env.APP_URL?.trim();

// Siti del Magazzino per "Accedi con Magazzino": devono restare DENTRO l'app. Se si aprissero nel
// browser del telefono, il ritorno non troverebbe i dati dell'accesso (sono salvati nell'app) e fallirebbe.
// Si può cambiare con la variabile NAV_EXTRA (indirizzi separati da virgola).
const navExtra = (
  process.env.NAV_EXTRA?.trim() ||
  "qbnldeezzcinadkfzams.supabase.co,fire-block.org,www.fire-block.org,magazzino-v5-5.vercel.app"
)
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

const config: CapacitorConfig = {
  appId: "it.strumentidicalcolo.app",
  appName: "Strumenti di calcolo",
  webDir: "www",
  ...(appUrl
    ? {
        server: {
          url: appUrl,
          cleartext: false,
          // permette di restare dentro l'app quando si naviga sul tuo sito
          allowNavigation: [new URL(appUrl).hostname, ...navExtra],
        },
      }
    : {}),
};

export default config;
