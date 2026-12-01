import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Strumenti di calcolo",
  description: "Calcolo lastre, viti e struttura per cartongesso",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
