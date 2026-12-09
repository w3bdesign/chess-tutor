// Inline SVG icons, one stroke weight (1.75) on a 20px grid.
import type { SVGProps } from "react";

const base: SVGProps<SVGSVGElement> = {
  width: 18,
  height: 18,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
};

export const FirstIcon = () => (
  <svg {...base}>
    <path d="M5 4.5v11M15 5l-6 5 6 5" />
  </svg>
);
export const PrevIcon = () => (
  <svg {...base}>
    <path d="M12.5 5l-5 5 5 5" />
  </svg>
);
export const NextIcon = () => (
  <svg {...base}>
    <path d="M7.5 5l5 5-5 5" />
  </svg>
);
export const LastIcon = () => (
  <svg {...base}>
    <path d="M15 4.5v11M5 5l6 5-6 5" />
  </svg>
);
