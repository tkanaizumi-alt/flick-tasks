export type Status = 'todo' | 'doing' | 'done'

export const STATUSES: Status[] = ['todo', 'doing', 'done']

/** 状況フラグ: 確認待ち / 困っている / 遅れそう */
export type Flag = 'wait' | 'help' | 'late'

export const FLAGS: Record<Flag, { label: string; icon: string }> = {
  wait: { label: '確認待ち', icon: '⏳' },
  help: { label: '困っている', icon: '🆘' },
  late: { label: '遅れそう', icon: '⚠️' },
}

/** 重要度 (null は普通) */
export type Priority = 'high' | 'low'

export const PRIORITIES: { key: Priority | null; label: string }[] = [
  { key: 'high', label: '高' },
  { key: null, label: '中' },
  { key: 'low', label: '低' },
]

export interface Ref {
  id: string
  name: string
}

/** 他の人のタスクへのリアクション */
export type ReactionKind = 'like' | 'party' | 'cheer' | 'thanks' | 'eyes'
export const REACTIONS: { kind: ReactionKind; emoji: string; label: string }[] = [
  { kind: 'like', emoji: '👍', label: 'いいね' },
  { kind: 'party', emoji: '🎉', label: 'おめでとう' },
  { kind: 'cheer', emoji: '💪', label: 'がんばれ' },
  { kind: 'thanks', emoji: '🙏', label: 'ありがとう' },
  { kind: 'eyes', emoji: '👀', label: '見てるよ' },
]
export const REACTION_MAP = Object.fromEntries(REACTIONS.map((r) => [r.kind, r])) as Record<ReactionKind, (typeof REACTIONS)[number]>
export const isReaction = (v: unknown): v is ReactionKind => typeof v === 'string' && v in REACTION_MAP

export interface Task {
  id: string
  title: string
  note: string
  status: Status
  position: number
  createdAt: number
  updatedAt: number
  /** 作業量 (本人が調整していればその値、なければ AI の判定) */
  weight?: 'S' | 'M' | 'L' | 'XL' | null
  /** AI の判定 (本人が調整できる範囲の基準) */
  weightAi?: 'S' | 'M' | 'L' | 'XL' | null
  source?: 'user' | 'ai'
  xpAwarded?: number
  doneAt?: number | null
  /** 期限 (YYYY-MM-DD) */
  due?: string | null
  /** 期限を設定した人 (本人以外のときに表示) */
  dueBy?: Ref | null
  /** 重要度 (null は普通) */
  priority?: Priority | null
  /** 分解元のタスク */
  parent?: { id: string; title: string; weight: 'S' | 'M' | 'L' | 'XL' | null; siblings: number } | null
  /** 分解した子タスクの数 / そのうち完了した数 */
  children?: { total: number; done: number } | null
  /** 状況フラグ (確認待ちなら待っている相手も) */
  flag?: { kind: Flag; note: string; to: Ref | null; at: number } | null
  /** このタスクを依頼した人 */
  requestedBy?: Ref | null
  /** 依頼した人側の後続タスク */
  follow?: { id: string; title: string } | null
  /** 繰り返しから作られたタスク */
  recurring?: { id: string; rule: string } | null
  /** コメントの数 */
  comments?: number
  /** 持ち主がまだ読んでいない、他の人のコメントの数 */
  unreadComments?: number
  /** 他の人からのリアクション (誰が・どれを) */
  reactions?: { kind: ReactionKind; user: Ref }[]
  /** このタスクの前に待っている依頼 (自分が出した依頼) */
  waitingOn?: { id: string; title: string; status: Status; owner: Ref } | null
}

export interface User {
  id: string
  email: string
  name: string
  picture: string
  /** 他の人の名前変更・ログ削除ができる */
  isAdmin?: boolean
}

/** みんなの画面の 1 人分 */
export interface Person {
  id: string
  name: string
  picture: string
  skin?: string | null
  /** 称号 (実績の ID) */
  title?: string | null
  /** 今の連続日数 */
  streak?: number
  xp: number
  stage: number
  jobName: string
  jobIcon: string
  todo: number
  doing: number
  done: number
  today: number
  week: number
  isMe: boolean
}

export type ActivityKind = 'todo' | 'doing' | 'done' | 'flag' | 'request' | 'levelup' | 'boss' | 'item' | 'job' | 'skill'

export interface Activity {
  id: number
  userId: string
  name: string
  picture: string
  skin?: string | null
  kind: ActivityKind
  text: string
  createdAt: number
  /** そのタスク (消したタスクや、タスクでない動きは null) */
  taskId?: string | null
  /** タスクの持ち主 (依頼は依頼された人) */
  taskOwner?: string | null
}

/** 要対応: フラグ付き・期限切れ・依頼中のタスク */
export interface AttentionItem {
  task: Task
  owner: Ref & { picture: string; skin?: string | null }
  reason: 'wait' | 'help' | 'late' | 'over'
  /** 自分宛て (自分の確認待ち / 自分への依頼) */
  mine: boolean
}

export interface Notice {
  id: number
  kind: 'request' | 'request_done' | 'request_deleted' | 'wait' | 'help' | 'moved' | 'comment' | 'due' | 'weekly'
  text: string
  taskId: string | null
  /** タスクの持ち主 (タスクが消えていれば null) */
  taskOwner?: string | null
  actor: Ref & { picture: string; skin?: string | null }
  createdAt: number
  read: boolean
}

export interface Comment {
  id: number
  user: Ref & { picture: string; skin?: string | null }
  text: string
  createdAt: number
  mine: boolean
}

export interface Recurring {
  id: string
  title: string
  rule: string
}

/** 依頼の一覧 (出した / 受けた) */
export interface RequestItem {
  task: Task
  owner: Ref
  requester: Ref
}

/** 「○○さん」(名前がすでに さん・様 などで終わっていれば付けない) */
export const san = (name: string) => (/(さん|様|さま|くん|ちゃん)$/.test(name) ? name : `${name}さん`)

/**
 * コメントの中の「@名前」で呼ばれた人の ID。名前は空白を含むこともあるので、メンバーの名前と前から照らし合わせる (全角の＠も可)
 */
export function mentionsIn(text: string, people: { id: string; name: string }[]) {
  const t = text.replace(/＠/g, '@').toLowerCase()
  return people.filter((p) => p.name && t.includes('@' + p.name.toLowerCase())).map((p) => p.id)
}

/** タイトル・詳細の中の #タグ (例: #A社 #社内)。全角の＃も使える */
export const TAG_RE = /[#＃]([^\s#＃、。,.!?！？「」()（）]+)/g
export const tagsOf = (t: { title: string; note?: string }) => [...new Set([...`${t.title} ${t.note ?? ''}`.matchAll(TAG_RE)].map((m) => m[1]))]

/**
 * しばらく動いていないタスク (見直しの候補): 未完了で、最後に触ってから STALE_DAYS 日以上たったもの。
 * 期限を付けたもの (予定どおり待っている) と繰り返しタスクは外す
 */
export const STALE_DAYS = 10
export const isStale = (t: Pick<Task, 'status' | 'updatedAt' | 'due' | 'recurring'>, now = Date.now()) =>
  t.status !== 'done' && !t.due && !t.recurring && now - t.updatedAt >= STALE_DAYS * 86400000
/** 何日動いていないか */
export const idleDays = (t: Pick<Task, 'updatedAt'>, now = Date.now()) => Math.floor((now - t.updatedAt) / 86400000)

/** 今日の振り返りの 1 件 */
export interface ReviewItem {
  id: string
  title: string
  status: Status
  weight: 'S' | 'M' | 'L' | 'XL' | null
  /** 分解元のタスクの件名 */
  parentTitle: string | null
  /** 依頼した人 */
  requestedBy: string | null
  /** その日の出来事の時刻 (増えた: 追加 / 進んだ: 進行中にした・子タスクが終わった / 終わった: 完了) */
  at: number
  xp: number
  /** 進んだ: その日に終わった子タスクの数 */
  kids?: number
}
/** 今日の振り返り: その日に 増えた / 進んだ / 終わった タスク */
export interface Review {
  date: string
  added: ReviewItem[]
  progressed: ReviewItem[]
  done: ReviewItem[]
}
