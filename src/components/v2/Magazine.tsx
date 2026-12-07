"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import LiquidHoverImage from "@/components/film/LiquidHoverImage";
import { DEFAULT_PREVIEW, DEFAULT_VIDEO, VIDEOS, type Video } from "@/data/videos";
import { formatDate } from "@/hooks/useFilmScroll";

/*
 * Piste graphique n°2 : le portfolio en magazine à collectionner.
 * Chaque concert devient une pièce numérotée (couverture, carte ou boîtier),
 * imprimée en bichromie ; le live joue en couleurs dans la bulle.
 */

const TONES = [
  { bg: "#ffe600", ink: "#0b0b0b" },
  { bg: "#ff4fb4", ink: "#0b0b0b" },
  { bg: "#a6ff00", ink: "#0b0b0b" },
  { bg: "#2447ff", ink: "#ffffff" },
  { bg: "#ff2a1f", ink: "#ffffff" },
] as const;

const FORMATS = ["mag", "card", "tape"] as const;
const TILTS = [-1.6, 1.2, -0.8, 1.8, 0.9, -1.3];
// Images tirées du clip de démo, en attendant une photo par concert (champ `poster` de videos.ts).
const SHOTS = [1, 2, 3, 4, 5, 6].map((i) => `/images/v2/shot-0${i}.jpg`);

type Piece = Video & {
  n: string;
  format: (typeof FORMATS)[number];
  shot: string;
  tone: (typeof TONES)[number];
  tilt: number;
};

const PIECES: Piece[] = VIDEOS.filter((v) => v.type === "live")
  .slice(0, 12)
  .map((v, i) => ({
    ...v,
    n: String(i + 1).padStart(3, "0"),
    format: FORMATS[i % FORMATS.length],
    shot: v.poster ?? SHOTS[(i * 5 + 3) % SHOTS.length],
    tone: TONES[i % TONES.length],
    tilt: TILTS[i % TILTS.length],
  }));

const TOTAL = String(PIECES.length).padStart(3, "0");

/* ---------------------------------- pièces --------------------------------- */

/** La photo imprimée de la pièce : bichromie + trame, le live en couleurs dans la bulle. */
function Photo({ piece }: { piece: Piece }) {
  return (
    <div className="absolute inset-0">
      <LiquidHoverImage
        src={piece.shot}
        videoSrc={piece.preview ?? piece.video ?? DEFAULT_PREVIEW}
        tint={piece.tone.bg}
        className="h-full w-full"
        brush={0.26}
        strength={0.05}
      />
      <div className="v2-halftone pointer-events-none absolute inset-0 opacity-20 mix-blend-multiply" />
    </div>
  );
}

function Barcode({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`bg-white p-[3px] text-black ${className}`}>
      <div className="v2-barcode h-full w-full" />
    </div>
  );
}

function MagPiece({ piece }: { piece: Piece }) {
  return (
    <div className="relative aspect-[3/4] overflow-hidden border-[1.2cqw] border-black bg-black">
      <Photo piece={piece} />
      <p
        className="v2-display v2-stroke pointer-events-none absolute left-[5%] top-[4%] text-[34cqw]"
        style={{ color: piece.tone.bg }}
      >
        Live!
      </p>
      <div className="pointer-events-none absolute inset-x-[5%] bottom-[5%] pr-[22%]">
        <p className="v2-display inline bg-black box-decoration-clone px-[1.5cqw] text-[11cqw] leading-[1.22] text-white">
          {piece.artist}
        </p>
        <p className="v2-pixel mt-[2.5cqw] text-[max(7px,3.9cqw)] leading-tight text-white">
          {piece.lieu}
          <br />
          {formatDate(piece.date)}
        </p>
      </div>
      <Barcode className="pointer-events-none absolute bottom-[5%] right-[5%] h-[11cqw] w-[17cqw]" />
    </div>
  );
}

function CardPiece({ piece }: { piece: Piece }) {
  return (
    <div
      className="v2-holo relative flex aspect-[3/4] flex-col rounded-[5cqw] border-[1.2cqw] border-black p-[4cqw]"
      style={{ background: piece.tone.bg, color: piece.tone.ink }}
    >
      <div className="flex items-center justify-between gap-[2cqw]">
        <p className="v2-display line-clamp-2 min-w-0 text-[8.4cqw] leading-[0.95]">{piece.artist}</p>
        <span className="v2-display grid size-[15cqw] shrink-0 place-items-center rounded-full bg-black text-[6.5cqw] leading-none text-white">
          {piece.n}
        </span>
      </div>
      <div className="relative mt-[3cqw] min-h-0 flex-1 overflow-hidden rounded-[2.5cqw] border-[1cqw] border-black bg-black">
        <Photo piece={piece} />
      </div>
      <div className="v2-pixel pointer-events-none mt-[3cqw] text-[max(7px,3.9cqw)] leading-tight">
        <p className="truncate">{piece.lieu}</p>
        <p className="flex justify-between gap-2">
          <span>{formatDate(piece.date)}</span>
          <span className="opacity-70">
            {piece.n}/{TOTAL}
          </span>
        </p>
      </div>
    </div>
  );
}

function TapePiece({ piece }: { piece: Piece }) {
  return (
    <div className="relative flex aspect-[3/4] overflow-hidden border-[1.2cqw] border-black bg-black text-white">
      <div
        className="flex w-[17%] shrink-0 items-center justify-center border-r-[1.2cqw] border-black"
        style={{ background: piece.tone.bg, color: piece.tone.ink }}
      >
        <p className="v2-pixel rotate-180 whitespace-nowrap text-[max(7px,4.6cqw)] [writing-mode:vertical-rl]">
          vlm video · live session
        </p>
      </div>
      <div className="relative min-w-0 flex-1">
        <Photo piece={piece} />
        <p className="v2-display v2-stroke pointer-events-none absolute inset-x-[6%] top-[5%] text-[14cqw] text-white">
          {piece.artist}
        </p>
        <div className="pointer-events-none absolute inset-x-[6%] bottom-[5%] flex items-end justify-between gap-[3cqw]">
          <div className="shrink-0 border-[0.9cqw] border-black bg-white px-[2.2cqw] py-[1.2cqw] text-black">
            <p className="v2-display text-[10cqw] leading-none">Live</p>
            <p className="v2-pixel text-[max(6px,2.9cqw)] leading-none">filmé en vrai</p>
          </div>
          <p className="v2-pixel min-w-0 text-right text-[max(6px,3.5cqw)] leading-tight">
            {piece.lieu}
            <br />
            {formatDate(piece.date)}
          </p>
        </div>
      </div>
    </div>
  );
}

const PIECE_BY_FORMAT = { mag: MagPiece, card: CardPiece, tape: TapePiece };

/* -------------------------------- visionneuse ------------------------------ */

function Viewer({ piece, onClose }: { piece: Piece; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${piece.artist}, ${piece.lieu}`}
      className="fixed inset-0 z-50 grid place-items-center bg-black/92 p-3 md:p-8"
      onClick={onClose}
    >
      <div className="w-full max-w-4xl" onClick={(event) => event.stopPropagation()}>
        {/* L'écran du caméscope */}
        <div className="relative overflow-hidden rounded-[14px] border-[5px] border-[#222] bg-black">
          <video
            src={piece.video ?? DEFAULT_VIDEO}
            poster={piece.shot}
            controls
            autoPlay
            playsInline
            className="aspect-video w-full bg-black"
          />
          <div className="v2-scanlines pointer-events-none absolute inset-0 opacity-40" />
          <p className="v2-pixel pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 text-[10px] text-white md:text-xs">
            <span className="v2-blink text-[var(--v2-red)]">●</span> rec
          </p>
          <p className="v2-pixel pointer-events-none absolute right-3 top-3 text-[10px] text-white md:text-xs">
            n°{piece.n}
          </p>
        </div>
        <div className="mt-3 flex items-start justify-between gap-3 text-white">
          <div className="min-w-0">
            <p className="v2-display text-3xl md:text-5xl">{piece.artist}</p>
            <p className="v2-pixel mt-2 text-[10px] md:text-xs">
              {piece.lieu} · {formatDate(piece.date)}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="v2-display shrink-0 border-[3px] border-black bg-[var(--v2-yellow)] px-3 py-2 text-xl text-black shadow-[3px_3px_0_#fff]"
          >
            Fermer ✕
          </button>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------- page ---------------------------------- */

const STICKER = "v2-display v2-sticker text-xl md:text-2xl";

export default function Magazine() {
  const [open, setOpen] = useState<Piece | null>(null);
  const close = useCallback(() => setOpen(null), []);

  return (
    <main className="v2 min-h-screen overflow-x-clip">
      {/* ------------------------------ la couverture ----------------------------- */}
      <header className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-black text-white">
        {/* Extrait vertical léger sur téléphone, clip large sur grand écran. */}
        <video
          className="absolute inset-0 -z-10 h-full w-full object-cover [filter:saturate(1.6)_contrast(1.1)]"
          poster="/images/v2/shot-04.jpg"
          autoPlay
          muted
          loop
          playsInline
        >
          <source src={DEFAULT_VIDEO} media="(min-width: 768px)" type="video/mp4" />
          <source src={DEFAULT_PREVIEW} type="video/mp4" />
        </video>
        <div className="v2-halftone absolute inset-0 -z-10 opacity-30 mix-blend-multiply" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(11,11,11,.35),transparent_30%,transparent_55%,rgba(11,11,11,.85))]" />

        <div className="v2-pixel flex items-center justify-between gap-3 bg-[var(--v2-yellow)] px-3 py-1.5 text-[9px] text-black md:px-6 md:text-xs">
          <span>n°001 · déc. 2026</span>
          <span lang="ja" aria-hidden className="font-sans font-bold tracking-widest">
            ライブ映像
          </span>
          <span>Paris · gratuit</span>
        </div>

        <h1 className="v2-display v2-stroke v2-shadow px-3 pt-[6vw] text-[52vw] leading-[0.76] text-[var(--v2-yellow)] md:px-6 md:pt-[3.6vw] md:text-[27vw]">
          VLM<span className="text-[var(--v2-red)]">.</span>
        </h1>
        <p className="v2-display ml-3 mt-2 w-fit -rotate-2 bg-[var(--v2-pink)] px-2 py-1 text-[6.4vw] text-black md:ml-6 md:text-[2.4vw]">
          Le mag des concerts filmés
        </p>

        <div
          aria-hidden
          className="v2-burst absolute right-3 top-[40%] grid size-[30vw] max-h-44 max-w-44 rotate-12 place-items-center bg-[var(--v2-red)] text-center md:right-[8%] md:top-[30%]"
        >
          <span className="v2-display text-[6.6vw] leading-[0.9] text-white md:text-4xl">
            100%
            <br />
            live
          </span>
        </div>

        <ul aria-label="Prestations" className="absolute bottom-28 right-6 hidden space-y-1.5 text-right md:block">
          <li className="v2-pixel pb-1 text-xs text-[var(--v2-lime)]">Prestations</li>
          {[
            ["Captation", "var(--v2-lime)"],
            ["Montage", "var(--v2-pink)"],
            ["Étalonnage", "var(--v2-yellow)"],
          ].map(([label, color]) => (
            <li key={label}>
              <span className="v2-display px-2 text-[3.4vw] leading-[1.15] text-black" style={{ background: color }}>
                {label}
              </span>
            </li>
          ))}
        </ul>

        <ul className="mt-auto space-y-1 px-3 pt-10 md:px-6">
          <li className="v2-pixel pb-1 text-[10px] text-[var(--v2-lime)] md:text-xs">Dans ce numéro</li>
          {PIECES.slice(0, 4).map((piece) => (
            <li key={piece.id}>
              <span className="v2-display bg-white box-decoration-clone px-1.5 text-[7.4vw] leading-[1.24] text-black md:text-[2.5vw]">
                {piece.artist}
              </span>
            </li>
          ))}
          <li className="v2-pixel pt-1 text-[10px] md:text-xs">+ {PIECES.length - 4} autres lives à l&apos;intérieur</li>
        </ul>

        <div className="flex items-end justify-between gap-3 px-3 pb-4 pt-5 md:px-6 md:pb-6">
          <div>
            <Barcode className="h-9 w-24 md:h-12 md:w-32" />
            <p className="v2-pixel mt-1.5 text-[9px] md:text-[11px]">Valentin Moldovan · vidéographe live</p>
          </div>
          <a href="#collection" className={`${STICKER} bg-[var(--v2-lime)]`}>
            Feuilleter ↓
          </a>
        </div>
      </header>

      {/* ------------------------------ la collection ----------------------------- */}
      <section id="collection" className="px-4 py-12 md:px-10 md:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="v2-display flex flex-wrap items-center gap-x-[0.18em] gap-y-[0.08em] text-[17vw] leading-none md:text-[8vw]">
            <span>La</span>
            <span className="bg-[var(--v2-pink)] px-[0.08em] pt-[0.05em]">collection</span>
          </h2>
          <p className="v2-pixel max-w-sm text-[10px] leading-relaxed md:text-xs">
            {PIECES.length} pièces, n°001 à n°{TOTAL}. La couverture est imprimée, le live joue en couleurs dans la
            bulle. Touche une pièce pour lancer la vidéo.
          </p>
        </div>

        <ul className="mt-9 grid grid-cols-2 gap-x-4 gap-y-8 md:mt-14 md:grid-cols-4 md:gap-x-8 md:gap-y-14">
          {PIECES.map((piece) => {
            const PieceView = PIECE_BY_FORMAT[piece.format];
            return (
              <li key={piece.id} className="@container">
                <button
                  type="button"
                  onClick={() => setOpen(piece)}
                  aria-label={`${piece.artist}, ${piece.lieu} : lancer la vidéo`}
                  className="group/piece block w-full text-left transition-transform duration-300 [rotate:var(--tilt)] hover:z-10 hover:scale-[1.03] hover:[rotate:0deg] focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-[var(--v2-blue)]"
                  style={{ "--tilt": `${piece.tilt}deg` } as CSSProperties}
                >
                  <div className="shadow-[1.6cqw_1.6cqw_0_#0b0b0b]">
                    <PieceView piece={piece} />
                  </div>
                  <p className="v2-pixel mt-3 flex items-center justify-between text-[10px] md:text-xs">
                    <span>n°{piece.n}</span>
                    <span className="hidden text-[var(--v2-red)] group-has-[[data-liquid-live]]/piece:inline">
                      <span className="v2-blink">●</span> live
                    </span>
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* --------------------------- la quatrième de couv' ------------------------- */}
      <footer className="bg-black px-4 py-14 text-white md:px-10 md:py-20">
        <p className="v2-display text-[15vw] leading-[1.02] text-[var(--v2-yellow)] md:text-[7vw]">
          Ton concert,
          <br />
          prochain numéro ?
        </p>
        <div className="mt-8 flex flex-wrap gap-4">
          <a href="mailto:vlmprod@gmail.com" className={`${STICKER} bg-[var(--v2-lime)] [--v2-drop:#fff]`}>
            vlmprod@gmail.com
          </a>
          <a
            href="https://www.instagram.com/vln_4095"
            target="_blank"
            rel="noreferrer"
            className={`${STICKER} bg-[var(--v2-pink)] [--v2-drop:#fff]`}
          >
            @vln_4095
          </a>
          <Link href="/" className={`${STICKER} bg-white [--v2-drop:var(--v2-yellow)]`}>
            Version cinéma →
          </Link>
        </div>
        <div className="mt-12 flex items-end justify-between gap-4">
          <Barcode className="h-10 w-28" />
          <p className="v2-pixel text-right text-[9px] leading-relaxed md:text-[11px]">
            vlm. n°001 · Valentin Moldovan · VLMPROD
            <br />
            imprimé nulle part, filmé partout
          </p>
        </div>
      </footer>

      {open && <Viewer piece={open} onClose={close} />}
    </main>
  );
}
