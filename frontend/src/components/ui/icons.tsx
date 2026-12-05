import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = (p: P): P => ({
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
  ...p,
});

export const CloseCircleIcon = (p: P) => (
  <svg {...base(p)} width={22} height={22}>
    <circle cx="12" cy="12" r="10" />
    <path d="m8.5 8.5 7 7m0-7-7 7" />
  </svg>
);

/** Outline triangle used on edge tabs; rotate via CSS/`style`. */
export const TriangleIcon = (p: P) => (
  <svg {...base(p)} viewBox="0 0 14 14" strokeWidth={1.8}>
    <path d="M2 2.5h10L7 11.5z" />
  </svg>
);

export const PlayIcon = (p: P) => (
  <svg {...base(p)} fill="currentColor" stroke="none">
    <path d="M7 4.5v15l12-7.5z" />
  </svg>
);
export const StepIcon = (p: P) => (
  <svg {...base(p)} fill="currentColor" stroke="none">
    <path d="M2.5 5v14l9.5-7zM12 5v14l9.5-7z" />
  </svg>
);
export const PauseIcon = (p: P) => (
  <svg {...base(p)} fill="currentColor" stroke="none">
    <rect x="6" y="4.5" width="4" height="15" rx="1" />
    <rect x="14" y="4.5" width="4" height="15" rx="1" />
  </svg>
);
export const CancelIcon = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M7.5 12h9" />
  </svg>
);
export const ResetIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 7v5h5" />
    <path d="M4.6 12A7.5 7.5 0 1 0 7 6.4" />
  </svg>
);
export const UndoIcon = (p: P) => (
  <svg {...base(p)} width={16} height={16}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);
export const RedoIcon = (p: P) => (
  <svg {...base(p)} width={16} height={16}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </svg>
);
export const ArrowTri = ({ dir, ...p }: P & { dir: 'up' | 'down' | 'left' | 'right' }) => {
  const d = {
    up: 'M12 4 22 18H2z',
    down: 'M12 20 2 6h20z',
    left: 'M4 12 18 2v20z',
    right: 'M20 12 6 22V2z',
  }[dir];
  return (
    <svg {...base(p)} fill="currentColor" stroke="none">
      <path d={d} />
    </svg>
  );
};
export const OrbitArrow = ({ flip, ...p }: P & { flip?: boolean }) => (
  <svg {...base(p)} viewBox="0 0 36 26" strokeWidth={4} style={flip ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M30 22C26 10 16 7 8 12" />
    <path d="M4 8l4 4 5-2" fill="currentColor" strokeWidth={2} />
  </svg>
);
export const CubeIcon = (p: P) => (
  <svg {...base(p)} strokeWidth={1.6}>
    <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z" fill="rgb(255 255 255 / 0.15)" />
    <path d="M4 7.5 12 12l8-4.5M12 12v9" />
  </svg>
);
export const DotIcon = (p: P) => (
  <svg {...base(p)} fill="currentColor" stroke="none">
    <circle cx="12" cy="12" r="10" />
  </svg>
);
