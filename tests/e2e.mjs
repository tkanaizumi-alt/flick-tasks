// API の通しテスト。ローカルの開発サーバー (npm run dev、.dev.vars に DEV_LOGIN=1) に対して実行する
//   npm run test:e2e            → http://localhost:5173
//   npm run test:e2e -- <URL>   → 別のローカル URL
// 開発用ログイン (/auth/dev?as=1, 2) の 2 人で操作し、作ったタスクは最後に消す
const base = process.argv[2] ?? 'http://localhost:5173'
const PREFIX = 'E2E-AUTO'

// 本番など開発用ログインが使えない環境では、確認用のセッションを E2E_TOKEN_A / E2E_TOKEN_B で渡す
function client(token) {
  let cookie = token ? `flick_sid=${token}` : ''
  const call = async (path, method = 'GET', body) => {
    for (let i = 0; i < 4; i++) {
      const r = await fetch(base + path, {
        method,
        redirect: 'manual',
        headers: { cookie, 'content-type': 'application/json', origin: base },
        body: body && JSON.stringify(body),
      })
      const set = r.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0]
      // ローカルの開発サーバーはまれに 500 (fetch failed) を返すので少し待って再試行
      if (r.status >= 500 && i < 3) {
        await new Promise((ok) => setTimeout(ok, 500))
        continue
      }
      const text = await r.text()
      try {
        return { status: r.status, ...JSON.parse(text) }
      } catch {
        return { status: r.status }
      }
    }
  }
  return { call, login: (n) => (token ? null : call(`/auth/dev?as=${n}`)) }
}

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `  ${JSON.stringify(detail)?.slice(0, 200)}`}`)
}

const A = client(process.env.E2E_TOKEN_A)
const B = client(process.env.E2E_TOKEN_B)
await A.login(1)
await B.login(2)
const meA = (await A.call('/api/me')).user
const meB = (await B.call('/api/me')).user
check('ログイン (2 人)', meA?.id && meB?.id && meA.id !== meB.id, { meA, meB })

// タスクの追加・重要度・並べ替え
const [t1, t2, t3] = (await A.call('/api/tasks', 'POST', { tasks: [1, 2, 3].map((i) => ({ title: `${PREFIX} ${i} #e2e` })) })).tasks
// 入力欄で期日も一緒に入れて追加
{
  const [d1, d2] = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} 期日つき`, due: '2030-01-15' }, { title: `${PREFIX} 期日おかしい`, due: '2030-13-99' }] })).tasks
  check('追加と同時に期日を入れる', d1?.due === '2030-01-15', d1)
  check('おかしな期日は入れない', !d2?.due, d2)
  await A.call('/api/tasks/bulk', 'POST', { ids: [d1.id, d2.id], delete: true })
}
check('タスクの追加', !!t3, t3)
check('重要度', (await A.call(`/api/tasks/${t1.id}`, 'PATCH', { priority: 'high' })).task?.priority === 'high')
check('ありえない重要度は断る', (await A.call(`/api/tasks/${t1.id}`, 'PATCH', { priority: 'urgent' })).status === 400)
await A.call('/api/tasks/reorder', 'POST', { ids: [t3.id, t1.id, t2.id] })
const order = (await A.call('/api/tasks')).tasks.filter((t) => t.title.startsWith(PREFIX)).sort((a, b) => b.position - a.position).map((t) => t.id)
check('手動の並べ替え', JSON.stringify(order.slice(0, 3)) === JSON.stringify([t3.id, t1.id, t2.id]), order)

// 状況フラグ・依頼・通知
check('確認待ち', (await A.call(`/api/tasks/${t1.id}/flag`, 'PUT', { flag: 'wait', to: meB.id })).task?.flag?.to?.id === meB.id)
const req = await A.call('/api/requests', 'POST', { to: meB.id, title: `${PREFIX} 依頼`, followId: t2.id })
check('依頼', req.status === 201 && req.task.requestedBy?.id === meA.id, req)
const noticesB = await B.call('/api/notifications')
check('依頼の通知', noticesB.notices?.some((n) => n.kind === 'request'), noticesB.notices?.map((n) => n.kind))
await B.call(`/api/tasks/${req.task.id}`, 'PATCH', { status: 'done' })
check('依頼の完了 → 後続タスクに反映', (await A.call('/api/tasks')).tasks.find((t) => t.id === t2.id)?.waitingOn?.status === 'done')

// 他の人のタスクを動かす・手伝い XP (1 回だけ)
const tb = (await B.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} B の仕事` }] })).tasks[0]
// 最近の動きから、そのタスクだけを開ける (タスクの ID と持ち主が付く)
{
  const row = (await A.call('/api/activity?kind=todo')).activity?.find((a) => a.text === tb.title)
  check('最近の動きにタスクの ID が付く', row?.taskId === tb.id && !!row?.taskOwner && row.taskOwner === row.userId, row)
  const rq = (await A.call('/api/activity')).activity?.find((a) => a.kind === 'request' && a.taskId === req.task.id)
  check('依頼の動きは、依頼された人のタスクを開く', !!rq && rq.taskOwner !== rq.userId, rq)
}
const moved = await A.call(`/api/tasks/${tb.id}/move`, 'POST', { status: 'done' })
check('他の人のタスクを完了に', moved.task?.status === 'done' && moved.xp?.amount > 0, moved)
await B.call(`/api/tasks/${tb.id}`, 'PATCH', { status: 'todo' })
check('手伝い XP は 1 回だけ', (await A.call(`/api/tasks/${tb.id}/move`, 'POST', { status: 'done' })).xp === null)
check('自分のタスクは move できない', (await A.call(`/api/tasks/${t3.id}/move`, 'POST', { status: 'done' })).status === 400)

// コメント
await B.call(`/api/tasks/${t1.id}/comments`, 'POST', { text: 'E2E コメント' })
const cm = await A.call(`/api/tasks/${t1.id}/comments`)
check('コメント', cm.comments?.some((c) => c.text === 'E2E コメント' && !c.mine), cm)
check('コメントの通知', (await A.call('/api/notifications')).notices?.some((n) => n.kind === 'comment'))
check('一覧にコメント数', (await A.call('/api/tasks')).tasks.find((t) => t.id === t1.id)?.comments === 1)
check('他の人のコメントは持ち主の一覧で新着になる', (await A.call('/api/tasks')).tasks.find((t) => t.id === t1.id)?.unreadComments === 1)
check('他の人のタスクのコメントは既読にできない', (await B.call(`/api/tasks/${t1.id}/comments/read`, 'POST', {})).status === 404)
await A.call(`/api/tasks/${t1.id}/comments/read`, 'POST', {})
check('開いたら新着が消える', (await A.call('/api/tasks')).tasks.find((t) => t.id === t1.id)?.unreadComments === 0)
await A.call(`/api/tasks/${t1.id}/comments`, 'POST', { text: 'E2E 自分の返事' })
check('自分のコメントは新着にならない', (await A.call('/api/tasks')).tasks.find((t) => t.id === t1.id)?.unreadComments === 0)

// 繰り返し
const rec = await A.call(`/api/tasks/${t3.id}/recurring`, 'POST', { rule: 'daily' })
check('繰り返しにする', rec.task?.recurring?.rule === 'daily', rec)
check('今日の分は二重に作らない', (await A.call('/api/tasks')).tasks.filter((t) => t.title === t3.title).length === 1)
check('ありえないルールは断る', (await A.call(`/api/tasks/${t3.id}/recurring`, 'POST', { rule: 'weekly:9' })).status === 400)
await A.call(`/api/recurring/${rec.task.recurring.id}`, 'DELETE')

// 履歴・実績
await A.call(`/api/tasks/${t1.id}`, 'PATCH', { status: 'done' })
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
check('履歴', (await A.call(`/api/history?from=${today}&to=${today}`)).tasks?.some((t) => t.id === t1.id))
// 今日の振り返り: 増えた / 進んだ (進行中にした) / 終わった
{
  const [rv1, rv2] = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} 振り返り1` }, { title: `${PREFIX} 振り返り2` }] })).tasks
  await A.call(`/api/tasks/${rv1.id}`, 'PATCH', { status: 'doing' })
  await A.call(`/api/tasks/${rv2.id}`, 'PATCH', { status: 'doing' })
  await A.call(`/api/tasks/${rv2.id}`, 'PATCH', { status: 'done' })
  const rv = await A.call(`/api/review?date=${today}`)
  check('今日の振り返り: 増えたタスク', [rv1.id, rv2.id].every((id) => rv.added?.some((i) => i.id === id)), rv)
  check('今日の振り返り: 進行中にしたものは「進んだ」に (今日終わったものは出さない)', rv.progressed?.some((i) => i.id === rv1.id) && !rv.progressed.some((i) => i.id === rv2.id), rv.progressed)
  check('今日の振り返り: 終わったタスク', rv.done?.some((i) => i.id === rv2.id) && rv.done.some((i) => i.id === t1.id), rv.done)
  check('未来の日の振り返りは断る', (await A.call('/api/review?date=2999-01-01')).status === 400)
  await A.call(`/api/tasks/${rv2.id}`, 'PATCH', { status: 'todo' })
  await A.call('/api/tasks/bulk', 'POST', { ids: [rv1.id, rv2.id], delete: true })
}
const pl = await A.call('/api/player')
check('実績の集計', typeof pl.stats?.done === 'number' && Array.isArray(pl.player?.achievements), pl.stats)
const first = pl.player.achievements.find((a) => a.id === 'first')
check('称号の設定', !first || (await A.call('/api/player/title', 'POST', { title: 'first' })).player?.title === 'first')
check('取っていない称号は断る', (await A.call('/api/player/title', 'POST', { title: 'stage30' })).status === 400)
await A.call('/api/player/title', 'POST', { title: null })

// ゲームの追加要素: レイド・MVP・イベント・ペット・ショップ・強化
const raid = await A.call('/api/raid')
check('レイド', raid.boss?.hp > 0 && raid.ranking?.some((p) => p.id === meA.id) && raid.mine > 0, raid)
const mvp = await A.call('/api/mvp')
check('先週の MVP', mvp.status === 200 && typeof mvp.week === 'string', mvp)
check('季節イベント', (await A.call('/api/event')).status === 200)
// bird (ルーシー) は実績 16 個で仲間になる。まだ仲間でないときだけ確かめる
if ((await A.call('/api/player')).player.achievements.length < 16) {
  check('仲間になっていないペットは断る', (await A.call('/api/player/pet', 'POST', { pet: 'bird' })).status === 400)
  check('仲間になっていないペットの名前は変えられない', (await A.call('/api/pets/bird/name', 'POST', { name: 'E2E' })).status === 400)
}
{
  const pa0 = (await A.call('/api/player')).player
  if (pa0.achievements.length >= 1) {
    const r = await A.call('/api/pets/chick/name', 'POST', { name: '  E2Eぴよ吉ちゃんですよー  ' })
    check('ペットの名前を変えられる (前後の空白を除いて10文字まで)', r.player?.petNames?.chick === 'E2Eぴよ吉ちゃんで', r.player?.petNames)
    const back = await A.call('/api/pets/chick/name', 'POST', { name: '' })
    check('空にするともとの名前に戻る', !back.player?.petNames?.chick, back.player?.petNames)
  }
}
const before = (await A.call('/api/player')).player
if (before.gold >= 200) {
  const b = await A.call('/api/shop/boost', 'POST', {})
  check('XP2倍チケット', b.player?.boostLeft === (before.boostLeft ?? 0) + 3 && b.player.gold === before.gold - 200, b.player)
  const tx = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} 2倍` }] })).tasks[0]
  const d = await A.call(`/api/tasks/${tx.id}`, 'PATCH', { status: 'done' })
  check('XP2倍が効く', d.xp?.bonuses?.includes('🎫XP2倍'), d.xp)
} else {
  check('お金が足りないと買えない', (await A.call('/api/shop/boost', 'POST', {})).status === 400)
}
const sameKind = Object.values(
  before.items.reduce((m, i) => ((m[`${i.slot}/${i.rarity}`] ??= []).push(i), m), {}),
).find((list) => list.length >= 2)
if (sameKind) {
  const target = sameKind.find((i) => (i.plus ?? 0) < 10)
  const material = target && sameKind.find((i) => i.id !== target.id && !Object.values(before.equipped).includes(i.id))
  if (target && material) {
    // 同じレア度の素材は強化段階を引き継ぐ (1 + 素材の段階、上限 +10)
    const e = await A.call(`/api/items/${target.id}/enhance`, 'POST', { by: 'item', material: material.id })
    const want = Math.min(10, (target.plus ?? 0) + 1 + (material.plus ?? 0))
    check('装備の強化 (素材の段階を引き継ぐ)', e.player?.items.find((i) => i.id === target.id)?.plus === want && !e.player.items.some((i) => i.id === material.id), e)
  }
}

// まとめて装備 (おまかせ装備)
{
  const pe = (await A.call('/api/player')).player
  const it = pe.items[0]
  if (it) {
    const other = ['head', 'body', 'feet', 'weapon'].find((x) => x !== it.slot)
    check('違う部位にはつけられない', (await A.call('/api/equip-set', 'POST', { equipped: { [other]: it.id } })).status === 400)
    const on = await A.call('/api/equip-set', 'POST', { equipped: { [it.slot]: it.id } })
    const off = await A.call('/api/equip-set', 'POST', { equipped: { [it.slot]: null } })
    check('まとめて装備・外す', on.player?.equipped?.[it.slot] === it.id && !off.player?.equipped?.[it.slot], { on: on.player?.equipped, off: off.player?.equipped })
    await A.call('/api/equip-set', 'POST', { equipped: pe.equipped })
  }
  check('他の人の装備はつけられない', (await B.call('/api/equip-set', 'POST', { equipped: { head: it?.id ?? 'nope-0000' } })).status === 400)
}

// ゴールドの使い道: 持ち物の枠・スキン・ゴールドで強化・差し入れ (お金が足りないときは断られることを確かめる)
const now = async () => (await A.call('/api/player')).player
check('買っていないスキンは着られない', (await A.call('/api/player/skin', 'POST', { skin: 'crown' })).status === 400)
check('売っていないスキンは買えない', (await A.call('/api/shop/skin/rabbit', 'POST', {})).status === 400)
let g = await now()
const bagCost = 300 * (Math.floor((g.invExtra ?? 0) / 10) + 1)
if ((g.invExtra ?? 0) >= 30) check('持ち物の枠は +30 まで', (await A.call('/api/shop/bag', 'POST', {})).status === 400)
else if (g.gold >= bagCost) {
  const r = await A.call('/api/shop/bag', 'POST', {})
  check('持ち物の枠 +10', r.player?.invExtra === (g.invExtra ?? 0) + 10 && r.player.gold === g.gold - bagCost, r.player)
} else check('お金が足りないと枠を買えない', (await A.call('/api/shop/bag', 'POST', {})).status === 400)
g = await now()
if (g.ownedSkins?.includes('ghost')) check('買ったスキンは二度買えない', (await A.call('/api/shop/skin/ghost', 'POST', {})).status === 400)
else if (g.gold >= 300) {
  const r = await A.call('/api/shop/skin/ghost', 'POST', {})
  check('スキンを買う', r.player?.ownedSkins?.includes('ghost') && r.player.skin === 'ghost' && r.player.gold === g.gold - 300, r.player)
  check('買ったスキンは二度買えない', (await A.call('/api/shop/skin/ghost', 'POST', {})).status === 400)
} else check('お金が足りないとスキンを買えない', (await A.call('/api/shop/skin/ghost', 'POST', {})).status === 400)
g = await now()
const cheap = g.items.find((i) => (i.plus ?? 0) < 10)
if (cheap) {
  const cost = { N: 30, R: 60, SR: 120, SSR: 250, UR: 500 }[cheap.rarity] * ((cheap.plus ?? 0) + 1)
  const r = await A.call(`/api/items/${cheap.id}/enhance`, 'POST', { by: 'gold' })
  if (g.gold >= cost) check('ゴールドで強化', r.player?.items.find((i) => i.id === cheap.id)?.plus === (cheap.plus ?? 0) + 1 && r.player.gold === g.gold - cost, r)
  else check('お金が足りないとゴールドで強化できない', r.status === 400, r)
}
// 差し入れは本当のメンバーにもゴールドが配られるので、ローカルだけで試す
if (!process.env.E2E_TOKEN_A) {
  g = await now()
  const b0 = (await B.call('/api/player')).player
  if (g.treated) check('差し入れは1日1回', (await A.call('/api/shop/treat', 'POST', {})).status === 400)
  else if (g.gold >= 300) {
    const r = await A.call('/api/shop/treat', 'POST', {})
    const b1 = (await B.call('/api/player')).player
    const note = (await B.call('/api/notifications')).notices?.find((n) => n.kind === 'treat')
    check('みんなに差し入れ', r.player?.treated && r.player.gold === g.gold - 300 && b1.gold === b0.gold + 30 && !!note, { r: r.player?.gold, b0: b0.gold, b1: b1.gold, note })
    check('差し入れは1日1回', (await A.call('/api/shop/treat', 'POST', {})).status === 400)
  }
}

// @名前 のコメント・お知らせのさかのぼり・エラーの報告・管理者の集計
await A.call(`/api/tasks/${t2.id}/comments`, 'POST', { text: `@${meB.name} 確認お願いします` })
const mentionB = (await B.call('/api/notifications')).notices?.find((n) => n.kind === 'comment' && n.text.includes('あなた宛て'))
check('@名前 で相手に通知', !!mentionB && mentionB.taskOwner === meA.id, mentionB)
const page1 = await B.call('/api/notifications')
check('お知らせのさかのぼり', typeof page1.more === 'boolean' && (await B.call(`/api/notifications?before=${page1.notices.at(-1)?.createdAt ?? Date.now()}`)).status === 200)
check('画面のエラーの報告', (await A.call('/api/log', 'POST', { message: `${PREFIX} テスト用のエラー`, path: '/e2e' })).ok === true)
const stats = await A.call('/api/admin/stats')
check('集計は管理者だけ', meA.isAdmin ? stats.people?.length > 0 : stats.status === 403, stats.status)

// テンプレート・カレンダー配信・完了タスクの検索・利用の記録・バックアップ
const tpl = await A.call('/api/templates', 'POST', { name: `${PREFIX} 月末`, items: ['請求書を発行する', ' ', '経費精算を締める'] })
check('テンプレートを作る', tpl.template?.items?.length === 2, tpl)
check('テンプレートの一覧', (await A.call('/api/templates')).templates?.some((t) => t.id === tpl.template?.id))
check('名前のないテンプレートは断る', (await A.call('/api/templates', 'POST', { name: ' ', items: ['a'] })).status === 400)
check('他の人のテンプレートは見えない', !(await B.call('/api/templates')).templates?.some((t) => t.id === tpl.template?.id))
await A.call(`/api/templates/${tpl.template?.id}`, 'DELETE')
check('テンプレートを消す', !(await A.call('/api/templates')).templates?.some((t) => t.id === tpl.template?.id))

// ログインなしで読む URL (開発サーバーはまれに 500 を返すので再試行)
const raw = async (url) => {
  for (let i = 0; ; i++) {
    const r = await fetch(url)
    if (r.status < 500 || i >= 3) return r
    await new Promise((ok) => setTimeout(ok, 500))
  }
}
const due = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} 期限つき, カレンダー; 確認` }] })).tasks[0]
await A.call(`/api/tasks/${due.id}/due`, 'PUT', { due: '2030-01-15' })
const cal = await A.call('/api/calendar', 'POST', {})
const ics = await raw(cal.url).then(async (r) => ({ status: r.status, type: r.headers.get('content-type'), text: await r.text() }))
check(
  'カレンダー配信',
  ics.status === 200 && ics.type?.startsWith('text/calendar') && ics.text.includes('BEGIN:VCALENDAR') && ics.text.includes('DTSTART;VALUE=DATE:20300115') && ics.text.includes('期限つき\\, カレンダー\\; 確認'),
  { status: ics.status, text: ics.text.slice(0, 300) },
)
const cal2 = await A.call('/api/calendar', 'POST', {})
check('作り直すと前の URL は使えない', cal2.url !== cal.url && (await raw(cal.url)).status === 404)
await A.call('/api/calendar', 'DELETE')
check('表示を止める', (await raw(cal2.url)).status === 404 && (await A.call('/api/calendar')).url === null)

const word = `検索${Date.now().toString(36)}`
const found = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} ${word} 100%` }] })).tasks[0]
await A.call(`/api/tasks/${found.id}`, 'PATCH', { status: 'done' })
const hit = await A.call(`/api/history/search?q=${encodeURIComponent(word)}`)
check('完了タスクの検索', hit.tasks?.length === 1 && hit.tasks[0].id === found.id, hit)
const pct = await A.call(`/api/history/search?q=${encodeURIComponent('%')}`)
check('検索の % はそのままの文字として扱う', pct.tasks?.every((t) => t.title.includes('%') || t.note.includes('%')), pct.tasks?.length)
check('他の人の完了タスクは出ない', (await B.call(`/api/history/search?q=${encodeURIComponent(word)}`)).tasks?.length === 0)

check('画面からの利用の記録', (await A.call('/api/usage', 'POST', { feature: 'csv' })).ok === true)
check('知らない機能名は断る', (await A.call('/api/usage', 'POST', { feature: 'hack' })).status === 400)
if (meA.isAdmin) {
  const st = await A.call('/api/admin/stats')
  check('集計: 機能の使われ方', st.features?.find((f) => f.id === 'search')?.n > 0 && st.features.some((f) => f.n === 0), st.features?.slice(0, 3))
  check('集計: ゴールドの流れ', Array.isArray(st.goldFlow) && typeof st.people[0]?.goldIn7 === 'number')
  const bk = await A.call('/api/admin/backups', 'POST', {})
  const list = await A.call('/api/admin/backups')
  check('バックアップ', bk.ok && list.backups?.length > 0, { bk, list })
  const one = await A.call(`/api/admin/backups/${list.backups?.[0]?.day}`)
  check('バックアップの中身', one.app === 'flick' && Array.isArray(one.tables?.tasks) && !('sessions' in one.tables), Object.keys(one.tables ?? {}))
} else {
  check('バックアップは管理者だけ', (await A.call('/api/admin/backups')).status === 403)
}

// メンバーと腕試し・季節イベントの限定ボス
const sp0 = await A.call('/api/spar')
check('腕試しの相手一覧', Array.isArray(sp0.people) && sp0.people.some((p) => p.id === meB.id) && !sp0.people.some((p) => p.id === meA.id), sp0)
const goldBefore = (await A.call('/api/player')).player.gold
const sp = await A.call(`/api/spar/${meB.id}`, 'POST', {})
const sp1 = (await A.call('/api/spar')).people.find((p) => p.id === meB.id)
const before1 = sp0.people.find((p) => p.id === meB.id)
check(
  '腕試し (何も増減しない)',
  typeof sp.result?.win === 'boolean' && sp1.wins + sp1.losses === before1.wins + before1.losses + 1 && (await A.call('/api/player')).player.gold === goldBefore,
  { sp: sp.result?.win, sp1, goldBefore },
)
check('自分とは腕試しできない', (await A.call(`/api/spar/${meA.id}`, 'POST', {})).status === 400)
const eb = await A.call('/api/event/boss')
if (eb.event && eb.left === 0) {
  // 同じ日にもう挑戦し終えている (ローカルで何度もテストしたとき)
  check('限定ボスは1日3回まで (今日はもう挑めない)', (await A.call('/api/event/boss', 'POST', {})).status === 400)
} else if (eb.event) {
  let tries = 0
  let won = null
  for (let i = 0; i < 4; i++) {
    const r = await A.call('/api/event/boss', 'POST', {})
    if (r.status === 400) break
    tries++
    if (r.result?.win) {
      won = r
      break
    }
  }
  const after = await A.call('/api/event/boss')
  check('限定ボスは1日3回まで (勝ったらその日は終わり)', tries >= 1 && tries <= 3 && after.left === 0 && (await A.call('/api/event/boss', 'POST', {})).status === 400, { tries, after })
  if (won?.reward?.item) check('限定装備 (SR以上)', eb.gear.some((g) => g.name === won.reward.item.name) && ['SR', 'SSR', 'UR'].includes(won.reward.item.rarity), won.reward)
} else {
  check('開催していないときは限定ボスに挑めない', (await A.call('/api/event/boss', 'POST', {})).status === 400)
}

// 過去のボスと再戦 (倒したステージだけ。1 日 5 回まで、勝つと少しゴールド)
let pa = (await A.call('/api/player')).player
check('倒していないボスとは再戦できない', (await A.call(`/api/rematch/${pa.stage}`, 'POST', {})).status === 400)
// ステージ 1 をまだ倒していなければ倒しておく (スライムはほぼ勝てる)
for (let i = 0; i < 5 && pa.stage < 2; i++) pa = (await A.call('/api/battle', 'POST', {})).player ?? pa
if (pa.stage >= 2) {
  const st = await A.call('/api/rematch')
  let fights = 0
  let goldOk = true
  for (let i = 0; i < 7; i++) {
    const g0 = (await A.call('/api/player')).player.gold
    const r = await A.call('/api/rematch/1', 'POST', {})
    if (r.status === 400) break
    fights++
    // 勝てば 💰 (初回の 3 割)、負ければ何も変わらない。ステージは進まない
    goldOk &&= r.player.gold === g0 + (r.result.win ? Math.round((40 + 20) * 0.3) : 0) && r.player.stage === pa.stage && !r.reward?.item
  }
  check('再戦は1日5回まで', fights === st.left && (await A.call('/api/rematch')).left === 0, { fights, st })
  check('再戦で勝つと少しゴールド (ステージは進まない)', goldOk || fights === 0)
}

// 他の人のタスクへのリアクション (5 種類。もう一度で取り消し、付けたら持ち主に通知)
const rt = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} リアクション` }] })).tasks[0]
const r1 = await B.call(`/api/tasks/${rt.id}/reactions`, 'POST', { kind: 'party' })
await B.call(`/api/tasks/${rt.id}/reactions`, 'POST', { kind: 'like' })
check('リアクションを付ける', r1.on === true && r1.task.reactions.some((r) => r.kind === 'party' && r.user.id === meB.id), r1)
const mineList = (await A.call('/api/tasks')).tasks.find((t) => t.id === rt.id)
check('自分のタスクに付いたリアクションが見える', mineList?.reactions?.filter((r) => r.user.id === meB.id).length === 2 && mineList.reactions.every((r) => r.user.name), mineList?.reactions)
const rn = (await A.call('/api/notifications')).notices?.find((n) => n.kind === 'reaction' && n.taskId === rt.id && n.text.includes('🎉'))
check('リアクションで持ち主に通知', !!rn && rn.text.includes('🎉'), rn)
const r2 = await B.call(`/api/tasks/${rt.id}/reactions`, 'POST', { kind: 'party' })
check('もう一度押すと取り消し', r2.on === false && !r2.task.reactions.some((r) => r.kind === 'party'), r2)
check('自分のタスクにはリアクションできない', (await A.call(`/api/tasks/${rt.id}/reactions`, 'POST', { kind: 'like' })).status === 400)
check('知らない種類は断る', (await B.call(`/api/tasks/${rt.id}/reactions`, 'POST', { kind: 'angry' })).status === 400)

// 動いていないタスクの見直し: 「まだやる」で最後に触った日が今になる (自分のタスクだけ)
{
  const kt = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} 見直し` }] })).tasks[0]
  await new Promise((ok) => setTimeout(ok, 30))
  const kept = await A.call(`/api/tasks/${kt.id}/keep`, 'POST', {})
  check('見直し: まだやる', kept.task?.updatedAt > kt.updatedAt, kept)
  check('他の人のタスクは「まだやる」にできない', (await B.call(`/api/tasks/${kt.id}/keep`, 'POST', {})).status === 404)
}

// SP のタネ (ショップは 1 週間に 1 個) と、有料スキンの実績
{
  const p0 = (await A.call('/api/player')).player
  const r = await A.call('/api/shop/seed', 'POST', {})
  // 今週まだ買っていなくてお金があれば買える (週が変わると買い直せる)
  if (r.status === 200) {
    check('SPのタネを買う (SP+1)', r.player?.bonusSp === (p0.bonusSp ?? 0) + 1 && r.player.gold === p0.gold - 800, r.player)
    check('SPのタネは1週間に1個まで', (await A.call('/api/shop/seed', 'POST', {})).status === 400)
  } else {
    check('SPのタネが買えないときは断る', r.status === 400 && (p0.gold < 800 || p0.seedWeek != null), { status: r.status, gold: p0.gold, seedWeek: p0.seedWeek })
  }
  const p1 = (await A.call('/api/player')).player
  if (p1.ownedSkins?.length) check('有料スキンを買うと実績「おしゃれさん」', p1.achievements.some((a) => a.id === 'skin1'), p1.achievements)
}

// XP 2 倍チケット: 完了で 1 回分使い、完了を戻すと返ってくる
{
  const p0 = (await A.call('/api/player')).player
  if (p0.boostLeft > 0 || p0.gold >= 200) {
    if (!p0.boostLeft) await A.call('/api/shop/boost', 'POST', {})
    const left = (await A.call('/api/player')).player.boostLeft
    const [t] = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} チケット` }] })).tasks
    const done = await A.call(`/api/tasks/${t.id}`, 'PATCH', { status: 'done' })
    const afterDone = (await A.call('/api/player')).player.boostLeft
    await A.call(`/api/tasks/${t.id}`, 'PATCH', { status: 'todo' })
    const afterUndo = (await A.call('/api/player')).player.boostLeft
    check('XP2倍チケットは完了で1回分使う', done.xp?.bonuses?.includes('🎫XP2倍') && afterDone === left - 1, { left, afterDone })
    check('完了を戻すとXP2倍チケットが返る', afterUndo === left, { left, afterUndo })
  }
}

// 宝箱の 10 連ガチャ (SR 以上 1 個確定)
{
  check('宝箱は1回・10連・100連だけ', (await A.call('/api/chest', 'POST', { count: 5 })).status === 400)
  const p0 = (await A.call('/api/player')).player
  const room = 40 + (p0.invExtra ?? 0) - p0.items.length
  const r = await A.call('/api/chest', 'POST', { count: 10 })
  if (p0.gold >= 1000 && room >= 10) {
    check('10連で10個', r.items?.length === 10 && r.player.gold === p0.gold - 1000, { n: r.items?.length })
    check('10連はSR以上が1個確定', r.items.some((i) => ['SR', 'SSR', 'UR'].includes(i.rarity)), r.items.map((i) => i.rarity))
    const ur = r.items.some((i) => i.rarity === 'UR')
    check('宝箱を開けると天井の数が進む (URが出たら数え直し)', ur ? r.player.urPity < 10 : r.player.urPity === (p0.urPity ?? 0) + 10, { before: p0.urPity, after: r.player.urPity })
    const me = await A.call('/api/player')
    check('10連を回すと実績「一攫千金」', me.player.achievements.some((a) => a.id === 'ten1') && me.stats.tenPulls >= 1, me.stats)
    check('宝箱を開けた回数は10連を10回と数える', me.stats.chests >= 10, me.stats.chests)
  } else {
    check('10連が買えないときは断る', r.status === 400, r)
  }
}

// 宝箱の 100 連 (SSR 以上確定・N と R は自動で売る)
{
  const p0 = (await A.call('/api/player')).player
  const room = 40 + (p0.invExtra ?? 0) - p0.items.length
  const r = await A.call('/api/chest', 'POST', { count: 100 })
  if (p0.gold >= 10000 && room >= 10) {
    const sold = Object.values(r.sold?.counts ?? {}).reduce((a, n) => a + n, 0)
    check('100連で100個 (持ち物に入る分と売った分)', r.items.length + sold === 100 && r.items.length <= room, { items: r.items.length, sold })
    check('100連はSSR以上が確定で、持ち物に入るのはSR以上', r.items.some((i) => ['SSR', 'UR'].includes(i.rarity)) && r.items.every((i) => ['SR', 'SSR', 'UR'].includes(i.rarity)), r.items.map((i) => i.rarity))
    check('100連で売った分のゴールドが返る', r.player.gold === p0.gold - 10000 + (r.sold?.gold ?? 0), { before: p0.gold, after: r.player.gold, sold: r.sold })
    const me = await A.call('/api/player')
    check('100連を回すと実績「豪運の百連」', me.player.achievements.some((a) => a.id === 'hundred1') && me.stats.hundredPulls >= 1, me.stats.hundredPulls)
  } else {
    check('100連が買えないときは断る', r.status === 400, r)
  }
}

// 装備のお気に入り (合成の素材にしない・売れない)
let favId = null
{
  const p = (await A.call('/api/player')).player
  const eq = Object.values(p.equipped)
  // 素材になりそうなもの (同じ部位・同じレア度がほかにもある、装備していない、✦ なし)
  const cand = p.items.find((i) => !eq.includes(i.id) && !i.effect && p.items.some((x) => x.id !== i.id && x.slot === i.slot && x.rarity === i.rarity))
  if (cand) {
    const r = await A.call(`/api/items/${cand.id}/favorite`, 'POST', { on: true })
    check('装備をお気に入りにできる', r.player?.items.find((i) => i.id === cand.id)?.favorite === true, r)
    check('お気に入りは売れない', (await A.call(`/api/items/${cand.id}/sell`, 'POST', {})).status === 400)
    favId = cand.id
  }
  check('ほかの人の装備はお気に入りにできない', (await B.call(`/api/items/${p.items[0]?.id}/favorite`, 'POST', { on: true })).status === 400)
}

// 装備の一括合成 (同じ部位・同じレア度どうし。装備中と ✦ 付きとお気に入りは素材にしない)
{
  const p0 = (await A.call('/api/player')).player
  const r = await A.call('/api/items/merge-all', 'POST', {})
  if (r.status === 200) {
    const eq = Object.values(p0.equipped)
    const gone = p0.items.filter((i) => !r.player.items.some((x) => x.id === i.id))
    check('一括合成で素材の数だけ持ち物が減る', gone.length === r.used && r.merged > 0, { used: r.used, gone: gone.length })
    check('装備中と ✦ 付きは素材にしない', !gone.some((i) => eq.includes(i.id) || i.effect), gone)
    check('一括合成で強化される', r.player.items.some((x) => (x.plus ?? 0) > (p0.items.find((i) => i.id === x.id)?.plus ?? 0)))
  }
  // お気に入りを外す前に確かめる (外すとその装備が素材に使えるようになるので)
  const again = await A.call('/api/items/merge-all', 'POST', {})
  check('合成するものがないときは断る', again.status === 400, { first: { status: r.status, merged: r.merged, used: r.used, error: r.error }, again: { status: again.status, merged: again.merged, used: again.used, error: again.error } })
  if (favId) {
    const after = (await A.call('/api/player')).player
    check('お気に入りは一括合成で消えない', after.items.some((i) => i.id === favId && i.favorite), favId)
    const off = await A.call(`/api/items/${favId}/favorite`, 'POST', { on: false })
    check('お気に入りを外せる', off.player?.items.find((i) => i.id === favId)?.favorite === false)
  }
}

// 仕事ぶりのボーナス: 依頼 +10%・完了する日に付けた期限は期限内ボーナスなし
{
  const rq = await A.call('/api/requests', 'POST', { to: meB.id, title: `${PREFIX} 依頼ボーナス` })
  const d = await B.call(`/api/tasks/${rq.task.id}`, 'PATCH', { status: 'done' })
  check('依頼されたタスクの完了は XP+10%', d.xp?.bonuses?.includes('依頼 +10%'), d.xp)
  const [own] = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} 期限 今日` }] })).tasks
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
  await A.call(`/api/tasks/${own.id}/due`, 'PUT', { due: today })
  const od = await A.call(`/api/tasks/${own.id}`, 'PATCH', { status: 'done' })
  check('完了する日に付けた期限は期限内ボーナスなし', od.xp && !od.xp.bonuses.some((b) => b.startsWith('期限内')), od.xp)
  check('自分のタスクには依頼ボーナスなし', od.xp && !od.xp.bonuses.some((b) => b.startsWith('依頼')), od.xp)
}

// 助け合いボーナス: 「困っている」タスクにコメント (タスクごとに 1 回)。
// 困っているにすると全員に通知が行くので、本番 (E2E_HELP_TASK で用意したタスク) 以外では API で付ける
{
  let helpTask = process.env.E2E_HELP_TASK
  if (!helpTask) {
    helpTask = (await A.call('/api/tasks', 'POST', { tasks: [{ title: `${PREFIX} 困っている` }] })).tasks[0].id
    await A.call(`/api/tasks/${helpTask}/flag`, 'PUT', { flag: 'help', note: 'E2E' })
  }
  const c1 = await B.call(`/api/tasks/${helpTask}/comments`, 'POST', { text: 'E2E 手伝います' })
  check('困っているタスクにコメントで助け合いボーナス', c1.xp?.amount === 5 && c1.xp.bonuses.includes('助け合いボーナス'), c1)
  const c2 = await B.call(`/api/tasks/${helpTask}/comments`, 'POST', { text: 'E2E もう一度' })
  check('助け合いボーナスはタスクごとに1回', c2.status === 201 && !c2.xp, c2)
  const c3 = await A.call(`/api/tasks/${helpTask}/comments`, 'POST', { text: 'E2E 自分' })
  check('自分のタスクへのコメントはボーナスなし', c3.status === 201 && !c3.xp, c3)
  const st = (await B.call('/api/player')).stats
  check('助けた回数は実績の集計に入る (手伝いとは別)', st.rescues >= 1, { rescues: st.rescues, helps: st.helps })
}

// 装備の打ち直し (今のステージの強さに上げ直す。強くなるときだけ)
{
  const p0 = (await A.call('/api/player')).player
  check('ない装備は打ち直せない', (await A.call('/api/items/nope/reforge', 'POST', {})).status === 400)
  const price = { N: 50, R: 100, SR: 250, SSR: 600, UR: 1200 }
  let done = null
  for (const it of p0.items) {
    if (p0.gold < price[it.rarity]) continue
    const r = await A.call(`/api/items/${it.id}/reforge`, 'POST', {})
    if (r.status === 200) {
      done = { it, r }
      break
    }
  }
  if (done) {
    const after = done.r.player.items.find((i) => i.id === done.it.id)
    const ks = ['atk', 'hp', 'crit', 'heal']
    check(
      '打ち直すとステータスが上がり (下がらない)、レア度・強化・効果はそのまま',
      ks.every((k) => after[k] >= done.it[k]) && ks.some((k) => after[k] > done.it[k]) && after.rarity === done.it.rarity && (after.plus ?? 0) === (done.it.plus ?? 0) && after.effect === done.it.effect,
      { before: done.it, after },
    )
    check('打ち直しの💰が減る', done.r.player.gold === p0.gold - price[done.it.rarity], [p0.gold, done.r.player.gold])
    check('もう今の強さの装備は打ち直せない', (await A.call(`/api/items/${done.it.id}/reforge`, 'POST', {})).status === 400)
  }
}

// ✦ 効果の付け直し・ペットの進化
{
  const p0 = (await A.call('/api/player')).player
  const fx = p0.items.find((i) => i.effect)
  const plain = p0.items.find((i) => !i.effect)
  if (plain) check('✦ のない装備は付け直せない', (await A.call(`/api/items/${plain.id}/reroll`, 'POST', {})).status === 400)
  if (fx) {
    const price = { N: 100, R: 100, SR: 150, SSR: 300, UR: 600 }[fx.rarity]
    const r = await A.call(`/api/items/${fx.id}/reroll`, 'POST', {})
    if (p0.gold >= price) {
      const after = r.player?.items.find((i) => i.id === fx.id)
      check('✦ 効果を付け直すと別の効果になる', r.status === 200 && after?.effect && after.effect !== fx.effect && r.player.gold === p0.gold - price, { before: fx.effect, after: after?.effect })
    } else check('ゴールドが足りないと付け直せない', r.status === 400, r)
  }
  const p1 = (await A.call('/api/player')).player
  const lv0 = p1.petLevels?.chick ?? 1
  const cost = { 1: 500, 2: 1500 }[lv0]
  const ev = await A.call('/api/pets/chick/evolve', 'POST', {})
  if (p1.achievements.length >= 1 && cost && p1.gold >= cost) {
    check('ペットを進化させると★が1つ上がる', ev.level === lv0 + 1 && ev.player.petLevels?.chick === lv0 + 1 && ev.player.gold === p1.gold - cost, { lv0, level: ev.level, gold: [p1.gold, ev.player?.gold] })
  } else check('進化できないときは断る', ev.status === 400, ev)
  check('ありえないペットは断る', (await A.call('/api/pets/nope/evolve', 'POST', {})).status === 400)
}

// 図鑑・協力クエスト
{
  const p = (await A.call('/api/player')).player
  const cx = await A.call('/api/codex')
  check('図鑑に持っている装備が載る', p.items.every((i) => cx.names.includes(i.name)) && typeof cx.claimed === 'number', { items: p.items.length, names: cx.names?.length })
  const cc = await A.call('/api/codex/claim', 'POST', {})
  if (cc.status === 200) {
    check('図鑑のご褒美を受け取る', cc.gold > 0 && cc.player.codexClaimed >= cc.count && cc.player.gold >= p.gold + cc.gold - 1, { gold: cc.gold, count: cc.count })
    check('図鑑のご褒美は同じ割合で2回受け取れない', (await A.call('/api/codex/claim', 'POST', {})).status === 400)
  } else check('図鑑の割合が届かないとご褒美は受け取れない', cc.status === 400, cc)
  const co = await A.call('/api/coop')
  check('協力クエスト', co.quest?.goal > 0 && typeof co.value === 'number' && co.ranking?.some((x) => x.id === meA.id), co.quest)
  const cl = await A.call('/api/coop/claim', 'POST', {})
  if (co.done) {
    check('協力クエストの報酬', cl.gold > 0, cl)
    check('協力クエストの報酬は1週1回', (await A.call('/api/coop/claim', 'POST', {})).status === 400)
  } else check('達成前の協力クエストは受け取れない', cl.status === 400, cl)
  const st = (await A.call('/api/player')).stats
  check('新しい集計 (期限内・図鑑・セット・ペット・協力)', ['ontime', 'codex', 'sets', 'petMax', 'coops'].every((k) => typeof st[k] === 'number'), st)
}

// ターン制バトル (毎ターン行動を選ぶ。乱数の種は画面に出さない)
{
  const p0 = (await A.call('/api/player')).player
  const b = await A.call('/api/battle/turn', 'POST', { kind: 'stage' })
  check('ターン制バトルを始める', b.status === 200 && b.state?.turns.length === 0 && b.state.enemy.stage === p0.stage && !('seed' in b), b)
  check('続きのバトルが取れる', (await A.call('/api/battle/turn')).battle?.id === b.id)
  check('ゲージがたまる前の必殺技は断る', (await A.call(`/api/battle/turn/${b.id}`, 'POST', { action: 'skill' })).status === 400)
  check('知らない行動は断る', (await A.call(`/api/battle/turn/${b.id}`, 'POST', { action: 'dance' })).status === 400)
  check('他の人のバトルは動かせない', (await B.call(`/api/battle/turn/${b.id}`, 'POST', { action: 'attack' })).status === 400)
  let r = await A.call(`/api/battle/turn/${b.id}`, 'POST', { action: 'guard' })
  check('1ターン進む', r.state?.turns.length === 1 && r.state.turns[0].action === 'guard', r.state?.turns)
  // 職業のわざ (どの職業にもわざが 1 つ以上ある)
  const tech = r.state?.techs?.[0]
  check('職業のわざと必殺技がある', !!tech && !!r.state.special && r.state.cd && typeof r.state.cd === 'object', { techs: r.state?.techs, special: r.state?.special })
  check('職業にないわざは断る', (await A.call(`/api/battle/turn/${b.id}`, 'POST', { action: r.state?.techs?.includes('ice') ? 'twin' : 'ice' })).status === 400)
  if (tech && !r.state.done) {
    r = await A.call(`/api/battle/turn/${b.id}`, 'POST', { action: tech })
    check('わざを使える', r.state?.turns.at(-1)?.tech === tech, r.state?.turns.at(-1))
    if (!r.state?.done) check('使ったわざはしばらく使えない', (await A.call(`/api/battle/turn/${b.id}`, 'POST', { action: tech })).status === 400 && r.state.cd[tech] > 0, r.state?.cd)
  }
  for (let i = 0; i < 40 && !r.state?.done; i++) {
    const st = r.state
    const a = st.next === 'heavy' ? 'guard' : st.hp < st.maxHp * 0.35 && st.potions > 0 ? 'heal' : st.gauge >= 100 ? 'skill' : 'attack'
    r = await A.call(`/api/battle/turn/${b.id}`, 'POST', { action: a })
  }
  check('最後まで戦うと終わる', r.state?.done === true, r.state && { done: r.state.done, turns: r.state.turns.length })
  if (r.state?.win) check('勝つとオートと同じ報酬（次のステージへ）', r.reward?.gold > 0 && r.player?.stage === p0.stage + 1, { reward: r.reward, stage: r.player?.stage })
  check('終わったバトルは動かせない', (await A.call(`/api/battle/turn/${b.id}`, 'POST', { action: 'attack' })).status === 400)
  check('終わったら続きのバトルはない', (await A.call('/api/battle/turn')).battle === null)
  check('倒していないボスとは再戦できない', (await A.call('/api/battle/turn', 'POST', { kind: 'rematch', stage: 999 })).status === 400)
}

// 時の迷宮 (1 日 1 回。力尽きるまで登る。5 階ごとにボスと宝箱)
{
  const s0 = await A.call('/api/labyrinth')
  check('時の迷宮の入口', typeof s0.tasksToday === 'number' && typeof s0.best === 'number' && Array.isArray(s0.ranking) && Array.isArray(s0.combos) && 'run' in s0, s0)
  let run = s0.run
  if (!run) {
    const r = await A.call('/api/labyrinth/start', 'POST', {})
    run = r.run
    check('時の迷宮に入る (1階・バトルから)', run?.status === 'battle' && run.floor === 1 && run.battle?.turns.length === 0 && run.hp === run.maxHp, r)
  }
  check('1日に2回は入れない', (await A.call('/api/labyrinth/start', 'POST', {})).status === 400)
  if (run?.status === 'battle') check('バトル中は強化カードを選べない', (await A.call('/api/labyrinth/pick', 'POST', { choice: 'might' })).status === 400)
  let checkedPick = false
  // 本番のデータを増やしすぎないよう、12 階で止める
  for (let i = 0; i < 400 && run && run.status !== 'lost' && run.floor <= 12; i++) {
    if (run.status === 'battle') {
      const st = run.battle
      const a = st.next === 'heavy' ? 'guard' : st.hp < st.maxHp * 0.35 && st.potions > 0 ? 'heal' : st.gauge >= 100 ? 'skill' : 'attack'
      const x = await A.call('/api/labyrinth/act', 'POST', { action: a })
      if (!x.run) break
      run = x.run
    } else if (run.status === 'choose') {
      if (!checkedPick) {
        check('出ていない強化カードは選べない', (await A.call('/api/labyrinth/pick', 'POST', { choice: 'nope' })).status === 400)
        checkedPick = true
      }
      const floor = run.floor
      if (checkedPick === 'skip') {
        // 2 回目は取らずに進む (カードは増えず、次の階へ)
        const boons = run.boons
        const x = await A.call('/api/labyrinth/pick', 'POST', { choice: 'skip' })
        check('カードを取らずに次の階へ進める', x.run?.floor === floor + 1 && x.run.boons.length === boons.length && x.run.status === 'battle', x.run && { floor: x.run.floor, boons: x.run.boons })
        checkedPick = 'done'
        run = x.run
        continue
      }
      if (run.boons.length >= 8) {
        // 枠がいっぱい: そのままは取れず、1 枚と入れ替えると取れる
        const full = await A.call('/api/labyrinth/pick', 'POST', { choice: run.offers[0] })
        check('カードが 8 枚あると入れ替えなしでは取れない', full.status === 400, full)
        const x = await A.call('/api/labyrinth/pick', 'POST', { choice: run.offers[0], discard: 0 })
        check('1 枚と入れ替えて取れる', x.run?.floor === floor + 1 && x.run.boons.length === 8 && x.run.boons[7] === run.offers[0] && x.run.status === 'battle', x.run && { floor: x.run.floor, boons: x.run.boons })
        run = x.run
        continue
      }
      const x = await A.call('/api/labyrinth/pick', 'POST', { choice: run.offers[0] })
      check('強化カードを選ぶと次の階へ', x.run?.floor === floor + 1 && x.run.boons.includes(run.offers[0]) && x.run.status === 'battle', x.run && { floor: x.run.floor, boons: x.run.boons })
      if (checkedPick === true) checkedPick = 'skip'
      run = x.run
    } else if (run.status === 'chest') {
      check('ボスの階で宝箱は 3 つ', run.chest.length === 3 && run.floor % 5 === 0, run.chest)
      const floor = run.floor
      const x = await A.call('/api/labyrinth/pick', 'POST', { choice: 'gold' })
      check('宝箱を開けると次の階へ (💰で受け取り)', x.run?.status === 'battle' && x.run.floor === floor + 1 && x.run.reward?.gold > 0, x.run && { floor: x.run.floor, reward: x.run.reward })
      run = x.run
    }
  }
  check('力尽きるまで登れる', run?.status === 'lost' || run?.floor > 12, run && { status: run.status, floor: run.floor })
  if (run?.status === 'lost') {
    check('力尽きたあとは行動できない', (await A.call('/api/labyrinth/act', 'POST', { action: 'attack' })).status === 400)
    const s1 = await A.call('/api/labyrinth')
    const reached = run.floor - 1
    check('自己ベストに突破した階が残る', s1.best >= reached && (reached === 0 || s1.ranking.some((r) => r.me && r.best === s1.best)), { best: s1.best, reached })
    check('プロフィールに迷宮の最高記録', (await A.call('/api/player')).player?.labBest === s1.best)
    check('みんなの今日の結果に出る', s1.today?.some((o) => o.me && o.status === 'lost'), s1.today)
  }
}

// ミッションのまとめて受け取り・隠し要素の「？？？」の数
{
  const ms = (await A.call('/api/missions')).missions
  const ready = ms.filter((m) => m.done && !m.claimed && m.id !== 'all')
  const g0 = (await A.call('/api/player')).player.gold
  const r = await A.call('/api/missions/claim-all', 'POST', {})
  if (ready.length) {
    const sum = ready.reduce((a, m) => a + m.gold, 0)
    check('ミッションをまとめて受け取る', r.count >= ready.length && r.gold === sum && r.player.gold === g0 + sum, { r: { count: r.count, gold: r.gold }, sum })
    check('まとめて受け取ると残りはなくなる', !r.missions.some((m) => m.done && !m.claimed), r.missions)
  }
  check('受け取るものがないときは断る', (await A.call('/api/missions/claim-all', 'POST', {})).status === 400)
  const p = (await A.call('/api/player')).player
  check('見つかっていない職業・隠しスキルは数だけ返す', typeof p.lockedJobs === 'number' && p.lockedJobs > 0 && typeof p.lockedSecrets === 'number', { lockedJobs: p.lockedJobs, lockedSecrets: p.lockedSecrets })
  check('職業ごとに得意武器とマスター報酬が付く', p.jobs.every((j) => j.weapons?.length > 0 && j.master?.text && [0, 1, 2].includes(j.master.stage)), p.jobs.map((j) => [j.id, j.weapons, j.master]))
  check('職業ごとに強さの☆ (1〜5、0.5 刻み) が付く', p.jobs.every((j) => Number.isInteger(j.stars * 2) && j.stars >= 1 && j.stars <= 5), p.jobs.map((j) => [j.id, j.stars]))
  check('新しい基本職 (槍兵・弓使い・吟遊詩人) が選べる', ['lancer', 'archer', 'bard'].every((id) => p.jobs.some((j) => j.id === id)), p.jobs.map((j) => j.id))
  const before = p.job.id
  const rj = await A.call('/api/player/job', 'POST', { job: 'lancer' })
  check('槍兵に変えると、得意武器は槍', rj.player?.job?.id === 'lancer' && rj.player.job.weapons?.includes('spear'), rj.player?.job)
  check('まだ見つけていない上位職には変えられない', (await A.call('/api/player/job', 'POST', { job: 'legend' })).status === 400)
  await A.call('/api/player/job', 'POST', { job: before })
}

// 後片付け
for (const c of [A, B]) {
  const { tasks } = await c.call('/api/tasks')
  for (const t of tasks.filter((t) => t.title.startsWith(PREFIX))) await c.call(`/api/tasks/${t.id}`, 'DELETE')
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 件 合格`)
process.exit(failed.length ? 1 : 0)
