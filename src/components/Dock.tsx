import { AnimatePresence, m as motion } from 'motion/react'
import { FONT_LABEL, NEXT_FONT, type FontSize } from '../display'
import { useState } from 'react'
import type { User } from '../../shared/types'
import { SKIN_MAP } from '../../shared/game'
import { EVENT_SKIN_MAP } from '../../shared/extras'
import { CheckCircleIcon, PeopleIcon, SwordIcon } from './icons'

export type View = 'me' | 'people' | 'game'

const ITEMS: { key: View; label: string; Icon: typeof CheckCircleIcon }[] = [
  { key: 'me', label: '自分', Icon: CheckCircleIcon },
  { key: 'people', label: 'みんな', Icon: PeopleIcon },
  { key: 'game', label: '冒険', Icon: SwordIcon },
]

interface Props {
  view: View
  onChange: (v: View) => void
  user: User | null
  onLogout: () => void
  badge: number // 未使用 SP
  /** みんなタブの未読 (自分宛ての通知) */
  peopleBadge?: number
  /** 自分タブ: 新しいコメントの数 */
  meBadge?: number
  onHistory: () => void
  onHelp: () => void
  onCalendar: () => void
  /** 「新しくなったこと」をもう一度見る */
  onWhatsNew: () => void
  font: FontSize
  onFont: (f: FontSize) => void
  /** シンプル表示 (冒険のタブを出さない) */
  simple: boolean
  onSimple: (v: boolean) => void
  /** 管理者だけ: 集計 */
  onStats?: () => void
  theme: Theme
  onTheme: (t: Theme) => void
}

export type Theme = 'auto' | 'light' | 'dark'
const THEME_LABEL: Record<Theme, string> = { auto: '自動', light: 'ライト', dark: 'ダーク' }
const NEXT_THEME: Record<Theme, Theme> = { auto: 'light', light: 'dark', dark: 'auto' }

export function Dock({ view, onChange, user, onLogout, badge, peopleBadge = 0, meBadge = 0, onHistory, onHelp, onCalendar, onWhatsNew, font, onFont, simple, onSimple, onStats, theme, onTheme }: Props) {
  const [menu, setMenu] = useState(false)
  const items = simple ? ITEMS.filter((i) => i.key !== 'game') : ITEMS
  return (
    <div className="dock">
      <nav className="tabbar glass" role="tablist">
        {items.map(({ key, label, Icon }) => {
          const on = view === key
          return (
            <button key={key} role="tab" aria-selected={on} data-testid={`nav-${key}`} className={`tab ${on ? 'on' : ''}`} onClick={() => onChange(key)}>
              {on && <motion.span layoutId="tab-pill" className="tab-pill" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
              <span className="tab-icon">
                <Icon />
              </span>
              <span className="tab-label">{label}</span>
              {key === 'me' && meBadge > 0 && (
                <span className="tab-count comment" data-testid="me-badge" title="新しいコメント">
                  {meBadge > 9 ? '9+' : meBadge}
                </span>
              )}
              {key === 'people' && peopleBadge > 0 && (
                <span className="tab-count notice" data-testid="people-badge">
                  {peopleBadge > 9 ? '9+' : peopleBadge}
                </span>
              )}
              {key === 'game' && badge > 0 && (
                <span className="tab-count sp" data-testid="sp-badge">
                  {badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="avatar-wrap">
        <button className="avatar glass" onClick={() => setMenu((m) => !m)} aria-label="アカウント" data-testid="avatar">
          <Avatar name={user?.name || user?.email || '?'} picture={user?.picture} />
        </button>
        <AnimatePresence>
          {menu && (
            <>
              <div className="menu-scrim" onClick={() => setMenu(false)} />
              <motion.div
                className="menu glass"
                initial={{ opacity: 0, scale: 0.8, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 6 }}
                transition={{ duration: 0.16 }}
                style={{ transformOrigin: 'bottom right' }}
              >
                <div className="menu-email">{user?.email}</div>
                <button
                  className="menu-item"
                  data-testid="menu-history"
                  onClick={() => {
                    setMenu(false)
                    onHistory()
                  }}
                >
                  📒 履歴・エクスポート
                </button>
                <button
                  className="menu-item"
                  data-testid="menu-calendar"
                  onClick={() => {
                    setMenu(false)
                    onCalendar()
                  }}
                >
                  📅 カレンダーに表示
                </button>
                <button
                  className="menu-item"
                  data-testid="menu-whatsnew"
                  onClick={() => {
                    setMenu(false)
                    onWhatsNew()
                  }}
                >
                  ✨ 新しくなったこと
                </button>
                <button
                  className="menu-item"
                  data-testid="menu-help"
                  onClick={() => {
                    setMenu(false)
                    onHelp()
                  }}
                >
                  ❓ 使い方
                </button>
                <button className="menu-item" data-testid="menu-theme" onClick={() => onTheme(NEXT_THEME[theme])}>
                  🌓 見た目: {THEME_LABEL[theme]}
                </button>
                <button className="menu-item" data-testid="menu-font" onClick={() => onFont(NEXT_FONT[font])}>
                  🔤 文字の大きさ: {FONT_LABEL[font]}
                </button>
                <button className="menu-item" data-testid="menu-simple" onClick={() => onSimple(!simple)} aria-pressed={simple}>
                  {simple ? '🎮 ゲームを表示する' : '📄 シンプル表示（ゲームを隠す）'}
                </button>
                {onStats && (
                  <button
                    className="menu-item"
                    data-testid="menu-stats"
                    onClick={() => {
                      setMenu(false)
                      onStats()
                    }}
                  >
                    📊 集計（管理者）
                  </button>
                )}
                <button
                  className="menu-item danger"
                  data-testid="logout"
                  onClick={() => {
                    setMenu(false)
                    onLogout()
                  }}
                >
                  ログアウト
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

/** アイコン。スキンを選んでいればスキン、なければ Google の写真 (なければ頭文字) */
export function Avatar({ name, picture, size = 44, skin }: { name: string; picture?: string; size?: number; skin?: string | null }) {
  const sk = skin ? (SKIN_MAP[skin] ?? EVENT_SKIN_MAP[skin]) : undefined
  if (sk)
    return (
      <span className="av-skin" style={{ width: size, height: size, fontSize: size * 0.58, background: sk.bg }} role="img" aria-label={sk.name}>
        {'img' in sk && sk.img ? <img className="av-skin-img" src={sk.img} alt="" width={size} height={size} draggable={false} /> : sk.emoji}
      </span>
    )
  return picture ? (
    <img className="av-img" src={picture} alt="" width={size} height={size} referrerPolicy="no-referrer" />
  ) : (
    <span className="av-text" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}
