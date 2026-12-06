"use client";

import { MotionConfig } from "motion/react";

export interface MotionProviderProps {
  children: React.ReactNode;
}

/**
 * Applies the user's OS reduced-motion preference across all Motion animations
 * (including animated icons and transitions) by default.
 */
export function MotionProvider({ children }: MotionProviderProps) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
