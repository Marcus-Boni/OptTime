"use client";

import {
  getVariants,
  type IconProps,
  IconWrapper,
  useAnimateIconContext,
} from "@animate-ui/react/icons";
import { motion, type Variants } from "motion/react";

type RadarProps = IconProps<keyof typeof animations>;

const animations = {
  default: {
    group: {},
    hand: {
      initial: { rotate: 0 },
      animate: {
        rotate: [0, 50, 0],
        transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] },
      },
    },
    center: {
      initial: { scale: 1 },
      animate: {
        scale: [1, 1.25, 1],
        transition: { duration: 0.45, ease: "easeInOut" },
      },
    },
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: RadarProps) {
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
      <motion.g variants={variants.group} initial="initial" animate={controls}>
        <path d="M19.07 4.93A10 10 0 0 0 6.99 3.34" />
        <path d="M4 6h.01" />
        <path d="M2.29 9.62A10 10 0 1 0 21.31 8.35" />
        <path d="M16.24 7.76A6 6 0 1 0 8.23 16.67" />
        <path d="M12 18h.01" />
        <path d="M17.99 11.66A6 6 0 0 1 15.77 16.67" />
      </motion.g>
      <motion.circle
        cx={12}
        cy={12}
        r={2}
        variants={variants.center}
        initial="initial"
        animate={controls}
        style={{ transformOrigin: "12px 12px" }}
      />
      <motion.path
        d="m13.41 10.59 5.66-5.66"
        variants={variants.hand}
        initial="initial"
        animate={controls}
        style={{ transformOrigin: "12px 12px" }}
      />
    </motion.svg>
  );
}

function Radar(props: RadarProps) {
  return <IconWrapper icon={IconComponent} aria-hidden="true" {...props} />;
}

export {
  animations,
  Radar,
  Radar as RadarIcon,
  type RadarProps,
  type RadarProps as RadarIconProps,
};
