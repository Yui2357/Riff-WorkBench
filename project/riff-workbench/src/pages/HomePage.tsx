import { Link } from 'react-router'
import { analytics, learning, practice, songs, tools } from '../app/routes'
import { Icon } from '../components/Icon'
import { Card, EmptyState, IconTile, PageHeader, PendingBadge, RouteLink } from '../components/Ui'

const quickLinks = [
  { ...practice, description: '練習メニューと練習枠', tone: 'mint' },
  { ...songs, description: '練習曲とTAB譜の画面', tone: 'violet' },
  { ...tools, description: 'メトロノーム・チューナーの画面', tone: 'amber' },
] as const

function FretboardArt() {
  return (
    <svg className="fretboard-art" aria-hidden="true" viewBox="0 0 535 285" fill="none">
      <defs>
        <pattern id="grid" width="21" height="21" patternUnits="userSpaceOnUse">
          <path d="M21 0H0V21" stroke="#91e5c7" strokeOpacity=".15" />
        </pattern>
        <linearGradient id="art-fade">
          <stop stopColor="#fff" stopOpacity="0" /><stop offset=".27" stopColor="#fff" />
        </linearGradient>
        <mask id="art-mask"><path fill="url(#art-fade)" d="M0 0h535v285H0z" /></mask>
        <linearGradient id="board" x1="20" y1="20" x2="530" y2="155" gradientUnits="userSpaceOnUse">
          <stop stopColor="#225c53" /><stop offset="1" stopColor="#153a39" />
        </linearGradient>
      </defs>
      <g mask="url(#art-mask)">
        <path fill="url(#grid)" d="M0 0h535v285H0z" />
        <g stroke="#78b8a5" opacity=".37">
          <circle cx="359" cy="141" r="123" /><circle cx="359" cy="141" r="99" strokeDasharray="3 5" />
          <path d="M359 6v270M225 141h268M245 27l228 228M245 255 473 27" strokeDasharray="2 7" />
          <path d="M114 47h50m-25-5v10m301 176h52m-26-5v10M464 36h32m-16-5v10" />
        </g>
        <g transform="translate(89 125) rotate(-13 235 45)">
          <path d="M0 2 513 11v70L0 90Z" fill="url(#board)" stroke="#8cd7bd" strokeOpacity=".7" />
          <g stroke="#88d6ba" strokeOpacity=".6">
            <path d="M34 3v86M98 4v84m59-83v82m55-81v80m50-79v78m46-77v76m42-75v74m39-73v72m36-72v71m33-70v69m30-69v68" />
            <path d="M0 13l513 7M0 26l513 5M0 39l513 2M0 52l513-1M0 65l513-4M0 78l513-7" />
          </g>
          <g fill="#a8f0d1" opacity=".8">
            <circle cx="126" cy="46" r="3" /><circle cx="185" cy="46" r="3" />
            <circle cx="237" cy="46" r="3" /><circle cx="285" cy="46" r="3" />
            <circle cx="330" cy="26" r="2.8" /><circle cx="330" cy="66" r="2.8" />
            <circle cx="406" cy="46" r="3" /><circle cx="473" cy="46" r="3" />
          </g>
          <g fill="#a0f4d2" stroke="#a0f4d2">
            <circle cx="186" cy="64" r="9" fillOpacity=".20" /><circle cx="186" cy="64" r="3.4" />
            <circle cx="238" cy="53" r="9" fillOpacity=".20" /><circle cx="238" cy="53" r="3.4" />
            <circle cx="286" cy="31" r="9" fillOpacity=".20" /><circle cx="286" cy="31" r="3.4" />
          </g>
        </g>
        <g stroke="#8ce5c2" strokeOpacity=".67">
          <path d="M420 238h10m-5-5v10M455 203h10m-5-5v10M258 55h10m-5-5v10" />
          <path d="M354 230h24l15-15h29M172 73h34l12 12h28" />
          <circle cx="425" cy="215" r="3" /><circle cx="249" cy="85" r="3" />
        </g>
      </g>
    </svg>
  )
}

export function HomePage() {
  const now = new Date()
  const date = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' }).format(now)

  return (
    <>
      <PageHeader label="ダッシュボード" title="ホーム"
        description="今日の練習と、これまでの記録をまとめて確認。"
        meta={<div className="date-chip"><Icon name="calendar" size={17} /><span>{date}</span></div>} />
      <section className="today" aria-labelledby="today-title">
        <FretboardArt />
        <div className="today-content">
          <p className="today-label"><span aria-hidden="true" />練習プラン</p>
          <h2 id="today-title">今日の練習</h2>
          <p className="today-copy">今日の練習メニューは未設定です。<br />メニュー作成と練習開始は今後追加予定です。</p>
          <RouteLink to={practice.path}>プラクティスを開く</RouteLink>
        </div>
      </section>
      <div className="dashboard-grid">
        <Card id="time-title" title="練習時間" icon="clock">
          <EmptyState title="まだ計測されていません">練習時間の計測は今後追加予定です。</EmptyState>
          <Link to={analytics.path} className="card-link">アナリティクスを開く<Icon name="chevron" size={15} /></Link>
        </Card>
        <Card id="history-title" title="最近の練習履歴" icon="history" tone="violet">
          <EmptyState title="練習履歴はありません">練習の記録機能は今後追加予定です。</EmptyState>
          <div className="card-foot"><PendingBadge /></div>
        </Card>
        <Card id="songs-title" title="練習中の楽曲" icon="song" tone="amber">
          <EmptyState title="練習中の楽曲はありません">楽曲の登録は今後追加予定です。</EmptyState>
          <Link to={songs.path} className="card-link">ソングを開く<Icon name="chevron" size={15} /></Link>
        </Card>
        <Card id="skills-title" title="技術別の進捗" icon="activity" tone="violet">
          <EmptyState title="技術別の記録はありません">テクニックごとの記録と振り返りは今後追加予定です。</EmptyState>
          <Link to={learning.path} className="card-link">ラーニングを開く<Icon name="chevron" size={15} /></Link>
        </Card>
        <Card id="quick-title" title="クイックアクセス" icon="tools">
          <ul className="quick-list">
            {quickLinks.map(({ path, label, description, icon, tone }) => (
              <li key={path}>
                <Link to={path} className="quick-link">
                  <IconTile icon={icon} tone={tone} />
                  <span><strong>{label}</strong><small>{description}</small></span>
                  <Icon name="chevron" size={16} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}
