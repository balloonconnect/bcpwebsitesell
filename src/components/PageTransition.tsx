"use client";

import { motion } from "framer-motion";
import { EASE } from "./AnimationWrapper";

/**
 * Used by app/template.tsx — re-mounts on every navigation.
 * Opacity-only (no transform) so fixed-position content like the home artwall isn't affected.
 */
export default function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, ease: EASE }}>
      {children}
    </motion.div>
  );
}
