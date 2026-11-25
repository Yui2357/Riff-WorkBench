import { analytics, band, featurePages, learning, practice, songs, tools } from '../app/routes'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'
import { Card, EmptyState, IconTile, PageHeader, PendingBadge, RouteLink } from '../components/Ui'

interface Panel {
  title: string
  icon: IconName
  empty: string
  description: string
  to?: string
}

interface Feature {
  description: string
  workspace: Panel
  cards: Panel[]
}

export const features = {
  [practice.path]: {
    description: '練習メニューを組み立て、テクニックごとの練習を進める場所。',
    workspace: { title: '練習スペース', icon: 'practice', empty: '練習セッションはありません', description: 'メニューから練習を開始し、ここで練習の手順を確認できるようになります。' },
    cards: [
      { title: '練習メニュー', icon: 'list', empty: 'メニューは未登録です', description: '練習項目と各項目の時間をまとめて管理します。' },
      { title: '技術別トレーニング', icon: 'activity', empty: 'トレーニングは未登録です', description: 'ピッキングやカッティングなど、技術ごとの練習を扱います。' },
    ],
  },
  [songs.path]: {
    description: '練習中の曲をまとめ、フレーズやセクション単位で取り組む場所。',
    workspace: { title: 'TAB譜スペース', icon: 'song', empty: '表示するTAB譜はありません', description: 'TAB譜の表示・再生・区間練習をここで扱います。' },
    cards: [
      { title: '楽曲ライブラリ', icon: 'list', empty: '楽曲は未登録です', description: '曲名・アーティスト・テンポなどを管理します。' },
      { title: '部分練習', icon: 'practice', empty: '練習区間はありません', description: '曲中の練習したい区間を指定できるようになります。' },
    ],
  },
  [learning.path]: {
    description: '指板の位置関係と音楽理論を、ギター上で結びつける場所。',
    workspace: { title: '指板スペース', icon: 'fret', empty: '表示する教材はありません', description: 'ポジションや音の並びを指板上で確認できるようになります。' },
    cards: [
      { title: '音楽理論', icon: 'learning', empty: '教材は未登録です', description: '音程・スケール・コードを扱います。' },
      { title: '指板トレーニング', icon: 'practice', empty: '練習問題は未登録です', description: '各弦の音名やポジションの対応を練習します。' },
    ],
  },
  [tools.path]: {
    description: 'テンポ、チューニング、録音など練習を支えるツールの画面。',
    workspace: { title: '演奏録音', icon: 'recording', empty: '表示する録音はありません', description: '録音・再生と音声波形の表示をここで扱います。' },
    cards: [
      { title: 'メトロノーム', icon: 'metronome', empty: 'クリックを、練習の味方に。', description: '拍子・分割・スウィングから、自動テンポ上昇や無音小節まで。', to: '/tools/metronome' },
      { title: 'チューナー', icon: 'activity', empty: '音の中心を、捉える。', description: 'クロマチック・変則チューニングに対応。ニードルとストロボを切り替えて調律。', to: '/tools/tuner' },
    ],
  },
  [analytics.path]: {
    description: '練習時間と技術ごとの変化を見返し、次の練習につなげる場所。',
    workspace: { title: '練習の推移', icon: 'analytics', empty: 'グラフに表示できる記録はありません', description: '練習記録から期間ごとの練習量を表示します。' },
    cards: [
      { title: 'セッション履歴', icon: 'history', empty: '履歴はありません', description: 'セッションごとの内容と練習時間を扱います。' },
      { title: '演奏分析', icon: 'activity', empty: '分析結果はありません', description: '録音した演奏の分析結果を表示します。' },
    ],
  },
  [band.path]: {
    description: 'バンドで練習する曲と、演奏順を整理する場所。',
    workspace: { title: 'セットリスト', icon: 'list', empty: 'セットリストはありません', description: '演奏する曲と順番をまとめて確認できるようになります。' },
    cards: [
      { title: 'バンドの練習曲', icon: 'song', empty: '練習曲は未登録です', description: 'バンドで取り組む曲を管理します。' },
      { title: 'リハーサルの記録', icon: 'history', empty: 'リハーサルの記録はありません', description: '合わせ練習で確認した点を記録します。' },
    ],
  },
} satisfies Record<(typeof featurePages)[number]['path'], Feature>

export function FeaturePage({ label, feature }: { label: string; feature: Feature }) {
  const { workspace, cards } = feature

  return (
    <>
      <PageHeader label="ワークスペース" title={label} description={feature.description} />
      <section className="feature-workspace" aria-labelledby="feature-title">
        <div className="feature-heading">
          <IconTile icon={workspace.icon} />
          <h2 id="feature-title">{workspace.title}</h2>
          <PendingBadge />
        </div>
        <div className="feature-placeholder">
          <span className="feature-symbol"><Icon name={workspace.icon} size={29} /></span>
          <EmptyState title={workspace.empty}>{workspace.description}</EmptyState>
        </div>
      </section>
      <div className="feature-grid">
        {cards.map((panel, index) => (
          <Card key={panel.title} id={`feature-card-${index}`} title={panel.title} icon={panel.icon}
            tone={index === 0 ? 'violet' : 'amber'}>
            <EmptyState title={panel.empty}>{panel.description}</EmptyState>
            <div className="card-foot">{panel.to ? <RouteLink to={panel.to}>{panel.title}を開く</RouteLink> : <PendingBadge />}</div>
          </Card>
        ))}
      </div>
    </>
  )
}
