import { useEffect, useState } from 'react'
import { m as motion, useDragControls } from 'motion/react'
import type { Review as ReviewData, ReviewItem } from '../../shared/types'
import { WEIGHT_LABEL, jstToday } from '../../shared/game'
import { api } from '../api'

const DAY = 86400000
const JST = 9 * 3600000
/** YYYY-MM-DD を日数だけずらす */
const shift = (d: string, days: number) => new Date(Date.parse(`${d}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
const jstTime = (t: number) => new Date(t + JST).toISOString().slice(11, 16)
const WEEK = ['日', '月', '火', '水', '木', '金', '土']
const dayLabel = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}（${WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()]}）`

type Kind = 'added' | 'progressed' | 'done'
const KINDS: { key: Kind; icon: string; label: string; empty: string }[] = [
  { key: 'added', icon: '＋', label: '増えた', empty: '増えたタスクはありません' },
  { key: 'progressed', icon: '▶', label: '進んだ', empty: '進行中にしたタスクはありません' },
  { key: 'done', icon: '✓', label: '終わった', empty: '終わったタスクはありません' },
]
const STATUS_JA = { todo: '未着手', doing: '進行中', done: '完了' } as const

/** 今日の振り返り: その日に 増えた / 進んだ / 終わった タスクをボタンで切り替えて見る */
export function Review({ onClose, onOpenTask, toast }: { onClose: () => void; onOpenTask: (id: string) => boolean; toast: (text: string) => void }) {
  const today = jstToday()
  const [date, setDate] = useState(today)
  const [data, setData] = useState<ReviewData | null>(null)
  const [kind, setKind] = useState<Kind | null>(null)
  const controls = useDragControls()

  useEffect(() => {
    let alive = true
    setData(null)
    api.review(date).then(
      (r) => {
        if (!alive) return
        setData(r)
        // 最初は中身のある一番左のボタンを開く
        setKind((k) => k ?? KINDS.find((x) => r[x.key].length > 0)?.key ?? 'added')
      },
      () => alive && setData({ date, added: [], progressed: [], done: [] }),
    )
    return () => {
      alive = false
    }
  }, [date])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const list = data && kind ? data[kind] : null
  const copy = async () => {
    if (!data) return
    const line = (i: ReviewItem) => `・${i.parentTitle ? `${i.parentTitle} > ` : ''}${i.title}${i.kids ? `（子タスク${i.kids}件完了）` : ''}`
    const text = [`【${dayLabel(date)}の振り返り】`, ...KINDS.map((k) => `■ ${k.label}（${data[k.key].length}件）\n${data[k.key].map(line).join('\n') || '・なし'}`)].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      toast('コピーしました')
    } catch {
      toast('コピーできませんでした')
    }
  }

  return (
    <>
      <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div
        className="sheet glass review"
        role="dialog"
        aria-label="今日の振り返り"
        data-testid="review"
        initial={{ y: '105%' }}
        animate={{ y: 0 }}
        exit={{ y: '105%' }}
        transition={{ type: 'spring', stiffness: 400, damping: 40 }}
        drag="y"
        dragListener={false}
        dragControls={controls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.04, bottom: 0.9 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 110 || info.velocity.y > 600) onClose()
        }}
      >
        <div className="grab-zone" onPointerDown={(e) => controls.start(e)}>
          <div className="grabber" />
        </div>
        <div className="review-head">
          <h2 className="sheet-h">{date === today ? '今日' : date === shift(today, -1) ? '昨日' : dayLabel(date)}の振り返り</h2>
          <div className="review-days">
            <button className="sort-btn" onClick={() => setDate(shift(date, -1))} aria-label="前の日" data-testid="review-prev">
              ‹
            </button>
            <span data-testid="review-date">{dayLabel(date)}</span>
            <button className="sort-btn" disabled={date >= today} onClick={() => setDate(shift(date, 1))} aria-label="次の日" data-testid="review-next">
              ›
            </button>
          </div>
        </div>
        {/* 一覧は真ん中でスクロールし、3つのボタンは下に固定 (切り替えても位置が動かない) */}
        <div className="review-body">
          {!list ? (
            <div className="skel-list">
              <div className="skel skel-card" />
            </div>
          ) : list.length === 0 ? (
            <p className="muted feed-empty">{KINDS.find((k) => k.key === kind)!.empty}</p>
          ) : (
            <ul className="review-list" data-testid="review-list">
              {list.map((i) => (
                <li key={i.id}>
                  <button
                    className="review-item"
                    onClick={() => {
                      if (onOpenTask(i.id)) onClose()
                      else toast('このタスクはボードにありません（7日より前の完了は「履歴」へ）')
                    }}
                    data-testid="review-item"
                  >
                    <time>{jstTime(i.at)}</time>
                    <span className="history-title">
                      {i.parentTitle && <small>{i.parentTitle} › </small>}
                      {i.title}
                      {i.requestedBy && <small className="review-req"> ・ {i.requestedBy}さんから</small>}
                    </span>
                    {i.kids ? <span className="review-chip">子タスク{i.kids}件完了</span> : kind === 'added' && <span className={`review-chip s-${i.status}`}>{STATUS_JA[i.status]}</span>}
                    {i.weight && <span className="review-chip">{WEIGHT_LABEL[i.weight]}</span>}
                    {kind === 'done' && !!i.xp && <span className="xp-chip done">+{i.xp}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="review-kinds" role="tablist">
          {KINDS.map((k) => (
            <button
              key={k.key}
              role="tab"
              aria-selected={kind === k.key}
              className={`review-kind k-${k.key} ${kind === k.key ? 'on' : ''}`}
              onClick={() => setKind(k.key)}
              data-testid={`review-${k.key}`}
            >
              <span className="review-kind-label">
                {k.icon} {k.label}
              </span>
              <b data-testid={`review-count-${k.key}`}>{data ? data[k.key].length : '…'}</b>
            </button>
          ))}
        </div>
        <div className="review-foot">
          <button className="pill-btn ghost small" disabled={!data} onClick={copy} data-testid="review-copy">
            テキストでコピー
          </button>
        </div>
      </motion.div>
    </>
  )
}
