/** Small hand-drawn icon set. Stroke-based so icons inherit host label colors. */

import React from 'react';

export type IconName =
  | 'undo'
  | 'redo'
  | 'fit'
  | 'chevron'
  | 'close'
  | 'eye'
  | 'eyeOff'
  | 'export'
  | 'inspector'
  | 'cage'
  | 'iso'
  | 'curvature'
  | 'surface'
  | 'solid'
  | 'intent'
  | 'history'
  | 'edit'
  | 'trash'
  | 'check'
  | 'warning'
  | 'sparkle'
  | 'view'
  | 'cube'
  | 'arrowUpRight'
  | 'pivot'
  | 'instances'
  | 'translate'
  | 'rotate'
  | 'scale';

const PATHS: Record<IconName, string[]> = {
  undo: ['M9 14 4 9l5-5', 'M4 9h9a6 6 0 0 1 0 12h-3'],
  redo: ['m15 14 5-5-5-5', 'M20 9h-9a6 6 0 0 0 0 12h3'],
  fit: ['M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'],
  chevron: ['m6 9 6 6 6-6'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  eye: ['M2.6 12S6.1 6 12 6s9.4 6 9.4 6-3.5 6-9.4 6S2.6 12 2.6 12Z', 'M12 9.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4Z'],
  eyeOff: ['M3 3l18 18', 'M10.6 6.2A10 10 0 0 1 12 6c5.9 0 9.4 6 9.4 6a15.4 15.4 0 0 1-2.5 3.2', 'M6.4 7.7A15.6 15.6 0 0 0 2.6 12s3.5 6 9.4 6c1.4 0 2.7-.3 3.9-.8', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'],
  export: ['M12 3v12', 'm8 7 4-4 4 4', 'M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5'],
  inspector: ['M4 5h16v14H4z', 'M14.5 5v14', 'M17.6 8.5h.01', 'M17.6 11.5h.01'],
  cage: ['M5 6.5h3v3H5z', 'M16 14.5h3v3h-3z', 'M8 8l8 8', 'M16 8l-8 8'],
  iso: ['M4 8c4-4.5 12-4.5 16 0', 'M4 12c4-4.5 12-4.5 16 0', 'M4 16c4-4.5 12-4.5 16 0'],
  curvature: ['M3 17c3.3-9 14.7-9 18 0', 'M6.7 17c2.2-4.7 8.4-4.7 10.6 0', 'M10.2 17c1-1.8 2.6-1.8 3.6 0'],
  surface: ['M3 16c3.5-7.5 7-7.5 9-3.5s5.5 4 9-3.5', 'M3 19c3.5-7.5 7-7.5 9-3.5s5.5 4 9-3.5'],
  solid: ['m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z', 'M12 12l8-4.5', 'M12 12 4 7.5', 'M12 12v9'],
  intent: ['M12 3l7 3v5c0 4.4-2.8 7.6-7 9-4.2-1.4-7-4.6-7-9V6l7-3Z', 'm9 12 2 2 4-4'],
  history: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5', 'M12 7v5l3 2'],
  edit: ['M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z', 'M14 6l4 4'],
  trash: ['M5 7h14', 'M9 7V5h6v2', 'M7 7l1 12h8l1-12', 'M10 11v5', 'M14 11v5'],
  check: ['m5 12 4.5 4.5L19 6.5'],
  warning: ['M12 3.5 2.8 20h18.4L12 3.5Z', 'M12 9v5', 'M12 17h.01'],
  sparkle: ['M12 3l1.7 5.5L19 10l-5.3 1.5L12 17l-1.7-5.5L5 10l5.3-1.5L12 3Z', 'M19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z'],
  view: ['M3 12s3.2-5.5 9-5.5S21 12 21 12s-3.2 5.5-9 5.5S3 12 3 12Z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z'],
  cube: ['m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z', 'M4 7.5 12 12l8-4.5', 'M12 12v9'],
  arrowUpRight: ['M7 17 17 7', 'M9 7h8v8'],
  pivot: ['M12 3v4', 'M12 17v4', 'M3 12h4', 'M17 12h4', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z'],
  instances: ['M8 8h10v10H8z', 'M5 15V5h10'],
  translate: ['M5 12h14', 'm15 8 4 4-4 4', 'm9 8-4 4 4 4', 'M12 5v14', 'm8 9 4-4 4 4', 'm8 15 4 4 4-4'],
  rotate: ['M20 12a8 8 0 1 1-2.4-5.7', 'M20 4v5h-5'],
  scale: ['M5 19 19 5', 'M13 5h6v6', 'M5 13v6h6'],
};

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  const paths = PATHS[name] ?? PATHS.sparkle;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

export interface ToolButtonProps {
  icon: IconName;
  label: string;
  title?: string;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  labelAlways?: boolean;
  className?: string;
  children?: React.ReactNode;
  ariaLabel?: string;
  ariaPressed?: boolean;
  ariaExpanded?: boolean;
  ariaHaspopup?: boolean;
}

/** Compact workbench button with an icon and optional label. */
export function ToolButton({
  icon,
  label,
  title,
  onClick,
  disabled = false,
  active = false,
  labelAlways = false,
  className = '',
  children,
  ariaLabel,
  ariaPressed,
  ariaExpanded,
  ariaHaspopup,
}: ToolButtonProps) {
  return (
    <button
      type="button"
      className={`tim3d-tool-btn ${labelAlways ? 'is-label-always' : ''} ${className}`}
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      aria-label={ariaLabel ?? label}
      aria-pressed={ariaPressed ?? (active ? true : undefined)}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      data-active={active ? 'true' : 'false'}
    >
      <span className="tim3d-tool-btn-icon">
        <Icon name={icon} size={16} />
      </span>
      <span className="tim3d-tool-btn-label">{label}</span>
      {children}
    </button>
  );
}
