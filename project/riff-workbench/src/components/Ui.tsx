import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from './Icon'
import type { IconName } from './Icon'

export function PageHeader({ label, title, description, meta }: {
  label?: string; title: string; description: string; meta?: ReactNode
}) {
  return (
    <header className="page-header">
      <div>
        {label && <p className="eyebrow">{label}</p>}
        <h1 tabIndex={-1}>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {meta}
    </header>
  )
}

export function Card({ id, title, icon, tone, children }: {
  id: string; title: string; icon: IconName; tone?: 'mint' | 'violet' | 'amber'; children: ReactNode
}) {
  return (
    <section className="card" aria-labelledby={id}>
      <div className="card-heading">
        <IconTile icon={icon} tone={tone} />
        <h2 id={id}>{title}</h2>
      </div>
      {children}
    </section>
  )
}

export function IconTile({ icon, tone = 'mint' }: { icon: IconName; tone?: 'mint' | 'violet' | 'amber' }) {
  return <span className={`icon-tile tone-${tone}`}><Icon name={icon} size={17} /></span>
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty-state">
      <p className="empty-title">{title}</p>
      <p className="muted">{children}</p>
    </div>
  )
}

export function RouteLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="route-link">{children}<Icon name="arrow" size={17} /></Link>
}

export function PendingBadge() {
  return <span className="pending-badge"><span aria-hidden="true" />未実装</span>
}
