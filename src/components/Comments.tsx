import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Comment, Person } from '../../shared/types'
import { api, type XpChange } from '../api'
import { Avatar } from './Dock'

const JST = 9 * 3600000
const when = (t: number) => {
  const d = new Date(t + JST)
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

/** タスクへのコメント (自分のタスクにも他の人のタスクにも書ける) */
export function Comments({ taskId, onCount, toast, onXp, fresh = 0 }: { taskId: string; onCount?: (n: number) => void; toast?: (text: string) => void; onXp?: (xp: XpChange | null) => void; fresh?: number }) {
  const [list, setList] = useState<Comment[] | null>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [people, setPeople] = useState<Person[]>([])
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    api.people().then((r) => setPeople(r.people), () => {})
  }, [])
  // 入力中の「@○○」(カーソルの直前) → 候補
  const at = text.match(/[@＠]([^@＠\s]*)$/)
  const candidates = at ? people.filter((p) => !p.isMe && p.name.toLowerCase().startsWith(at[1].toLowerCase())).slice(0, 6) : []
  const pick = (p: Person) => {
    setText(text.replace(/[@＠][^@＠\s]*$/, `@${p.name} `))
    input.current?.focus()
  }

  const load = () =>
    api.comments(taskId).then(
      (r) => {
        setList(r.comments)
        onCount?.(r.comments.length)
      },
      () => setList([]),
    )
  useEffect(() => {
    load()
  }, [taskId])

  const send = async () => {
    const body = text.trim()
    if (!body) return
    setSending(true)
    try {
      const r = await api.addComment(taskId, body)
      setText('')
      // 困っている人のタスクにコメントしたら助け合いボーナス
      if (r.xp) {
        toast?.(`🤝 助け合いボーナス +${r.xp.amount} XP・💰${r.xp.gold}`)
        onXp?.(r.xp)
      }
      await load()
    } catch {
      toast?.('送信できませんでした')
    } finally {
      setSending(false)
    }
  }

  const remove = async (id: number) => {
    setList((l) => l?.filter((c) => c.id !== id) ?? l)
    try {
      await api.deleteComment(id)
      load()
    } catch {
      toast?.('削除できませんでした')
    }
  }

  // 新着があるときは、読み込めたらコメント欄までスクロールする (詳細の下のほうにあるため)
  const box = useRef<HTMLDivElement>(null)
  const scrolled = useRef(false)
  useEffect(() => {
    if (!fresh || !list?.length || scrolled.current) return
    scrolled.current = true
    setTimeout(() => box.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350)
  }, [list, fresh])
  // 新着: 他の人のコメントのうち、新しいほうから fresh 件
  const freshIds = new Set((list ?? []).filter((c) => !c.mine).slice(-fresh).map((c) => c.id))
  if (!fresh) freshIds.clear()
  return (
    <div className="comments" ref={box} data-testid="comments">
      <div className="due-label">💬 コメント{list?.length ? ` ${list.length}` : ''}</div>
      {list && list.length > 0 && (
        <ul>
          {list.map((c) => (
            <li key={c.id} className={freshIds.has(c.id) ? 'fresh' : ''} data-testid="comment">
              <Avatar name={c.user.name} picture={c.user.picture} skin={c.user.skin} size={24} />
              <div className="comment-body">
                <div className="comment-head">
                  <b>{c.user.name}</b>
                  <time>{when(c.createdAt)}</time>
                  {freshIds.has(c.id) && <span className="comment-new">新着</span>}
                  {c.mine && (
                    <button className="comment-del" onClick={() => remove(c.id)} aria-label="コメントを削除">
                      ×
                    </button>
                  )}
                </div>
                <div className="comment-text">{highlight(c.text, people)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {candidates.length > 0 && (
        <div className="mention-list" data-testid="mention-list">
          {candidates.map((p) => (
            <button key={p.id} type="button" className="who" onClick={() => pick(p)} data-testid="mention-pick">
              @{p.name}
            </button>
          ))}
        </div>
      )}
      <form
        className="comment-form"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <input
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          placeholder="ひとこと書く（@名前 でその人に知らせる）"
          aria-label="コメント"
          data-testid="comment-input"
        />
        <button type="submit" className="pill-btn primary small" disabled={sending || !text.trim()} data-testid="comment-send">
          送信
        </button>
      </form>
    </div>
  )
}

/** コメントの中の「@名前」だけ色を付ける */
function highlight(text: string, people: Person[]): ReactNode {
  const names = people.map((p) => p.name).filter(Boolean).sort((a, b) => b.length - a.length)
  if (!names.length) return text
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`([@＠](?:${names.map(esc).join('|')}))`, 'g')
  return text.split(re).map((part, i) =>
    i % 2 ? (
      <span key={i} className="mention">
        {part}
      </span>
    ) : (
      part
    ),
  )
}
