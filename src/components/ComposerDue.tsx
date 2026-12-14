import { useEffect, useState } from 'react'
import { AnimatePresence, m as motion } from 'motion/react'
import { jstToday } from '../../shared/game'

const WD = ['日', '月', '火', '水', '木', '金', '土']

/** YYYY-MM-DD に n 日足す */
function addDays(d: string, n: number) {
  const t = Date.parse(`${d}T00:00:00Z`) + n * 86400000
  return new Date(t).toISOString().slice(0, 10)
}
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay()
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`

/** 次の「曜日 w」(今日・明日と重なるときはその次の週) */
function nextWeekday(today: string, w: number) {
  let n = (w - weekday(today) + 7) % 7
  if (n <= 1) n += 7
  return addDays(today, n)
}

/** 入力欄の 📅 から開く期日の選択 (入力欄そのものは index.html の素の DOM) */
export function ComposerDue() {
  const [open, setOpen] = useState(false)
  const [due, setDue] = useState<string | null>(null)
  // 入力欄の右下にそろえて出す (PC とスマホで入力欄の幅が違う)
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)

  useEffect(() => {
    const onOpen = () => {
      setDue(window.__flick?.getDue?.() ?? null)
      const r = document.getElementById('composer')?.getBoundingClientRect()
      const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1
      setPos(r ? { top: (r.bottom + 8) / zoom, right: Math.max(8, window.innerWidth - r.right) / zoom } : null)
      setOpen((o) => !o)
    }
    window.addEventListener('flick:due', onOpen)
    return () => window.removeEventListener('flick:due', onOpen)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const pick = (d: string | null) => {
    window.__flick?.setDue?.(d)
    setOpen(false)
    ;(document.getElementById('memo') as HTMLTextAreaElement | null)?.focus()
  }

  const today = jstToday()
  const fri = nextWeekday(today, 5)
  const mon = nextWeekday(today, 1)
  const options: [string, string][] = [
    ['今日', today],
    ['明日', addDays(today, 1)],
    [`金曜 ${md(fri)}`, fri],
    [`月曜 ${md(mon)}`, mon],
  ]

  return (
    <AnimatePresence>
      {open && (
        <>
          <div className="due-pop-scrim" onClick={() => setOpen(false)} />
          <motion.div
            className="due-pop glass"
            role="dialog"
            aria-label="期日を選ぶ"
            data-testid="composer-due"
            style={pos ?? undefined}
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.15 }}
          >
            <div className="due-pop-head">⏰ 期日{due && <span>（いま {md(due)}・{WD[weekday(due)]}）</span>}</div>
            <div className="due-pop-chips">
              {options.map(([label, d]) => (
                <button key={label} className={`due-chip ${due === d ? 'on' : ''}`} onClick={() => pick(d)} data-testid="composer-due-opt">
                  {label}
                </button>
              ))}
            </div>
            <label className="due-pop-date">
              <span>日付を選ぶ</span>
              <input type="date" min={today} value={due ?? ''} onChange={(e) => e.target.value && pick(e.target.value)} data-testid="composer-due-date" />
            </label>
            {due && (
              <button className="link-btn" onClick={() => pick(null)} data-testid="composer-due-clear">
                期日なしにする
              </button>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
