"use client";

import {
  getVariants,
  type IconProps,
  IconWrapper,
  useAnimateIconContext,
} from "@animate-ui/react/icons";
import { motion, type Variants } from "motion/react";

type KeyboardProps = IconProps<keyof typeof animations>;

const animations = {
  default: {
    frame: {},
    key1: {
      initial: { opacity: 1 },
      animate: {
        opacity: [1, 0.25, 1],
        transition: { duration: 0.3, delay: 0, ease: "easeInOut" },
      },
    },
    key2: {
      initial: { opacity: 1 },
      animate: {
        opacity: [1, 0.25, 1],
        transition: { duration: 0.3, delay: 0.06, ease: "easeInOut" },
      },
    },
    key3: {
      initial: { opacity: 1 },
      animate: {
        opacity: [1, 0.25, 1],
        transition: { duration: 0.3, delay: 0.12, ease: "easeInOut" },
      },
    },
    spacebar: {
      initial: { scaleX: 1 },
      animate: {
        scaleX: [1, 0.88, 1],
        transition: { duration: 0.34, delay: 0.08, ease: [0.16, 1, 0.3, 1] },
      },
    },
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: KeyboardProps) {
  const { controls } = useAnimateIconContext();
  const variants = getVariants(animations);

  return (
    <motion.svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <motion.rect
        width={20}
        height={16}
        x={2}
        y={4}
        rx={2}
        variants={variants.frame}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M6 8h.01"
        variants={variants.key1}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M10 8h.01"
        variants={variants.key2}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M14 8h.01"
        variants={variants.key3}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M18 8h.01"
        variants={variants.key1}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M8 12h.01"
        variants={variants.key2}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M12 12h.01"
        variants={variants.key3}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M16 12h.01"
        variants={variants.key1}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M7 16h10"
        variants={variants.spacebar}
        initial="initial"
        animate={controls}
        style={{ transformOrigin: "12px 16px" }}
      />
    </motion.svg>
  );
}

function Keyboard(props: KeyboardProps) {
  return <IconWrapper icon={IconComponent} {...props} />;
}

export {
  animations,
  Keyboard,
  Keyboard as KeyboardIcon,
  type KeyboardProps,
  type KeyboardProps as KeyboardIconProps,
};
