"use client";

import {
  getVariants,
  type IconProps,
  IconWrapper,
  useAnimateIconContext,
} from "@animate-ui/react/icons";
import { motion, type Variants } from "motion/react";

type SquareProps = IconProps<keyof typeof animations>;

const animations = {
  default: {
    rect: {
      initial: { scale: 1 },
      animate: {
        scale: [1, 0.84, 1],
        transition: { duration: 0.32, ease: [0.16, 1, 0.3, 1] },
      },
    },
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: SquareProps) {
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
        width={18}
        height={18}
        x={3}
        y={3}
        rx={2}
        variants={variants.rect}
        initial="initial"
        animate={controls}
        style={{ transformOrigin: "12px 12px" }}
      />
    </motion.svg>
  );
}

function Square(props: SquareProps) {
  return <IconWrapper icon={IconComponent} aria-hidden="true" {...props} />;
}

export {
  animations,
  Square,
  Square as SquareIcon,
  type SquareProps,
  type SquareProps as SquareIconProps,
};
