import { redirect } from "next/navigation";

// Le planimetrie si gestiscono solo dai Progetti (così non si eliminano o modificano per sbaglio da qui).
// L'editor di una singola planimetria (/mappatura-stanza/[id]) resta invariato.
export default function MappaturaStanzaPage() {
  redirect("/progetti");
}
