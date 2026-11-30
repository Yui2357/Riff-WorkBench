import type { IconName } from '../components/Icon'

export const home = { path: '/', label: 'ホーム', icon: 'home', mobile: true } as const

export const featurePages = [
  { path: '/practice', label: 'プラクティス', icon: 'practice', mobile: true },
  { path: '/songs', label: 'ソング', icon: 'song', mobile: true },
  { path: '/learning', label: 'ラーニング', icon: 'learning', mobile: false },
  { path: '/tools', label: 'ツール', icon: 'tools', mobile: true },
  { path: '/analytics', label: 'アナリティクス', icon: 'analytics', mobile: false },
  { path: '/band', label: 'バンド', icon: 'band', mobile: false },
] as const satisfies ReadonlyArray<{ path: string; label: string; icon: IconName; mobile: boolean }>

export const [practice, songs, learning, tools, analytics, band] = featurePages
export const pages = [home, ...featurePages] as const
export const settingsPage = { path: '/settings', label: '設定', icon: 'settings' } as const
export const metronomePage = { path: '/tools/metronome', label: 'メトロノーム', icon: 'metronome' } as const
export const tunerPage = { path: '/tools/tuner', label: 'チューナー', icon: 'activity' } as const
