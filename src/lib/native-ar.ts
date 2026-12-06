/**
 * Ponte con il modulo nativo di misura AR dell'app Android (cartella android-app/).
 *
 * Nel browser normale NON esiste: le funzioni qui sotto dicono "non disponibile" e il sito
 * deve usare il ripiego attuale (WebXR oppure misura manuale).
 * Nell'app Android il sito vede window.Capacitor.Plugins.ArMeasure (iniettato dall'app).
 */

type NativeArPlugin = {
  isSupported(): Promise<{ supported: boolean; status: string }>;
  measure(): Promise<{
    cancelled: boolean;
    distanceMm?: number; // distanza tra i due punti, in millimetri
    points?: { x: number; y: number; z: number }[]; // metri (uso futuro)
    source?: string;
    error?: string;
  }>;
};

type CapacitorWindow = {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: { ArMeasure?: NativeArPlugin };
  };
};

function plugin(): NativeArPlugin | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as CapacitorWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.ArMeasure ?? null;
}

/** true solo dentro l'app Android E se il telefono supporta ARCore. */
export async function isNativeArAvailable(): Promise<boolean> {
  const p = plugin();
  if (!p) return false;
  try {
    return (await p.isSupported()).supported;
  } catch {
    return false;
  }
}

/**
 * Apre la schermata AR nativa. Restituisce la distanza in millimetri,
 * oppure null se l'utente ha annullato (o c'è stato un errore).
 */
export async function measureNative(): Promise<number | null> {
  const p = plugin();
  if (!p) return null;
  const r = await p.measure();
  if (r.cancelled || typeof r.distanceMm !== "number") return null;
  return r.distanceMm;
}

/*
 * ESEMPIO d'uso nel tool "Mappatura stanza" sul pulsante "Misura":
 *
 *   if (await isNativeArAvailable()) {
 *     const mm = await measureNative();
 *     if (mm !== null) aggiungiMisura(mm);   // la piantina e il PDF restano nel sito
 *   } else {
 *     avviaMisuraWebXROppureManuale();       // ripiego attuale
 *   }
 */
