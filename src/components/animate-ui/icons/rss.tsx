"use client";

import {
  getVariants,
  type IconProps,
  IconWrapper,
  useAnimateIconContext,
} from "@animate-ui/react/icons";
import { motion, type Variants } from "motion/react";

type RssProps = IconProps<keyof typeof animations>;

const animations = {
  default: {
    dot: {},
    inner: {
      initial: { opacity: 1, scale: 1 },
      animate: {
        opacity: [1, 0.35, 1],
        scale: [1, 1.05, 1],
        transition: { duration: 0.4, ease: "easeInOut" },
      },
    },
    outer: {
      initial: { opacity: 1, scale: 1 },
      animate: {
        opacity: [1, 0.35, 1],
        scale: [1, 1.04, 1],
        transition: { duration: 0.4, delay: 0.08, ease: "easeInOut" },
      },
    },
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: RssProps) {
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
      <motion.path
        d="M4 11a9 9 0 0 1 9 9"
        variants={variants.inner}
        initial="initial"
        animate={controls}
        style={{ transformOrigin: "5px 19px" }}
      />
      <motion.path
        d="M4 4a16 16 0 0 1 16 16"
        variants={variants.outer}
        initial="initial"
        animate={controls}
        style={{ transformOrigin: "5px 19px" }}
      />
      <motion.circle
        cx={5}
        cy={19}
        r={1}
        variants={variants.dot}
        initial="initial"
        animate={controls}
      />
    </motion.svg>
  );
}

function Rss(props: RssProps) {
  return <IconWrapper icon={IconComponent} aria-hidden="true" {...props} />;
}

export {
  animations,
  Rss,
  Rss as RssIcon,
  type RssProps,
  type RssProps as RssIconProps,
};
