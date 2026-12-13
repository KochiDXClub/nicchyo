"use client";

import { motion, type HTMLMotionProps } from "framer-motion";

/** AnimatePresence 内の全画面レイヤー。中身のスライド・ドラッグとは独立してフェードする。 */
export function FadeOverlay({ className, ...props }: HTMLMotionProps<"div">) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={`fixed inset-0 ${className}`}
      {...props}
    />
  );
}
