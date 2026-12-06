"use client";

import {
  getVariants,
  type IconProps,
  IconWrapper,
  useAnimateIconContext,
} from "@animate-ui/react/icons";
import { motion, type Variants } from "motion/react";

type PieChartProps = IconProps<keyof typeof animations>;

const animations = {
  default: {
    slice: {
      initial: { x: 0, y: 0 },
      animate: {
        x: [0, 1.4, 0],
        y: [0, -1.4, 0],
        transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] },
      },
    },
    base: {},
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: PieChartProps) {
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
        d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"
        variants={variants.slice}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M21.21 15.89A10 10 0 1 1 8 2.83"
        variants={variants.base}
        initial="initial"
        animate={controls}
      />
    </motion.svg>
  );
}

function PieChart(props: PieChartProps) {
  return <IconWrapper icon={IconComponent} aria-hidden="true" {...props} />;
}

export {
  animations,
  PieChart,
  PieChart as PieChartIcon,
  type PieChartProps,
  type PieChartProps as PieChartIconProps,
};
