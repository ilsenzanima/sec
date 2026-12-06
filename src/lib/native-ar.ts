/**
 * Ponte con il modulo nativo di misura AR dell'app Android (cartella android-app/).
 *
 * Nel browser normale NON esiste: le funzioni qui sotto dicono "non disponibile" e il sito
 * deve usare il ripiego attuale (WebXR oppure misura manuale).
 * Nell'app Android il sito vede window.Capacitor.Plugins.ArMeasure (iniettato dall'app).
 */

type NativeArPlugin = {
  isSupported(): Promise<{ supported: boolean; status: string }>;
  measure(options?: { minPoints?: number; maxPoints?: number }): Promise<{
    cancelled: boolean;
    distanceMm?: number; // distanza tra i due punti, in millimetri
    points?: { x: number; y: number; z: number }[]; // metri; y = altezza, x e z = pianta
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

/**
 * Misura i punti di una stanza (angoli) con la schermata AR nativa.
 * Restituisce i punti visti dall'alto in metri ({x, y} dove y è l'asse "z" del mondo AR,
 * come fa anche la versione WebXR), oppure null se l'utente annulla.
 */
export async function measurePoints(
  minPoints = 3,
  maxPoints = 50,
): Promise<{ x: number; y: number }[] | null> {
  const p = plugin();
  if (!p) return null;
  const r = await p.measure({ minPoints, maxPoints });
  if (r.cancelled || !r.points || r.points.length < minPoints) return null;
  return r.points.map((q) => ({ x: q.x, y: q.z }));
}
