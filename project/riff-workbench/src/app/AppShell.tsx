import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { matchPath, NavLink, Outlet, useLocation } from 'react-router'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'
import { metronomePage, tunerPage, pages, settingsPage, tools } from './routes'

interface Destination {
  path: string
  label: string
  icon: IconName
}

function NavigationLink({ destination }: { destination: Destination }) {
  return (
    <NavLink to={destination.path} end={destination.path !== tools.path} className="nav-link">
      <Icon name={destination.icon} />
      <span>{destination.label}</span>
    </NavLink>
  )
}

const mobilePrimary = pages.filter((page) => page.mobile)
const mobileSecondary = pages.filter((page) => !page.mobile)

function MobileNavigation() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const disclosure = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const secondaryActive = mobileSecondary.some((page) => matchPath(page.path, pathname))

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return

    function closeOnOutsidePointer(event: PointerEvent) {
      if (!disclosure.current?.contains(event.target as Node)) setOpen(false)
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [open])

  return (
    <nav className="mobile-nav" aria-label="メインナビゲーション">
      {mobilePrimary.map((page) => <NavigationLink key={page.path} destination={page} />)}
      <div
        className="mobile-more"
        ref={disclosure}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
        }}
        onKeyDown={(event) => {
          if (open && event.key === 'Escape') {
            setOpen(false)
            trigger.current?.focus()
          }
        }}
      >
        <button
          className={`nav-link${secondaryActive ? ' nav-highlight' : ''}`}
          type="button"
          ref={trigger}
          aria-expanded={open}
          aria-controls="mobile-more-panel"
          onClick={() => setOpen(!open)}
        >
          <Icon name="more" />
          <span>その他</span>
        </button>
        <div id="mobile-more-panel" className="mobile-popover" hidden={!open}
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest('a[aria-current="page"]')) {
              setOpen(false)
              trigger.current?.focus()
            }
          }}
        >
          <p className="nav-caption">その他の画面</p>
          {mobileSecondary.map((page) => <NavigationLink key={page.path} destination={page} />)}
        </div>
      </div>
    </nav>
  )
}

export function AppShell() {
  const { pathname } = useLocation()
  const active = [metronomePage, tunerPage, ...pages, settingsPage].find((page) => matchPath(page.path, pathname))
  const main = useRef<HTMLElement>(null)
  const previousPath = useRef(pathname)
  const pageLabel = active?.label ?? 'ページが見つかりません'

  useLayoutEffect(() => {
    document.title = `${pageLabel} | Riff Workbench`
    if (pathname === previousPath.current) return

    previousPath.current = pathname
    window.scrollTo(0, 0)
    main.current?.querySelector('h1')?.focus({ preventScroll: true })
  }, [pageLabel, pathname])

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault()
        main.current?.focus()
      }}>本文へ移動</a>
      <aside className="sidebar">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}mark.svg`} width="38" height="38" alt="" />
          <div className="brand-text"><strong>RIFF</strong><span>WORKBENCH</span></div>
        </div>
        <nav className="desktop-nav" aria-label="メインナビゲーション">
          <p className="nav-caption">ワークスペース</p>
          {pages.map((page) => <NavigationLink key={page.path} destination={page} />)}
        </nav>
        <div className="sidebar-footer">
          <NavigationLink destination={settingsPage} />
          <div className="version"><span aria-hidden="true" />初期開発版 <span>v0.3.1</span></div>
        </div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <div className="topbar-inner">
            <div className="breadcrumb">
              <span>ワークスペース</span><Icon name="chevron" size={13} />
              {(active === metronomePage || active === tunerPage) && <><NavLink to={tools.path}>ツール</NavLink><Icon name="chevron" size={13} /></>}
              <strong>{pageLabel}</strong>
            </div>
            <span className="topbar-brand">
              <img src={`${import.meta.env.BASE_URL}mark.svg`} width="28" height="28" alt="" />
              RIFF WORKBENCH
            </span>
            <NavLink to={settingsPage.path} end className="topbar-settings" aria-label="設定">
              <Icon name="settings" size={19} /><span>設定</span>
            </NavLink>
          </div>
        </div>
        <main ref={main} id="main-content" className="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      <MobileNavigation />
    </div>
  )
}
