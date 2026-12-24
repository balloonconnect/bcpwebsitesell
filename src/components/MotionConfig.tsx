"use client";

import { MotionConfig as FMMotionConfig } from "framer-motion";

/** Honour the OS "reduce motion" setting across every Framer Motion animation. */
export function MotionConfig({ children }: { children: React.ReactNode }) {
  return <FMMotionConfig reducedMotion="user">{children}</FMMotionConfig>;
}
