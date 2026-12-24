"use client";

import { useEffect, useState } from "react";

/** Artist name with a staggered letter drop-in (each letter falls in with a slight rotation). */
export default function Wordmark({ text, className = "" }: { text: string; className?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(t);
  }, []);
  let i = 0;
  return (
    <span className={`${className} ${on ? "is-revealed" : ""}`} aria-label={text}>
      {text.split(" ").map((word, w) => (
        <span key={w} className="inline-block whitespace-nowrap" aria-hidden>
          {word.split("").map((ch) => (
            <span key={i} className="logo-letter" style={{ ["--i" as string]: i++ }}>
              {ch}
            </span>
          ))}
          {w < text.split(" ").length - 1 && <span className="inline-block w-[0.25em]" />}
        </span>
      ))}
    </span>
  );
}
