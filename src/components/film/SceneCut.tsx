"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { SCENES } from "@/data/scenes";
import { usePrefersReducedMotion } from "@/hooks/useFilmScroll";

const SWEEP = 1.1; // seconds for the light to cross the frame
const SLATE = 2; // seconds the scene title stays on screen

/** Same color, stronger alpha: "rgba(r, g, b, 0.2)" → "rgba(r, g, b, alpha)". */
const withAlpha = (color: string, alpha: number) => color.replace(/[\d.]+\)$/, `${alpha})`);

/**
 * Scene change: ambient stage light that shifts color per section, plus a light "raccord"
 * when the section changes. A beam in the new scene's color sweeps across the frame and
 * the scene title shows as a lower third. The page stays readable the whole time.
 */
export default function SceneCut({ active, enabled }: { active: number; enabled: boolean }) {
  const reduced = usePrefersReducedMotion();
  const [cut, setCut] = useState<{ key: number; scene: number; dir: 1 | -1 } | null>(null);
  const [count, setCount] = useState(0);
  const [prevActive, setPrevActive] = useState(active);

  // Trigger a cut when the scene changes (state adjusted during render, no effect needed).
  if (active !== prevActive) {
    setPrevActive(active);
    if (enabled && !reduced) {
      setCount(count + 1);
      setCut({ key: count + 1, scene: active, dir: active > prevActive ? 1 : -1 });
    }
  }

  const scene = SCENES[active];

  return (
    <>
      {/* Décor: ambient light that changes with each scene */}
      <motion.div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-40 mix-blend-screen"
        initial={false}
        animate={{
          background: `radial-gradient(60% 50% at 85% 15%, ${scene.light} 0%, rgba(0,0,0,0) 70%)`,
        }}
        transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
      />

      <AnimatePresence>
        {/* Raccord: a beam of the new scene's light crosses the frame, in the scroll direction */}
        {cut && (
          <motion.div
            key={`beam-${cut.key}`}
            aria-hidden
            className="pointer-events-none fixed inset-0 z-40 overflow-hidden mix-blend-screen"
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <motion.div
              className="absolute inset-y-[-12%] left-0 w-[70vw]"
              style={{
                skewX: -14,
                background: `linear-gradient(90deg, transparent, ${withAlpha(SCENES[cut.scene].light, 0.5)} 50%, transparent)`,
              }}
              initial={{ x: cut.dir === 1 ? "-85vw" : "115vw", opacity: 0 }}
              animate={{ x: cut.dir === 1 ? "115vw" : "-85vw", opacity: [0, 1, 1, 0] }}
              transition={{
                x: { duration: SWEEP, ease: [0.45, 0, 0.2, 1] },
                opacity: { duration: SWEEP, times: [0, 0.2, 0.75, 1] },
              }}
            />
          </motion.div>
        )}

        {/* Lower third: the scene title, in a corner */}
        {cut && (
          <motion.div
            key={`slate-${cut.key}`}
            aria-hidden
            className="pointer-events-none fixed bottom-6 left-[5%] z-[55] flex items-center gap-3 border border-line-strong bg-ink/85 px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-[0.24em] text-cream backdrop-blur-sm"
            initial={{ opacity: 0, x: -14 }}
            animate={{ opacity: [0, 1, 1, 0], x: [-14, 0, 0, 6] }}
            exit={{ opacity: 0 }}
            transition={{ duration: SLATE, times: [0, 0.16, 0.82, 1], ease: "easeOut" }}
            onAnimationComplete={() => setCut((c) => (c?.key === cut.key ? null : c))}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-red" />
            <span className="text-red">Scène {SCENES[cut.scene].n}</span>
            <span className="h-px w-8 bg-cream/40" />
            <span>{SCENES[cut.scene].label}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
