"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { useLang } from "@/lib/i18n";
import photos from "@/data/instagram.json";

type Photo = (typeof photos)[number];
type Tile = { key: string; photo: Photo; ratio: number };

const ROWS = 4;
// Two copies per axis are enough for a seamless wrap (offset is kept in (-size, 0]).
const COPIES_X = 2;
const COPIES_Y = 2;

/** Photos (no reels) imported from @balloon_connect_photography (see src/data/instagram.json). */
function buildRows(): Tile[][] {
  // with 40+ photos each one appears once; with fewer they repeat so rows stay wider than the screen
  const list = photos.length >= 40 ? photos : [...photos, ...[...photos].reverse()];
  const tiles: Tile[] = list.map((p, i) => ({ key: `${p.id}-${i}`, photo: p, ratio: Math.min(1.5, p.width / p.height) }));
  const rows: Tile[][] = Array.from({ length: ROWS }, () => []);
  tiles.forEach((t, i) => rows[i % ROWS].push(t));
  return rows;
}

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Static tile markup — memoised so panning never re-renders React. */
/** Static photo tile — decorative background, intentionally not a link. Memoised so panning never re-renders React. */
const WallTile = memo(function WallTile({ t, h, primary, lite }: { t: Tile; h: number; primary: boolean; lite: boolean }) {
  return (
    <div
      aria-hidden={primary ? undefined : true}
      className={`group relative shrink-0 overflow-hidden bg-bone ${lite ? "" : "transition-shadow duration-[800ms] ease-soft hover:shadow-[0_30px_60px_-30px_rgba(0,0,0,0.35)]"}`}
      style={{ width: Math.round(t.ratio * h), height: h }}
      data-testid={primary ? "wall-tile" : undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={t.photo.src}
        alt={primary ? t.photo.alt : ""}
        width={t.photo.width}
        height={t.photo.height}
        // eager: tiles enter view by transform (drag/wheel), which lazy-loading doesn't detect.
        // Repeated tiles (the wrap copies) reuse the cached image.
        loading="eager"
        decoding="async"
        draggable={false}
        className={`h-full w-full object-cover ${lite ? "" : "transition-transform duration-[1200ms] ease-soft group-hover:scale-[1.04]"}`}
      />
    </div>
  );
});

export default function Artwall() {
  const { t } = useLang();
  const reduce = useReducedMotion();
  const rows = useMemo(buildRows, []);
  const [h, setH] = useState(0); // tile height (px)
  const [gap, setGap] = useState(64);
  const [lite, setLite] = useState(false); // phones / touch: no blur layers, no tilt, no hover fx
  const stage = useRef<HTMLDivElement>(null);
  const rowEls = useRef<(HTMLDivElement | null)[]>([]);
  const wall = useRef<HTMLElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    const size = () => {
      const small = window.innerWidth < 768;
      setH(Math.max(180, Math.round(window.innerHeight * (small ? 0.28 : 0.34))));
      setGap(small ? 28 : 64);
      setLite(small || window.matchMedia("(pointer: coarse)").matches);
    };
    size();
    window.addEventListener("resize", size);
    document.body.classList.add("no-scroll");
    return () => {
      window.removeEventListener("resize", size);
      document.body.classList.remove("no-scroll");
    };
  }, []);

  // Pan engine: input moves a target; the view eases toward it. The loop sleeps when settled.
  useEffect(() => {
    if (!h || !stage.current || !wall.current) return;
    const rowW = rows.map((r) => r.reduce((s, t) => s + Math.round(t.ratio * h) + gap, 0));
    const blockH = ROWS * (h + gap);
    const st = { tx: -rowW[0] * 0.15, ty: -blockH * 0.1, x: 0, y: 0, vx: 0, vy: 0 };
    st.x = st.tx;
    st.y = st.ty;
    let raf = 0;
    let running = false;
    let drag: { px: number; py: number; id: number; t: number } | null = null;
    const useTilt = !lite && !reduce;

    const paint = (vx: number, vy: number) => {
      const y = -mod(-st.y, blockH);
      const tilt = useTilt ? ` rotateX(${Math.max(-5, Math.min(5, vy * 0.05))}deg) rotateY(${Math.max(-5, Math.min(5, -vx * 0.05))}deg)` : "";
      stage.current!.style.transform = useTilt ? `perspective(1600px) translate3d(0,${y}px,0)${tilt}` : `translate3d(0,${y}px,0)`;
      for (let i = 0; i < rowEls.current.length; i++) {
        const el = rowEls.current[i];
        if (!el) continue;
        const w = rowW[i % ROWS];
        el.style.transform = `translate3d(${-mod(-st.x - (i % ROWS) * 137, w)}px,0,0)`;
      }
    };

    const tick = () => {
      // follow the finger tightly while dragging; glide when released / on wheel
      const k = reduce ? 1 : drag ? 0.5 : lite ? 0.14 : 0.1;
      const vx = (st.tx - st.x) * k;
      const vy = (st.ty - st.y) * k;
      st.x += vx;
      st.y += vy;
      paint(vx, vy);
      if (!drag && Math.abs(vx) < 0.05 && Math.abs(vy) < 0.05) {
        running = false; // settled → stop the loop (saves battery, frees the main thread)
        paint(0, 0);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(tick);
    };
    paint(0, 0);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const d = (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode === 1 ? 30 : 1);
      st.tx -= d;
      st.ty -= d;
      wake();
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      drag = { px: e.clientX, py: e.clientY, id: e.pointerId, t: performance.now() };
      st.vx = st.vy = 0;
      moved.current = false;
      wall.current!.classList.add("is-dragging");
      wake();
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.px;
      const dy = e.clientY - drag.py;
      const now = performance.now();
      const dt = Math.max(1, now - drag.t);
      if (Math.abs(dx) + Math.abs(dy) > 4) moved.current = true;
      st.tx += dx * 1.2;
      st.ty += dy * 1.2;
      // smoothed velocity (px per ms) for the release flick
      st.vx = st.vx * 0.6 + (dx / dt) * 0.4;
      st.vy = st.vy * 0.6 + (dy / dt) * 0.4;
      drag.px = e.clientX;
      drag.py = e.clientY;
      drag.t = now;
    };
    const onUp = () => {
      if (!drag) return;
      // momentum: carry the flick forward, capped so a hard swipe doesn't fly off
      if (!reduce && performance.now() - drag.t < 80) {
        st.tx += Math.max(-900, Math.min(900, st.vx * 260));
        st.ty += Math.max(-900, Math.min(900, st.vy * 260));
      }
      drag = null;
      wall.current?.classList.remove("is-dragging");
      wake();
    };
    const onKey = (e: KeyboardEvent) => {
      const step = 180;
      if (e.key === "ArrowDown") { st.ty -= step; st.tx -= step; }
      else if (e.key === "ArrowUp") { st.ty += step; st.tx += step; }
      else if (e.key === "ArrowRight") st.tx -= step;
      else if (e.key === "ArrowLeft") st.tx += step;
      else return;
      wake();
    };

    const w = wall.current;
    w.addEventListener("wheel", onWheel, { passive: false });
    w.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      w.removeEventListener("wheel", onWheel);
      w.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, [h, gap, rows, reduce, lite]);

  return (
    <section
      ref={wall}
      aria-label={t("Photo wall from our Instagram — scroll or drag to explore")}
      className="artwall fixed inset-0 touch-none select-none overflow-hidden bg-paper [&.is-dragging]:cursor-grabbing [&.is-dragging_a]:pointer-events-none"
      style={{ cursor: "grab", contain: "strict" }}
      data-testid="artwall"
    >
      {h > 0 && (
        <div ref={stage} className="absolute left-0 top-0 will-change-transform" style={{ transformOrigin: "50% 50%" }}>
          {Array.from({ length: COPIES_Y }).flatMap((_, cy) =>
            rows.map((row, ri) => (
              <div
                key={`${cy}-${ri}`}
                ref={(el) => {
                  rowEls.current[cy * ROWS + ri] = el;
                }}
                className="flex"
                style={{ gap, marginBottom: gap, height: h }}
              >
                {Array.from({ length: COPIES_X }).flatMap((_, cx) =>
                  row.map((t) => (
                    <WallTile key={`${cy}-${cx}-${t.key}`} t={t} h={h} lite={lite} primary={cy === 0 && cx === 0} />
                  ))
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* soft edges: blurred layers on desktop, a cheaper gradient vignette on phones */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-20">
        {!lite && (
          <>
            <div className="edge-blur" style={{ ["--b" as string]: "2px", ["--w" as string]: "16vw", ["--h" as string]: "22vh" }} />
            <div className="edge-blur" style={{ ["--b" as string]: "6px", ["--w" as string]: "9vw", ["--h" as string]: "13vh" }} />
            <div className="edge-blur" style={{ ["--b" as string]: "14px", ["--w" as string]: "4vw", ["--h" as string]: "6vh" }} />
          </>
        )}
        <div className={lite ? "edge-vignette-lite" : "edge-vignette"} />
      </div>
    </section>
  );
}
