import type { ReactNode } from 'react'

const icons = {
  home: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.2"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.2"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.2"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.2"/></>,
  practice: <><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01"/></>,
  song: <><path d="M9 18V5l11-2v13M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2.3"/><ellipse cx="17" cy="16" rx="3" ry="2.3"/></>,
  learning: <><path d="M12 6v14M3.5 4.5h4a4.5 4.5 0 0 1 4.5 2.3 4.5 4.5 0 0 1 4.5-2.3h4V18h-4a5 5 0 0 0-4.5 2 5 5 0 0 0-4.5-2h-4z"/></>,
  tools: <><path d="M4 7h16M4 12h16M4 17h16"/><path d="M8 5v4m8 1v4m-6 1v4" strokeWidth="3"/></>,
  analytics: <><path d="M4 4v16h16M8.5 15l4-4 3 2.5L20 7"/></>,
  band: <><circle cx="9" cy="8" r="3"/><path d="M15.5 5.2a3 3 0 0 1 0 5.6M3.5 19v-2a4 4 0 0 1 4-4h3a4 4 0 0 1 4 4v2zm13-6a4 4 0 0 1 4 4v2"/></>,
  settings: <><path d="m10 3-.6 2.4-2.1 1.2-2.4-.7-2 3.4 1.8 1.8v2l-1.8 1.8 2 3.4 2.4-.7 2.1 1.2.6 2.2h4l.6-2.2 2.1-1.2 2.4.7 2-3.4-1.8-1.8v-2l1.8-1.8-2-3.4-2.4.7-2.1-1.2L14 3z"/><circle cx="12" cy="12" r="3"/></>,
  more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  calendar: <><rect x="4" y="6" width="16" height="14" rx="2"/><path d="M8 4v4m8-4v4M4 11h16"/></>,
  clock: <><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/></>,
  history: <><path d="M4 11a8 8 0 1 1 1.5 6M4 6v5h5m3-4v5l3 2"/></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  chevron: <path d="m9 6 6 6-6 6"/>,
  activity: <path d="M3 13h4l3-7 4 12 3-6h4"/>,
  moon: <path d="M20 15a8.5 8.5 0 0 1-11-11 8.5 8.5 0 1 0 11 11Z"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/></>,
  monitor: <><rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M12 17v3m-4 0h8"/></>,
  database: <><ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v12c0 1.7 3.6 3 8 3s8-1.3 8-3v-12M4 11.5c0 1.7 3.6 3 8 3s8-1.3 8-3"/></>,
  metronome: <><path d="M10 3h4l5 17H5L10 3Zm2 12 6-9m-9 9h6"/></>,
  fret: <><path d="M4 7h16M4 12h16M4 17h16M8 5v14m8-14v14"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/></>,
  info: <><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5m0-8h.01"/></>,
  list: <><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></>,
  recording: <><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/></>,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof icons

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      {icons[name]}
    </svg>
  )
}
