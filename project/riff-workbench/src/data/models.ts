export type Theme = 'dark' | 'light' | 'system'

export interface AppSettings {
  theme: Theme
}

// 日時は ISO 8601（UTC）、所要時間は秒。保存先と追加項目は各機能で決める。
export interface PracticeSession {
  id: string
  startedAt: string
  durationSeconds: number
  menuId?: string
  songId?: string
  skillIds: string[]
}

export interface PracticeMenu {
  id: string
  title: string
  items: Array<{ id: string; title: string; durationSeconds: number; skillId?: string }>
}

export interface SkillProgress {
  skillId: string
  totalPracticeSeconds: number
  updatedAt: string
}

export interface SongMetadata {
  id: string
  title: string
  artist?: string
  tempoBpm?: number
}
