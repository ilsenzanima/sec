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
          allowNavigation: [new URL(appUrl).hostname],
        },
      }
    : {}),
};

export default config;
