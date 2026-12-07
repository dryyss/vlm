import type { Metadata } from "next";
import localFont from "next/font/local";
import Magazine from "@/components/v2/Magazine";
import "./v2.css";

// Polices libres (SIL Open Font License, voir ./fonts) servies depuis le site.
const anton = localFont({ src: "./fonts/anton.woff2", variable: "--font-anton", display: "swap" });
const pixel = localFont({ src: "./fonts/silkscreen.woff2", variable: "--font-pixel", display: "swap" });

export const metadata: Metadata = {
  title: "vlm. n°001 — le mag des concerts filmés",
  description: "Piste graphique n°2 du portfolio de Valentin Moldovan (VLMPROD) : les concerts filmés, façon magazine à collectionner.",
};

/** Piste graphique n°2 : le portfolio en magazine à collectionner. La page d'accueil actuelle n'est pas modifiée. */
export default function V2Page() {
  return (
    <div className={`${anton.variable} ${pixel.variable}`}>
      <Magazine />
    </div>
  );
}
