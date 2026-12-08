/**
 * 時の迷宮 (サーバー側)。1 日 1 回の 3 連戦。進み具合は labyrinth_runs の 1 行で持ち、
 * バトルは seed と行動の列から毎回計算し直す (先の乱数を知ってやり直すことはできない)
 */
import type { Env } from './env'
import { displayName, isAllowed } from './env'
import { ensureDaily, getPlayer, insertItemFor, logActivity } from './game'
import { snapshotOf } from './turn'
import { track } from './usage'
import { effectiveStats, invMax, jstDayStart, jstToday, type BattleStats } from '../shared/game'
import { TB_POTIONS, canAct, turnBattle, type TbState, type TurnAction } from '../shared/turn'
import {
  BOON_MAP,
  isBossFloor,
  boonOffers,
  floorSeed,
  labChest,
  labEnemy,
  labFloorGold,
  labFoe,
  labOptions,
  labStats,
  labTaskHp,
  runMods,
  activeCombos,
  boonsAfterPick,
  LAB_SLOTS,
  LAB_SKIP_HEAL,
  type LabInfo,
  type LabRunView,
  type LabStatus,
} from '../shared/labyrinth'

interface Row {
  id: string
  user_id: string
  day: string
  seed: number
  snapshot: string
  stage: number
  tasks: number
  floor: number
  hp: number
  potions: number
  boons: string
  actions: string
  status: LabStatus
  gold: number
  reward: string | null
}

const list = (s: string) => (s ? s.split(',') : [])
const seedOf = () => crypto.getRandomValues(new Uint32Array(1))[0]

/** 今日完了したタスクの数 (XP がついたもの) */
async function tasksToday(db: D1Database, me: string) {
  const r = await db
    .prepare("SELECT COUNT(*) AS n FROM tasks WHERE user_id = ? AND status = 'done' AND xp_awarded > 0 AND done_at >= ?")
    .bind(me, jstDayStart(Date.now()))
    .first<{ n: number }>()
  return r?.n ?? 0
}

/** その階で戦うときの強さ・敵・設定 */
function floorSetup(r: Row) {
  const snap = JSON.parse(r.snapshot) as BattleStats
  const boons = list(r.boons)
  const stats = labStats(snap, boons, r.tasks)
  const enemy = labEnemy(snap, r.seed, r.floor)
  const opts = labOptions(r.seed, r.floor, boons, r.hp, r.potions)
  return { stats, enemy, opts, boons }
}
const battleOf = (r: Row): TbState => {
  const f = floorSetup(r)
  return turnBattle(f.stats, f.enemy, floorSeed(r.seed, r.floor), list(r.actions) as TurnAction[], f.opts)
}

/** 画面に返す迷宮のようす */
function view(r: Row, best = 0): LabRunView {
  const f = floorSetup(r)
  const maxHp = effectiveStats(f.stats).hp
  const foe = labFoe(r.seed, r.floor)
  return {
    id: r.id,
    day: r.day,
    status: r.status,
    floor: r.floor,
    best,
    boons: f.boons,
    tasks: r.tasks,
    hp: r.hp,
    maxHp,
    potions: r.potions,
    gold: r.gold,
    enemy: f.enemy,
    trait: foe.trait,
    battle: r.status === 'battle' ? battleOf(r) : null,
    offers: r.status === 'choose' ? boonOffers(r.seed, r.floor, f.boons) : [],
    chest: r.status === 'chest' ? labChest(r.seed, r.stage, r.floor) : [],
    reward: r.reward ? JSON.parse(r.reward) : null,
  }
}

/** 見つけたコンボ */
const foundOf = async (db: D1Database, me: string) =>
  (await db.prepare('SELECT combo_id FROM lab_combos WHERE user_id = ?').bind(me).all<{ combo_id: string }>()).results.map((r) => r.combo_id)

/** 迷宮の最高記録 (突破した階) */
const bestOf = async (db: D1Database, me: string) => (await db.prepare('SELECT lab_best FROM players WHERE user_id = ?').bind(me).first<{ lab_best: number }>())?.lab_best ?? 0

const todayRow = (db: D1Database, me: string) => db.prepare('SELECT * FROM labyrinth_runs WHERE user_id = ? AND day = ?').bind(me, jstToday()).first<Row>()

/** 迷宮の入口: 今日の挑戦のようす・今日のタスクの体力アップ・みんなの今日の結果 */
export async function labState(env: Env, me: string): Promise<LabInfo> {
  const db = env.DB
  const [row, tasks, others, bests] = await Promise.all([
    todayRow(db, me),
    tasksToday(db, me),
    db
      .prepare('SELECT r.user_id, r.status, r.floor, u.display_name, u.name, u.email FROM labyrinth_runs r JOIN users u ON u.id = r.user_id WHERE r.day = ? ORDER BY r.updated_at')
      .bind(jstToday())
      .all<{ user_id: string; status: LabStatus; floor: number; display_name: string | null; name: string | null; email: string }>(),
    // みんなの最高記録
    db
      .prepare('SELECT p.user_id, p.lab_best, u.display_name, u.name, u.email FROM players p JOIN users u ON u.id = p.user_id WHERE p.lab_best > 0 ORDER BY p.lab_best DESC')
      .all<{ user_id: string; lab_best: number; display_name: string | null; name: string | null; email: string }>(),
  ])
  const best = bests.results.find((b) => b.user_id === me)?.lab_best ?? 0
  return {
    combos: await foundOf(db, me),
    run: row ? view(row, best) : null,
    tasksToday: tasks,
    hpBonus: labTaskHp(tasks),
    best,
    ranking: bests.results.filter((b) => isAllowed(env, b.email)).map((b) => ({ id: b.user_id, name: displayName(b), best: b.lab_best, me: b.user_id === me })),
    // 今日挑戦したメンバー (自分も含む)
    today: others.results
      .filter((o) => isAllowed(env, o.email))
      .map((o) => ({ id: o.user_id, name: displayName(o), status: o.status, floor: o.floor, me: o.user_id === me })),
  }
}

/** 今日の迷宮に入る (1 日 1 回)。始めたときの強さ・その日のタスクの数で体力が決まる */
export async function labStart(env: Env, me: string) {
  const db = env.DB
  if (await todayRow(db, me)) return { error: '今日の時の迷宮は挑戦済みです。また明日' }
  const p = await getPlayer(db, me)
  const snap = snapshotOf(p)
  const tasks = await tasksToday(db, me)
  const maxHp = effectiveStats(labStats(snap, [], tasks)).hp
  const now = Date.now()
  const id = crypto.randomUUID()
  const day = jstDayStart(now)
  await ensureDaily(db, me, day)
  const r = await db.batch([
    db
      .prepare(
        `INSERT INTO labyrinth_runs (id, user_id, day, seed, snapshot, stage, tasks, floor, hp, potions, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'battle', ?, ?) ON CONFLICT (user_id, day) DO NOTHING`,
      )
      .bind(id, me, jstToday(now), seedOf(), JSON.stringify(snap), p.stage, tasks, maxHp, TB_POTIONS, now, now),
    // ミッションの「バトル」にも数える
    db.prepare('UPDATE daily SET battles = battles + 1 WHERE user_id = ? AND day = ? AND changes() > 0').bind(me, day),
  ])
  if (!r[0].meta.changes) return { error: '今日の時の迷宮は挑戦済みです。また明日' }
  return { run: view((await todayRow(db, me))!, await bestOf(db, me)) }
}

/** 1 ターン進める。勝てば💰と次の強化カード (5 階ごとのボスなら時の宝箱)、負ければ終わり */
export async function labAct(env: Env, me: string, action: TurnAction) {
  const db = env.DB
  const row = await todayRow(db, me)
  if (!row) return { error: '今日の時の迷宮に入っていません' }
  if (row.status !== 'battle') return { error: 'いまはバトル中ではありません' }
  const cur = battleOf(row)
  const bad = canAct(cur, action)
  if (bad) return { error: bad }
  const actions = [...list(row.actions), action]
  const state = battleOf({ ...row, actions: actions.join(',') })
  const now = Date.now()
  let next: Partial<Row> = { actions: actions.join(',') }
  let gold = 0
  if (state.done && state.win) {
    gold = labFloorGold(row.floor, list(row.boons))
    next = { ...next, status: isBossFloor(row.floor) ? 'chest' : 'choose', hp: state.hp, potions: state.potions, gold: row.gold + gold }
  } else if (state.done) {
    next = { ...next, status: 'lost', hp: 0 }
  }
  // 行動の列が変わっていないときだけ進める (同時に押しても 1 ターンずつ)
  const upd = db
    .prepare(
      'UPDATE labyrinth_runs SET actions = ?, status = ?, hp = ?, potions = ?, gold = ?, updated_at = ? WHERE id = ? AND actions = ? AND status = ?',
    )
    .bind(next.actions!, next.status ?? row.status, next.hp ?? row.hp, next.potions ?? row.potions, next.gold ?? row.gold, now, row.id, row.actions, 'battle')
  // 💰は進められたときだけ (同じ batch で、直前の更新が効いたときだけ足す)
  const res = await db.batch([
    upd,
    // 勝ったら💰と最高記録 (突破した階)
    ...(gold ? [db.prepare('UPDATE players SET gold = gold + ?, lab_best = MAX(lab_best, ?), updated_at = ? WHERE user_id = ? AND changes() > 0').bind(gold, row.floor, now, me)] : []),
  ])
  if (!res[0].meta.changes) return { error: 'もう一度お試しください' }
  if (gold) await track(db, me, 'labyrinth_floor', gold).run()
  const best = await bestOf(db, me)
  if (next.status === 'lost') await logActivity(db, me, 'labyrinth', `⏳ 時の迷宮 ${row.floor - 1}階まで突破${row.floor - 1 >= best && row.floor > 1 ? '（自己ベスト）' : ''}`).run()
  const after = { ...row, ...next } as Row
  // 終わったバトルは、画面で最後のターンを見せるために返す
  return { run: { ...view(after, best), battle: state }, gold, player: state.done ? await getPlayer(db, me) : undefined }
}

/**
 * 強化カードを選んで次の階へ / ボスの宝箱から 1 つ選んで次の階へ。
 * choice: 強化カードの ID、または宝箱の番号 ('0'〜'2')。持ち物がいっぱいなら 'gold' で💰にかえられる
 */
export async function labPick(env: Env, me: string, choice: string, discard?: number | null) {
  const db = env.DB
  const row = await todayRow(db, me)
  if (!row) return { error: '今日の時の迷宮に入っていません' }
  const now = Date.now()
  if (row.status === 'choose') {
    const boons = list(row.boons)
    const skip = choice === 'skip'
    if (!skip && !boonOffers(row.seed, row.floor, boons).includes(choice)) return { error: 'そのカードは選べません' }
    // 持てるのは LAB_SLOTS 枚まで。いっぱいなら入れ替える (discard) か、取らずに回復 (skip)
    const nextBoons = boonsAfterPick(boons, choice, skip ? null : discard)
    if (!nextBoons) return { error: `カードは${LAB_SLOTS}枚までです。入れ替えるカードを選ぶか、取らずに進んでください` }
    const b = skip ? null : BOON_MAP[choice]
    const snap = JSON.parse(row.snapshot) as BattleStats
    const max = effectiveStats(labStats(snap, nextBoons, row.tasks)).hp
    // カードの回復 (取らなければ回復)、巻き戻し (次の階に進むたびに回復)
    const heal = (skip ? LAB_SKIP_HEAL : (b?.healNow ?? 0)) + runMods(nextBoons).rewind
    const hp = Math.min(max, row.hp + Math.round(max * heal))
    const potions = row.potions + (b?.potions ?? 0)
    // 新しくそろったコンボは発見として残す
    const before = new Set(activeCombos(boons).map((c) => c.id))
    const found = activeCombos(nextBoons).filter((c) => !before.has(c.id)).map((c) => c.id)
    const upd = await db.batch([
      db
        .prepare("UPDATE labyrinth_runs SET boons = ?, floor = floor + 1, hp = ?, potions = ?, actions = '', status = 'battle', updated_at = ? WHERE id = ? AND status = 'choose' AND boons = ?")
        .bind(nextBoons.join(','), hp, potions, now, row.id, row.boons),
      ...found.map((id) => db.prepare('INSERT OR IGNORE INTO lab_combos (user_id, combo_id, found_at) VALUES (?, ?, ?)').bind(me, id, now)),
    ])
    if (!upd[0].meta.changes) return { error: 'もう一度お試しください' }
    return { run: view((await todayRow(db, me))!, await bestOf(db, me)), combos: found, found: await foundOf(db, me) }
  }
  if (row.status === 'chest') {
    const p = await getPlayer(db, me)
    const items = labChest(row.seed, row.stage, row.floor)
    // 巻き戻し: 次の階に進むときに回復
    const maxHp = effectiveStats(labStats(JSON.parse(row.snapshot) as BattleStats, list(row.boons), row.tasks)).hp
    const rewound = Math.min(maxHp, row.hp + Math.round(maxHp * runMods(list(row.boons)).rewind))
    const stmts: D1PreparedStatement[] = []
    // この迷宮で手に入れたもの (宝箱ごとに足していく)
    const prev = (row.reward ? JSON.parse(row.reward) : {}) as { items?: unknown[]; gold?: number }
    let reward: { items?: unknown[]; gold?: number }
    if (choice === 'gold') {
      const gold = labFloorGold(row.floor, list(row.boons))
      stmts.push(db.prepare('UPDATE players SET gold = gold + ?, updated_at = ? WHERE user_id = ?').bind(gold, now, me))
      reward = { ...prev, gold: (prev.gold ?? 0) + gold }
    } else {
      const i = Number(choice)
      if (!Number.isInteger(i) || !items[i]) return { error: 'その宝箱は選べません' }
      if (p.items.length >= invMax(p)) return { error: '持ち物がいっぱいです。売るか合成して空けるか、💰で受け取ってください' }
      const ins = insertItemFor(db, me, items[i])
      stmts.push(ins.stmt, logActivity(db, me, 'item', `${ins.item.rarity} ${ins.item.name}`))
      reward = { ...prev, items: [...(prev.items ?? []), ins.item] }
    }
    // 宝箱を開けるのは 1 回だけ (先に状態を変えられたときだけ中身を入れる)。開けたら次の階へ
    const upd = await db
      .prepare("UPDATE labyrinth_runs SET status = 'battle', floor = floor + 1, hp = ?, actions = '', reward = ?, updated_at = ? WHERE id = ? AND status = 'chest' AND floor = ?")
      .bind(rewound, JSON.stringify(reward), now, row.id, row.floor)
      .run()
    if (!upd.meta.changes) return { error: 'もう一度お試しください' }
    await db.batch([...stmts, logActivity(db, me, 'labyrinth', `⏳ 時の迷宮 ${row.floor}階のボスを撃破`), track(db, me, 'labyrinth_boss', choice === 'gold' ? labFloorGold(row.floor, list(row.boons)) : 0)])
    return { run: view((await todayRow(db, me))!, await bestOf(db, me)), player: await getPlayer(db, me) }
  }
  return { error: 'いまは選ぶものがありません' }
}
