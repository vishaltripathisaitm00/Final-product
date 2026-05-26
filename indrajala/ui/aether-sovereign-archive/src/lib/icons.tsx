import type { SVGProps } from "react";

const base: SVGProps<SVGSVGElement> = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  width: 18,
  height: 18,
};

type Props = SVGProps<SVGSVGElement>;

export const I = {
  dashboard: (p: Props) => (
    <svg {...base} {...p}><rect x="3" y="3" width="7" height="9" rx="2.5" /><rect x="3" y="14" width="7" height="7" rx="2.5" /><rect x="12" y="3" width="9" height="7" rx="2.5" /><rect x="12" y="12" width="9" height="9" rx="2.5" /></svg>
  ),
  net: (p: Props) => (
    <svg {...base} {...p}><circle cx="12" cy="5" r="2" /><circle cx="5" cy="12" r="2" /><circle cx="19" cy="12" r="2" /><circle cx="12" cy="19" r="2" /><path d="M12 7v10M7 12h10M7 7l10 10M17 7 7 17" /></svg>
  ),
  events: (p: Props) => (
    <svg {...base} {...p}><path d="M4 5h16M4 12h10M4 19h16" /><circle cx="18" cy="12" r="2" /></svg>
  ),
  oracle: (p: Props) => (
    <svg {...base} {...p}><path d="M12 2 4 6v6c0 5 3.5 8 8 10 4.5-2 8-5 8-10V6z" /><path d="M9.5 11.5 12 14l4-5" /></svg>
  ),
  heal: (p: Props) => (
    <svg {...base} {...p}><path d="M12 21s-7-4-7-11a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 7-7 11-7 11z" /></svg>
  ),
  sessions: (p: Props) => (
    <svg {...base} {...p}><circle cx="12" cy="8" r="3" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>
  ),
  keys: (p: Props) => (
    <svg {...base} {...p}><circle cx="9" cy="14" r="4" /><path d="m13 14 8-8M17 10l3 3" /></svg>
  ),
  insights: (p: Props) => (
    <svg {...base} {...p}><path d="M3 3v18h18" /><path d="m7 16 4-4 3 3 5-7" /></svg>
  ),
  settings: (p: Props) => (
    <svg {...base} {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.36.21.65.5.86.86" /></svg>
  ),
  search: (p: Props) => (
    <svg {...base} {...p}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
  ),
  bell: (p: Props) => (
    <svg {...base} {...p}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9z" /><path d="M10 21a2 2 0 0 0 4 0" /></svg>
  ),
  moon: (p: Props) => (
    <svg {...base} {...p}><path d="M21 12.5A9 9 0 1 1 11.5 3a7 7 0 0 0 9.5 9.5z" /></svg>
  ),
  sun: (p: Props) => (
    <svg {...base} {...p}><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></svg>
  ),
  pin: (p: Props) => (
    <svg {...base} {...p}><path d="M9 4h6l-1 4 4 5h-5v6l-2 2-2-2v-6H4l4-5z" /></svg>
  ),
  close: (p: Props) => (
    <svg {...base} {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>
  ),
  check: (p: Props) => (
    <svg {...base} {...p}><path d="M20 6 9 17l-5-5" /></svg>
  ),
  arrowRight: (p: Props) => (
    <svg {...base} {...p}><path d="M5 12h14M13 5l7 7-7 7" /></svg>
  ),
  spark: (p: Props) => (
    <svg {...base} {...p}><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /><circle cx="12" cy="12" r="3" /></svg>
  ),
  filter: (p: Props) => (
    <svg {...base} {...p}><path d="M3 5h18M6 12h12M10 19h4" /></svg>
  ),
  refresh: (p: Props) => (
    <svg {...base} {...p}><path d="M3 12a9 9 0 0 1 15.5-6.3M21 4v5h-5" /><path d="M21 12a9 9 0 0 1-15.5 6.3M3 20v-5h5" /></svg>
  ),
  plus: (p: Props) => (
    <svg {...base} {...p}><path d="M12 5v14M5 12h14" /></svg>
  ),
  copy: (p: Props) => (
    <svg {...base} {...p}><rect x="9" y="9" width="12" height="12" rx="2.5" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
  ),
  attach: (p: Props) => (
    <svg {...base} {...p}><path d="m21.4 11.6-8.7 8.7a6 6 0 0 1-8.5-8.5l9.1-9.1a4 4 0 0 1 5.7 5.7l-9.1 9.1a2 2 0 0 1-2.8-2.8l8.7-8.7" /></svg>
  ),
  mic: (p: Props) => (
    <svg {...base} {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3M8 21h8" /></svg>
  ),
  volume: (p: Props) => (
    <svg {...base} {...p}><path d="M4 10v4h4l5 4V6l-5 4z" /><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" /></svg>
  ),
  volumeOff: (p: Props) => (
    <svg {...base} {...p}><path d="M4 10v4h4l5 4V6l-5 4z" /><path d="m16 9 5 5M21 9l-5 5" /></svg>
  ),
  shield: (p: Props) => (
    <svg {...base} {...p}><path d="M12 2 4 6v6c0 5 3.5 8 8 10 4.5-2 8-5 8-10V6z" /></svg>
  ),
  bolt: (p: Props) => (
    <svg {...base} {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>
  ),
  automation: (p: Props) => (
    <svg {...base} {...p}><path d="M4 7h4l2 4 4-8 2 4h4" /><path d="M5 17h5M14 17h5" /><circle cx="12" cy="17" r="2" /></svg>
  ),
  connector: (p: Props) => (
    <svg {...base} {...p}><path d="M8 7H5a3 3 0 0 0 0 6h3" /><path d="M16 11h3a3 3 0 0 1 0 6h-3" /><path d="M8 12h8" /><path d="M9 4v6M15 14v6" /></svg>
  ),
  governance: (p: Props) => (
    <svg {...base} {...p}><path d="M4 21h16" /><path d="M6 18V9l6-4 6 4v9" /><path d="M9 18v-6M15 18v-6" /><path d="M10 3h4" /></svg>
  ),
  assets: (p: Props) => (
    <svg {...base} {...p}><rect x="3" y="4" width="7" height="7" rx="2" /><rect x="14" y="4" width="7" height="7" rx="2" /><rect x="3" y="15" width="7" height="5" rx="2" /><rect x="14" y="15" width="7" height="5" rx="2" /></svg>
  ),
  observability: (p: Props) => (
    <svg {...base} {...p}><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
  ),
  incident: (p: Props) => (
    <svg {...base} {...p}><path d="M12 3 2.8 19h18.4z" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
  ),
  recovery: (p: Props) => (
    <svg {...base} {...p}><path d="M4 4v6h6" /><path d="M20 20v-6h-6" /><path d="M5 10a7 7 0 0 1 12-3" /><path d="M19 14a7 7 0 0 1-12 3" /></svg>
  ),
  agents: (p: Props) => (
    <svg {...base} {...p}><rect x="5" y="7" width="14" height="11" rx="3" /><path d="M9 7V5a3 3 0 0 1 6 0v2" /><circle cx="10" cy="12" r="1" /><circle cx="14" cy="12" r="1" /><path d="M9 16h6" /></svg>
  ),
  portal: (p: Props) => (
    <svg {...base} {...p}><path d="M4 5h16v14H4z" /><path d="M8 9h8" /><path d="M8 13h4" /><path d="M17 13l-3 3 3 3" /></svg>
  ),
  docs: (p: Props) => (
    <svg {...base} {...p}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h6" /></svg>
  ),
  devtools: (p: Props) => (
    <svg {...base} {...p}><path d="m8 9-4 3 4 3" /><path d="m16 9 4 3-4 3" /><path d="m14 5-4 14" /></svg>
  ),
  cpu: (p: Props) => (
    <svg {...base} {...p}><rect x="5" y="5" width="14" height="14" rx="2" /><rect x="9" y="9" width="6" height="6" rx="1" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" /></svg>
  ),
  memory: (p: Props) => (
    <svg {...base} {...p}><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 6V4M11 6V4M15 6V4M19 6V4M7 18v2M11 18v2M15 18v2M19 18v2" /><path d="M7 10h10v4H7z" /></svg>
  ),
  network: (p: Props) => (
    <svg {...base} {...p}><path d="M12 2v6M12 16v6" /><circle cx="12" cy="12" r="4" /><path d="M2 12h6M16 12h6" /></svg>
  ),
  brain: (p: Props) => (
    <svg {...base} {...p}><path d="M9 3a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3Z" /><path d="M15 3a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3 3 3 0 0 1-3-3" /></svg>
  ),
  terminal: (p: Props) => (
    <svg {...base} {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m7 9 3 3-3 3M13 15h4" /></svg>
  ),
  chevronRight: (p: Props) => (
    <svg {...base} {...p}><path d="m9 6 6 6-6 6" /></svg>
  ),
  x: (p: Props) => (
    <svg {...base} {...p}><path d="M18 6 6 18M6 6l12 12" /></svg>
  ),
  chevronDown: (p: Props) => (
    <svg {...base} {...p}><path d="m6 9 6 6 6-6" /></svg>
  ),
  trendUp: (p: Props) => (
    <svg {...base} {...p}><path d="M3 17 9 11l4 4 8-8" /><path d="M17 4h4v4" /></svg>
  ),
  trendDown: (p: Props) => (
    <svg {...base} {...p}><path d="M3 7 9 13l4-4 8 8" /><path d="M17 20h4v-4" /></svg>
  ),
  workflow: (p: Props) => (
    <svg {...base} {...p}><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="15" y="3" width="6" height="6" rx="1" /><rect x="9" y="15" width="6" height="6" rx="1" /><path d="M6 9v3a2 2 0 0 0 2 2h1M18 9v3a2 2 0 0 1-2 2h-1M12 14v1" /></svg>
  ),
  mail: (p: Props) => (
    <svg {...base} {...p}><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m2 6 10 7 10-7" /></svg>
  ),
};

export type IconName = keyof typeof I;
