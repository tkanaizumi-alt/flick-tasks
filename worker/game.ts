import type { Env } from './env'
import { san } from '../shared/types'
import { track } from './usage'
import { ALL_JOBS, JOB_MAP, JOB_STARS, lockedJobCount, newlyUnlocked, unlockedJobs } from './jobs'
import { SECRET_MAP, bonusOf, lockedSecretCount, visibleSecrets } from './secrets'
import { achievementStats, doneDays, jstDayNo } from './achievements'
import { ACHIEVEMENT_MAP, streakOf } from '../shared/achievements'
import {
  SEED_DROP_STAGE,
  mondayOf,
  BAG_MAX_BUYS,
  BAG_STEP,
  BOOST_COUNT,
  TREAT_GOLD,
  enhanceGold,
  shopPrice,
  EVENT_SKIN_MAP,
  EVENT_XP,
  PET_MAP,
  PET_EVOLVE_GOLD,
  PET_MAX_LEVEL,
  petBonus,
  PLUS_MAX,
  lowerRarity,
  materialsFor,
  bulkMergePlan,
  SHOP,
  activeEvent,
  hasEventSkin,
  petUnlocked,
  baseOf,
  statsAt,
  reforgeBase,
  enhanceTo,
  srChestRarity,
  type ShopId,
  REFORGE_GOLD,
  petName,
  cleanPetName,
  DEFAULT_MERGE,
  type MergeOptions,
  reforgeStats,
} from '../shared/extras'
import {
  DEFAULT_JOB,
  EARLY_HOUR,
  jobLevelInfo,
  CHEST_COST,
  CHEST_COUNTS,
  TEN_PULL,
  HUNDRED_PULL,
  HUNDRED_ROOM,
  chestRarities,
  hundredKeep,
  ACTIVITY_KEEP_DAYS,
  DONE_KEEP_DAYS,
  HISTORY_KEEP_DAYS,
  SKIN_MAP,
  childXp,
  skinUnlocked,
  invMax,
  RARITY_SELL,
  REROLL_GOLD,
  rerollEffect,
  SLOTS,
  bossGold,
  canLearn,
  computeXp,
  effectValue,
  DAILY_ALL,
  dailyMissions,
  enemyForStage,
  equippedItems,
  jstDayStart,
  jstToday,
  levelInfo,
  masterStage,
  masterText,
  masterTotal,
  missionProgress,
  rollItem,
  simulateBattle,
  spInfo,
  STATS,
  type DailyCounts,
  type Item,
  type MasterReward,
  type PlayerState,
  type Rarity,
  type Slot,
  type StatKey,
  type Weight,
} from '../shared/game'

const STAT_COL: Record<StatKey, string> = { atk: 'stat_atk', hp: 'stat_hp', crit: 'stat_crit', heal: 'stat_heal' }
const SLOT_COL: Record<Slot, string> = { head: 'eq_head', body: 'eq_body', feet: 'eq_feet', weapon: 'eq_weapon' }

const toItem = (r: any): Item => ({
  id: r.id,
  slot: r.slot,
  name: r.name,
  icon: r.icon,
  rarity: r.rarity,
  atk: r.atk,
  hp: r.hp,
  crit: r.crit,
  heal: r.heal,
  effect: r.effect ?? null,
  plus: r.plus ?? 0,
  base: { atk: r.base_atk ?? 0, hp: r.base_hp ?? 0, crit: r.base_crit ?? 0, heal: r.base_heal ?? 0 },
  favorite: !!r.favorite,
})

export async function getPlayer(db: D1Database, userId: string): Promise<PlayerState> {
  await db.prepare('INSERT OR IGNORE INTO players (user_id, updated_at) VALUES (?, ?)').bind(userId, Date.now()).run()
  const [row, skills, items, jobRows, achRows, skinRows, treatRow, petRows, petNameRows] = await db.batch([
    db.prepare('SELECT * FROM players WHERE user_id = ?').bind(userId),
    db.prepare('SELECT skill_id FROM player_skills WHERE user_id = ?').bind(userId),
    db.prepare('SELECT * FROM items WHERE user_id = ? ORDER BY created_at DESC').bind(userId),
    db.prepare('SELECT job_id, xp FROM player_jobs WHERE user_id = ?').bind(userId),
    db.prepare('SELECT achievement_id, unlocked_at FROM player_achievements WHERE user_id = ? ORDER BY unlocked_at').bind(userId),
    db.prepare('SELECT skin_id FROM owned_skins WHERE user_id = ?').bind(userId),
    db.prepare('SELECT 1 FROM treats WHERE user_id = ? AND day = ?').bind(userId, jstToday()),
    db.prepare('SELECT pet_id, level FROM pet_levels WHERE user_id = ?').bind(userId),
    db.prepare('SELECT pet_id, name FROM pet_names WHERE user_id = ?').bind(userId),
  ])
  const achievements = (achRows.results as any[]).map((a) => ({ id: a.achievement_id as string, at: a.unlocked_at as number }))
  const r = row.results[0] as any
  const equipped: PlayerState['equipped'] = {}
  for (const s of SLOTS) if (r[SLOT_COL[s.key]]) equipped[s.key] = r[SLOT_COL[s.key]]
  const jobXp: Record<string, number> = Object.fromEntries((jobRows.results as any[]).map((j) => [j.job_id, j.xp]))
  const levels = Object.fromEntries(Object.keys(JOB_MAP).map((id) => [id, jobLevelInfo(jobXp[id] ?? 0).level]))
  const choices = unlockedJobs(levels)
  // マスター報酬: 職業Lv15 で半分、Lv30 で全部が、どの職業でも効く
  const mt = masterTotal(ALL_JOBS.map((j) => ({ master: j.master, level: levels[j.id] })))
  // 選べない職業 (データ不整合など) なら初期職業として扱う
  const job = choices.find((j) => j.id === r.job) ?? DEFAULT_JOB
  const ownedSkills = (skills.results as any[]).map((s) => s.skill_id as string)
  return {
    xp: r.xp,
    stats: { atk: r.stat_atk, hp: r.stat_hp, crit: r.stat_crit, heal: r.stat_heal },
    skills: ownedSkills,
    stage: r.stage,
    gold: r.gold ?? 0,
    items: (items.results as any[]).map(toItem),
    equipped,
    job,
    jobLevel: levels[job.id],
    jobs: choices.map((j) => ({
      id: j.id,
      name: j.name,
      icon: j.icon,
      desc: j.desc,
      tier: j.tier,
      xp: jobXp[j.id] ?? 0,
      ...jobLevelInfo(jobXp[j.id] ?? 0),
      weapons: j.weapons ?? [],
      master: { text: masterText(j.master), stage: masterStage(levels[j.id]) },
      stars: JOB_STARS[j.id],
    })),
    lockedJobs: lockedJobCount(levels),
    secretSkills: visibleSecrets(ownedSkills),
    lockedSecrets: lockedSecretCount(ownedSkills),
    bonus: withMaster(withSkinBonus(bonusOf(ownedSkills), r.skin), mt),
    masterTotal: mt,
    skin: r.skin && (SKIN_MAP[r.skin] || EVENT_SKIN_MAP[r.skin]) ? r.skin : null,
    pet: r.pet && PET_MAP[r.pet] ? r.pet : null,
    petLevels: Object.fromEntries((petRows.results as any[]).map((x) => [x.pet_id as string, x.level as number])),
    petNames: Object.fromEntries((petNameRows.results as any[]).map((x) => [x.pet_id as string, x.name as string])),
    codexClaimed: r.codex_claimed ?? 0,
    labBest: r.lab_best ?? 0,
    urPity: r.ur_pity ?? 0,
    boostLeft: r.boost_left ?? 0,
    bonusSp: r.bonus_sp ?? 0,
    seedWeek: r.seed_week ?? null,
    invExtra: r.inv_extra ?? 0,
    ownedSkins: (skinRows.results as any[]).map((s) => s.skin_id as string),
    treated: treatRow.results.length > 0,
    title: r.title && achievements.some((a) => a.id === r.title) ? r.title : null,
    streak: streakOf(await doneDays(db, userId), jstDayNo(Date.now())),
    achievements,
  }
}

/** 有料スキンの戦闘の効果 (攻撃・体力・会心率) を隠しスキルの効果に重ねる */
function withSkinBonus(b: ReturnType<typeof bonusOf>, skin: string | null) {
  const e = skin ? SKIN_MAP[skin]?.effect : undefined
  if (!e) return b
  return { ...b, atk: b.atk * (1 + (e.atk ?? 0)), hp: b.hp * (1 + (e.hp ?? 0)), crit: b.crit + (e.crit ?? 0) }
}

/** マスター報酬の戦闘の分 (攻撃・体力・会心・会心ダメージ・回復・守り) を隠しスキルの効果に重ねる。XP・ゴールドはタスク完了のときに足す */
function withMaster(b: ReturnType<typeof bonusOf>, m: MasterReward) {
  return {
    ...b,
    atk: b.atk * (1 + (m.atk ?? 0)),
    hp: b.hp * (1 + (m.hp ?? 0)),
    crit: b.crit + (m.crit ?? 0),
    critDmg: b.critDmg + (m.critDmg ?? 0),
    heal: b.heal + (m.heal ?? 0),
    guard: b.guard * (1 - (m.guard ?? 0)),
  }
}

const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
/** SP のタネ: SP+1 する文 */
export const addSeed = (db: D1Database, userId: string) => db.prepare('UPDATE players SET bonus_sp = bonus_sp + 1, updated_at = ? WHERE user_id = ?').bind(Date.now(), userId)

/** 最近の動きに残す。taskId があると、みんなの画面でそのタスクだけを開ける */
export const logActivity = (db: D1Database, userId: string, kind: string, text: string, taskId: string | null = null) =>
  db.prepare('INSERT INTO activity (user_id, kind, text, created_at, task_id) VALUES (?, ?, ?, ?, ?)').bind(userId, kind, text, Date.now(), taskId)

export interface XpChange {
  amount: number
  gold: number
  bonuses: string[]
  level: number
  leveledUp: boolean
  /** この完了で上位職・複合職が解放された */
  unlocked?: { name: string; icon: string; tier: number } | null
  /** この完了で今の職業のマスター報酬が増えた (1 半分 / 2 全部) */
  mastered?: { name: string; icon: string; stage: 1 | 2; text: string } | null
}

/** 職業 XP が amount 増えたときに新しく解放される職業 (上の段のものから) */
function jobUnlocks(p: PlayerState, jobId: string, amount: number) {
  const levels = Object.fromEntries(p.jobs.map((j) => [j.id, j.level]))
  const xp = p.jobs.find((j) => j.id === jobId)?.xp ?? 0
  const level = jobLevelInfo(xp + amount).level
  if (level === (levels[jobId] ?? 1)) return []
  return newlyUnlocked(levels, jobId, level)
    .sort((a, b) => b.tier - a.tier)
    .map((j) => ({ name: j.name, icon: j.icon, tier: j.tier }))
}

/** 装備の ✦ 効果とその強さ (レア度で変わる) */
const effectsOf = (p: PlayerState) => {
  const out: Record<string, number> = {}
  for (const i of equippedItems(p)) if (i.effect) out[i.effect] = Math.max(out[i.effect] ?? 0, effectValue(i.effect, i.rarity))
  return out
}

/** タスクのステータス変化に応じて XP・ゴールドを付与・取り消しする。更新前のタスク行を受け取る */
export async function applyTaskXp(db: D1Database, userId: string, before: any, nextStatus: string): Promise<XpChange | null> {
  const wasDone = before.status === 'done'
  const isDone = nextStatus === 'done'
  if (wasDone === isDone) return null
  const player = await getPlayer(db, userId)
  const prevLevel = levelInfo(player.xp).level
  const now = Date.now()

  if (isDone) {
    const day = jstDayStart(now)
    const counts = await db
      .prepare('SELECT SUM(done_at >= ?) AS today, SUM(done_at >= ? AND done_at < ?) AS yesterday FROM tasks WHERE user_id = ? AND xp_awarded > 0')
      .bind(day, day - 86400000, day, userId)
      .first<{ today: number | null; yesterday: number | null }>()
    const { amount, gold, bonuses } = computeXp({
      weight: (before.weight_user ?? before.weight) as Weight | null,
      base: await splitBase(db, before),
      createdAt: before.created_at,
      now,
      doneToday: counts?.today ?? 0,
      doneYesterday: (counts?.yesterday ?? 0) > 0,
      source: before.source,
      skills: player.skills,
      effects: effectsOf(player),
      bonus: player.bonus,
      extras: taskExtras(player),
      ontime: isOntime(before, now),
      requested: !!before.requested_by && before.requested_by !== userId,
    })
    const level = levelInfo(player.xp + amount).level
    // 今の職業にも同じだけ職業 XP が入る。条件の職業が規定レベルに届いたら上位職・複合職が解放される
    const jobId = player.job.id
    const opened = jobUnlocks(player, jobId, amount)
    // XP 2 倍チケットを使ったか (完了を戻したら返す)
    const boosted = (player.boostLeft ?? 0) > 0 && amount > 0 ? 1 : 0
    const unlocked = opened[0] ?? null
    const jobBefore = player.jobLevel
    const jobAfter = jobLevelInfo((player.jobs.find((j) => j.id === jobId)?.xp ?? 0) + amount).level
    const stageAfter = masterStage(jobAfter)
    const mastered = stageAfter > masterStage(jobBefore) ? { name: player.job.name, icon: player.job.icon, stage: stageAfter as 1 | 2, text: masterText(player.job.master) } : null
    const stmts = [
      // XP 2 倍チケットを使ったら 1 回分減らす
      db
        .prepare('UPDATE players SET xp = xp + ?, gold = gold + ?, boost_left = MAX(0, boost_left - ?), updated_at = ? WHERE user_id = ?')
        .bind(amount, gold, boosted, now, userId),
      db
        .prepare('INSERT INTO player_jobs (user_id, job_id, xp) VALUES (?, ?, ?) ON CONFLICT(user_id, job_id) DO UPDATE SET xp = xp + excluded.xp')
        .bind(userId, jobId, amount),
      db
        .prepare('UPDATE tasks SET xp_awarded = ?, gold_awarded = ?, xp_job = ?, done_at = ?, boosted = ? WHERE id = ?')
        .bind(amount, gold, jobId, now, boosted, before.id),
      logActivity(db, userId, 'done', before.title, before.id),
    ]
    if (level > prevLevel) stmts.push(logActivity(db, userId, 'levelup', `Lv${level}`))
    for (const j of opened) stmts.push(logActivity(db, userId, 'job', `${j.icon} ${j.name}`))
    await db.batch(stmts)
    return { amount, gold, bonuses, level, leveledUp: level > prevLevel, unlocked, mastered }
  }

  // 完了から戻した: 付与済み XP・ゴールド・職業 XP を取り消し、使った XP 2 倍チケットは返す
  const amount = before.xp_awarded ?? 0
  const gold = before.gold_awarded ?? Math.ceil(amount / 2)
  const refund = before.boosted ? 1 : 0
  await db.batch([
    db
      .prepare('UPDATE players SET xp = MAX(0, xp - ?), gold = MAX(0, gold - ?), boost_left = boost_left + ?, updated_at = ? WHERE user_id = ?')
      .bind(amount, gold, refund, now, userId),
    db.prepare('UPDATE player_jobs SET xp = MAX(0, xp - ?) WHERE user_id = ? AND job_id = ?').bind(amount, userId, before.xp_job ?? player.job.id),
    db.prepare('UPDATE tasks SET xp_awarded = 0, gold_awarded = 0, xp_job = NULL, done_at = NULL, boosted = 0 WHERE id = ?').bind(before.id),
  ])
  return { amount: -amount, gold: -gold, bonuses: [], level: levelInfo(Math.max(0, player.xp - amount)).level, leveledUp: false }
}

/**
 * 期限内の完了か。期限は前日までに決めたもの (完了する日に期限を付けたり延ばしたりしたものは数えない)。
 * due_set_at が無いのは期限の時刻を残す前に決めたもの
 */
export const isOntime = (t: { due_date?: string | null; due_set_at?: number | null }, now: number) =>
  !!t.due_date && jstToday(now) <= t.due_date && (t.due_set_at ?? 0) < jstDayStart(now)

/** ペット・開催中の季節イベント・XP 2 倍チケットの上乗せ */
function taskExtras(p: PlayerState) {
  const list: { label: string; xp?: number; gold?: number; double?: boolean }[] = []
  // 有料スキンの XP・ゴールドの効果 (効果はひみつなので、内訳には出さない)
  const sk = p.skin ? SKIN_MAP[p.skin] : undefined
  if (sk?.effect && (sk.effect.xp || sk.effect.gold)) list.push({ label: '', xp: sk.effect.xp, gold: sk.effect.gold })
  const pet = p.pet ? PET_MAP[p.pet] : undefined
  if (pet && (pet.xp || pet.gold)) {
    const lv = p.petLevels?.[pet.id] ?? 1
    const b = petBonus(pet, lv)
    list.push({ label: `${pet.emoji}${petName(p, pet)}${lv > 1 ? `★${lv}` : ''}`, xp: b.xp, gold: b.gold })
  }
  const mt = p.masterTotal
  if (mt && (mt.xp || mt.gold)) list.push({ label: `🎖️マスター${mt.xp ? ` XP+${Math.round(mt.xp * 100)}%` : ''}`, xp: mt.xp, gold: mt.gold })
  const ev = activeEvent(jstToday())
  if (ev) list.push({ label: `${ev.icon}${ev.name} +${Math.round(EVENT_XP * 100)}%`, xp: EVENT_XP })
  if ((p.boostLeft ?? 0) > 0) list.push({ label: '🎫XP2倍', double: true })
  return list
}

/** 取った実績の数 (ペットの解放に使う。季節イベントの記録は数えない) */
const achievementCount = (p: PlayerState) => (p.achievements ?? []).filter((a) => ACHIEVEMENT_MAP[a.id]).length

/** 連れていくペットの変更 (null で連れていかない) */
export async function setPet(db: D1Database, userId: string, pet: string | null) {
  const p = await getPlayer(db, userId)
  if (pet !== null) {
    const def = PET_MAP[pet]
    if (!def) return { error: '存在しないペット' }
    const stats = def.need.stat === 'achievements' ? null : await achievementStats(db, userId)
    if (!petUnlocked(def, achievementCount(p), stats)) return { error: `${def.need.label}で仲間になります` }
  }
  await db.prepare('UPDATE players SET pet = ?, updated_at = ? WHERE user_id = ?').bind(pet, Date.now(), userId).run()
  return { player: await getPlayer(db, userId) }
}

/** ペットの名前を付ける (仲間になっているペットだけ)。空ならもとの名前に戻す */
export async function renamePet(db: D1Database, userId: string, petId: string, raw: unknown) {
  const def = PET_MAP[petId]
  if (!def) return { error: '存在しないペット' }
  const p = await getPlayer(db, userId)
  // 連れているペットか、仲間になっているペット
  if (p.pet !== petId) {
    const stats = def.need.stat === 'achievements' ? null : await achievementStats(db, userId)
    if (!petUnlocked(def, achievementCount(p), stats)) return { error: `${def.need.label}で仲間になります` }
  }
  const name = cleanPetName(raw)
  if (!name || name === def.name) await db.prepare('DELETE FROM pet_names WHERE user_id = ? AND pet_id = ?').bind(userId, petId).run()
  else
    await db
      .prepare('INSERT INTO pet_names (user_id, pet_id, name) VALUES (?, ?, ?) ON CONFLICT (user_id, pet_id) DO UPDATE SET name = excluded.name')
      .bind(userId, petId, name)
      .run()
  return { player: await getPlayer(db, userId) }
}

/** ペットの進化 (★+1)。仲間になっているペットだけ。払えて、★ が変わっていないときだけ上げる */
export async function evolvePet(db: D1Database, userId: string, petId: string) {
  const def = PET_MAP[petId]
  if (!def) return { error: '存在しないペット' }
  const p = await getPlayer(db, userId)
  const stats = def.need.stat === 'achievements' ? null : await achievementStats(db, userId)
  if (!petUnlocked(def, achievementCount(p), stats)) return { error: `${def.need.label}で仲間になります` }
  const lv = p.petLevels?.[petId] ?? 1
  if (lv >= PET_MAX_LEVEL) return { error: `★${PET_MAX_LEVEL}が最大です` }
  const price = PET_EVOLVE_GOLD[lv]
  if (p.gold < price) return { error: 'ゴールドが足りません' }
  const r = await db.batch([
    db
      .prepare(
        'UPDATE players SET gold = gold - ?, updated_at = ? WHERE user_id = ? AND gold >= ? AND COALESCE((SELECT level FROM pet_levels WHERE user_id = ? AND pet_id = ?), 1) = ?',
      )
      .bind(price, Date.now(), userId, price, userId, petId, lv),
    db
      .prepare('INSERT INTO pet_levels (user_id, pet_id, level) SELECT ?, ?, ? WHERE changes() > 0 ON CONFLICT(user_id, pet_id) DO UPDATE SET level = excluded.level')
      .bind(userId, petId, lv + 1),
  ])
  if (!r[0].meta.changes) return { error: 'もう一度お試しください' }
  await logActivity(db, userId, 'pet', `${def.emoji}${petName(p, def)}が★${lv + 1}に進化`).run()
  return { player: await getPlayer(db, userId), level: lv + 1 }
}

/** ✦ 特殊効果の付け直し (今と違う効果をランダムに)。払えて、効果が変わっていないときだけ */
export async function rerollItem(db: D1Database, userId: string, itemId: string) {
  const p = await getPlayer(db, userId)
  const item = p.items.find((i) => i.id === itemId)
  if (!item) return { error: 'アイテムがありません' }
  if (!item.effect) return { error: '✦ 特殊効果のある装備だけ付け直せます' }
  const price = REROLL_GOLD[item.rarity]
  if (p.gold < price) return { error: 'ゴールドが足りません' }
  const next = rerollEffect(item.slot, item.effect, rand())
  const r = await db.batch([
    db
      .prepare('UPDATE items SET effect = ? WHERE id = ? AND user_id = ? AND effect = ? AND (SELECT gold FROM players WHERE user_id = ?) >= ?')
      .bind(next, item.id, userId, item.effect, userId, price),
    db.prepare('UPDATE players SET gold = gold - ?, updated_at = ? WHERE user_id = ? AND changes() > 0').bind(price, Date.now(), userId),
  ])
  if (!r[0].meta.changes) return { error: 'もう一度お試しください' }
  return { player: await getPlayer(db, userId), effect: next }
}

/** 装備の打ち直し: 今のステージの水準まで強さを上げ直す (レア度・強化段階・✦効果はそのまま)。強くなるときだけ */
export async function reforgeItem(db: D1Database, userId: string, itemId: string) {
  const p = await getPlayer(db, userId)
  const item = p.items.find((i) => i.id === itemId)
  if (!item) return { error: 'アイテムがありません' }
  const next = reforgeStats(item, p.stage)
  if (!(['atk', 'hp', 'crit', 'heal'] as const).some((k) => next[k] > item[k])) return { error: 'もう今のステージの強さです' }
  const nb = reforgeBase(item, p.stage)
  const price = REFORGE_GOLD[item.rarity]
  if (p.gold < price) return { error: 'ゴールドが足りません' }
  // 同時に強化・打ち直しをしていないとき (ステータスが変わっていないとき) だけ
  const r = await db.batch([
    db
      .prepare(
        'UPDATE items SET atk = ?, hp = ?, crit = ?, heal = ?, base_atk = ?, base_hp = ?, base_crit = ?, base_heal = ? WHERE id = ? AND user_id = ? AND atk = ? AND hp = ? AND crit = ? AND heal = ? AND plus = ? AND (SELECT gold FROM players WHERE user_id = ?) >= ?',
      )
      .bind(next.atk, next.hp, next.crit, next.heal, nb.atk, nb.hp, nb.crit, nb.heal, item.id, userId, item.atk, item.hp, item.crit, item.heal, item.plus ?? 0, userId, price),
    db.prepare('UPDATE players SET gold = gold - ?, updated_at = ? WHERE user_id = ? AND changes() > 0').bind(price, Date.now(), userId),
  ])
  if (!r[0].meta.changes) return { error: 'もう一度お試しください' }
  return { player: await getPlayer(db, userId) }
}

/**
 * 装備の強化 (+1)。同じ部位・同じレア度の (装備していない) 装備を 1 つ使うか、
 * by = 'gold' ならゴールドを払う (値段はレア度 × 次の段階)
 */
export async function enhanceItem(db: D1Database, userId: string, itemId: string, by: 'item' | 'gold' = 'item', materialId?: string) {
  const p = await getPlayer(db, userId)
  const item = p.items.find((i) => i.id === itemId)
  if (!item) return { error: 'アイテムがありません' }
  if ((item.plus ?? 0) >= PLUS_MAX) return { error: `+${PLUS_MAX}が最大です` }
  const base = baseOf(item)
  const s1 = statsAt(base, (item.plus ?? 0) + 1)
  const up = db
    .prepare('UPDATE items SET plus = plus + 1, atk = ?, hp = ?, crit = ?, heal = ?, base_atk = ?, base_hp = ?, base_crit = ?, base_heal = ? WHERE id = ? AND user_id = ? AND plus = ?')
    .bind(s1.atk, s1.hp, s1.crit, s1.heal, base.atk, base.hp, base.crit, base.heal, item.id, userId, item.plus ?? 0)
  if (by === 'gold') {
    const price = enhanceGold(item.rarity, item.plus ?? 0)
    if (p.gold < price) return { error: 'ゴールドが足りません' }
    // 払えたときだけ強化する (同時に押しても二重に払わない)
    const pay = await db.prepare('UPDATE players SET gold = gold - ?, updated_at = ? WHERE user_id = ? AND gold >= ?').bind(price, Date.now(), userId, price).run()
    if (!pay.meta.changes) return { error: 'ゴールドが足りません' }
    await up.run()
    return { player: await getPlayer(db, userId) }
  }
  // 素材は選んだもの (選んでいなければ使える中の先頭)
  const usable = materialsFor(item, p.items, Object.values(p.equipped) as string[])
  const material = materialId ? usable.find((i) => i.id === materialId) : usable[0]
  if (!material) {
    if (materialId) return { error: 'その装備は素材に使えません' }
    const lower = lowerRarity(item.rarity)
    return { error: `同じ部位の${item.rarity}の装備${lower ? `か、${lower}の+${PLUS_MAX}の装備` : ''}がもう1つ必要です` }
  }
  // 素材の強化段階を引き継ぐ (同じレア度のとき)。強化前の段階が変わっていなければ (同時に押していなければ) 反映
  const before = item.plus ?? 0
  const after = enhanceTo(item, material)
  const s2 = statsAt(base, after)
  const r = await db.batch([
    db
      .prepare('UPDATE items SET plus = ?, atk = ?, hp = ?, crit = ?, heal = ?, base_atk = ?, base_hp = ?, base_crit = ?, base_heal = ? WHERE id = ? AND user_id = ? AND plus = ?')
      .bind(after, s2.atk, s2.hp, s2.crit, s2.heal, base.atk, base.hp, base.crit, base.heal, item.id, userId, before),
    db.prepare('DELETE FROM items WHERE id = ? AND user_id = ? AND favorite = 0 AND changes() > 0').bind(material.id, userId),
  ])
  if (!r[0].meta.changes) return { error: 'もう一度お試しください' }
  return { player: await getPlayer(db, userId), plus: after, gained: after - before }
}

/**
 * 持ち物の一括合成。計画はサーバーで今の持ち物から作り直す (画面の確認と同じ bulkMergePlan)。
 * 強化先は強化前の段階が変わっていないときだけ更新し、素材はその強化先が更新できたときだけ消す。書き込みは 1 回の batch
 */
export async function mergeAll(db: D1Database, userId: string, opts: MergeOptions = DEFAULT_MERGE) {
  const p = await getPlayer(db, userId)
  const plan = bulkMergePlan(p.items, Object.values(p.equipped) as string[], opts)
  if (!plan.length) return { error: '合成できる装備がありません' }
  const stmts: D1PreparedStatement[] = []
  for (const s of plan) {
    const t = s.target
    const tb = baseOf(t)
    const ts = statsAt(tb, s.to)
    stmts.push(
      db
        .prepare('UPDATE items SET plus = ?, atk = ?, hp = ?, crit = ?, heal = ?, base_atk = ?, base_hp = ?, base_crit = ?, base_heal = ? WHERE id = ? AND user_id = ? AND plus = ?')
        .bind(s.to, ts.atk, ts.hp, ts.crit, ts.heal, tb.atk, tb.hp, tb.crit, tb.heal, t.id, userId, s.from),
    )
    for (const m of s.materials) {
      stmts.push(db.prepare('DELETE FROM items WHERE id = ? AND user_id = ? AND favorite = 0 AND EXISTS (SELECT 1 FROM items WHERE id = ? AND plus = ?)').bind(m.id, userId, t.id, s.to))
    }
  }
  await db.batch(stmts)
  return {
    player: await getPlayer(db, userId),
    merged: plan.length,
    used: plan.reduce((a, s) => a + s.materials.length, 0),
  }
}

/**
 * ショップ: XP 2 倍チケット / SR 以上確定の宝箱 / 持ち物の枠 / みんなへの差し入れ。
 * 差し入れはほかのメンバー (members) に配る
 */
export async function buyShop(db: D1Database, userId: string, id: ShopId, members: { id: string; name: string }[] = [], count = 1) {
  const def = SHOP.find((s) => s.id === id)
  if (!def) return { error: '売っていません' }
  const p = await getPlayer(db, userId)
  const price = shopPrice(id, p.invExtra)
  if (p.gold < price) return { error: 'ゴールドが足りません' }
  const now = Date.now()
  if (id === 'srchest') {
    const bad = chestCheck(p, count, price)
    if (bad) return bad
    const cost = price * count
    const ins = Array.from({ length: count }, () => insertItem(db, userId, rollItem(seed(), p.stage, srChestRarity(rand()))))
    await db.batch([
      db.prepare('UPDATE players SET gold = gold - ?, updated_at = ? WHERE user_id = ? AND gold >= ?').bind(cost, now, userId, cost),
      ...ins.map((i) => i.stmt),
      ...ins.flatMap((i) => itemActivity(db, userId, i.item)),
    ])
    const items = ins.map((i) => i.item)
    return { player: await getPlayer(db, userId), item: items[0], items }
  }
  const pay = db.prepare('UPDATE players SET gold = gold - ?, updated_at = ? WHERE user_id = ? AND gold >= ?').bind(price, now, userId, price)
  if (id === 'boost') {
    await db.batch([pay, db.prepare('UPDATE players SET boost_left = boost_left + ? WHERE user_id = ?').bind(BOOST_COUNT, userId)])
    return { player: await getPlayer(db, userId), item: null }
  }
  if (id === 'bag') {
    if ((p.invExtra ?? 0) >= BAG_STEP * BAG_MAX_BUYS) return { error: `持ち物の枠は+${BAG_STEP * BAG_MAX_BUYS}までです` }
    // 値段は買った回数で決まるので、回数が変わっていないときだけ増やす
    const r = await db
      .prepare('UPDATE players SET gold = gold - ?, inv_extra = inv_extra + ?, updated_at = ? WHERE user_id = ? AND gold >= ? AND inv_extra = ?')
      .bind(price, BAG_STEP, now, userId, price, p.invExtra ?? 0)
      .run()
    if (!r.meta.changes) return { error: 'もう一度お試しください' }
    return { player: await getPlayer(db, userId), item: null }
  }
  if (id === 'seed') {
    const week = mondayOf(jstToday())
    if (p.seedWeek === week) return { error: 'SPのタネは1週間に1個までです' }
    const r = await db
      .prepare('UPDATE players SET gold = gold - ?, bonus_sp = bonus_sp + 1, seed_week = ?, updated_at = ? WHERE user_id = ? AND gold >= ? AND (seed_week IS NULL OR seed_week <> ?)')
      .bind(price, week, now, userId, price, week)
      .run()
    if (!r.meta.changes) return { error: 'SPのタネは1週間に1個までです' }
    return { player: await getPlayer(db, userId), item: null }
  }
  if (id === 'treat') {
    const me = members.find((m) => m.id === userId)
    const others = members.filter((m) => m.id !== userId)
    if (!others.length) return { error: 'ほかのメンバーがいません' }
    const ins = await db.prepare('INSERT OR IGNORE INTO treats (user_id, day, created_at) VALUES (?, ?, ?)').bind(userId, jstToday(), now).run()
    if (!ins.meta.changes) return { error: '差し入れは1日1回です' }
    await db.batch([
      pay,
      ...others.map((m) => db.prepare('INSERT OR IGNORE INTO players (user_id, updated_at) VALUES (?, ?)').bind(m.id, now)),
      ...others.map((m) => db.prepare('UPDATE players SET gold = gold + ?, updated_at = ? WHERE user_id = ?').bind(TREAT_GOLD, now, m.id)),
      ...others.map((m) => track(db, m.id, 'treat_received', TREAT_GOLD)),
      ...others.map((m) => notify(db, m.id, userId, 'treat', null, `${san(me?.name ?? '')}から差し入れ 🍩 💰${TREAT_GOLD}`)),
      logActivity(db, userId, 'treat', 'みんなに差し入れ 🍩'),
    ])
    return { player: await getPlayer(db, userId), item: null }
  }
  return { error: '売っていません' }
}

/** 分解まわりの基本 XP。分解済みの元タスクは 0、子タスクは元タスクの XP を兄弟の数で割った値 */
async function splitBase(db: D1Database, task: any): Promise<number | undefined> {
  if (task.parent_id) {
    // 元タスクを消しても分け合う形は変わらない (消して満額にする稼ぎ防止)
    const r = await db
      .prepare('SELECT (SELECT COALESCE(weight_user, weight) FROM tasks WHERE id = ?1) AS weight, COUNT(*) AS n FROM tasks WHERE parent_id = ?1')
      .bind(task.parent_id)
      .first<{ weight: Weight | null; n: number }>()
    return childXp(r?.weight ?? null, r?.n ?? 1)
  }
  const kids = await db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE parent_id = ?').bind(task.id).first<{ n: number }>()
  return kids?.n ? 0 : undefined
}

/**
 * 他の人のタスクを進めた人への手伝い XP。同じタスク・同じ段階では 1 回だけ (持ち主が戻して進め直しても増えない)。
 * 付与しなかったときは null
 */
export async function awardHelp(db: D1Database, userId: string, taskId: string, kind: 'doing' | 'done' | 'rescue', amount: number): Promise<XpChange | null> {
  const now = Date.now()
  const ins = await db
    .prepare('INSERT OR IGNORE INTO helps (task_id, user_id, kind, xp, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(taskId, userId, kind, amount, now)
    .run()
  if (!ins.meta.changes) return null
  const player = await getPlayer(db, userId)
  const prevLevel = levelInfo(player.xp).level
  const gold = Math.ceil(amount / 2)
  await db.batch([
    db.prepare('UPDATE players SET xp = xp + ?, gold = gold + ?, updated_at = ? WHERE user_id = ?').bind(amount, gold, now, userId),
    db
      .prepare('INSERT INTO player_jobs (user_id, job_id, xp) VALUES (?, ?, ?) ON CONFLICT(user_id, job_id) DO UPDATE SET xp = xp + excluded.xp')
      .bind(userId, player.job.id, amount),
  ])
  const level = levelInfo(player.xp + amount).level
  return { amount, gold, bonuses: [kind === 'rescue' ? '助け合いボーナス' : '手伝いボーナス'], level, leveledUp: level > prevLevel }
}

/** 称号の変更 (null で外す)。取った実績のものだけ */
export async function setTitle(db: D1Database, userId: string, title: string | null) {
  if (title !== null) {
    const has = await db.prepare('SELECT 1 FROM player_achievements WHERE user_id = ? AND achievement_id = ?').bind(userId, title).first()
    if (!has) return { error: 'まだ取っていない実績です' }
  }
  await db.prepare('UPDATE players SET title = ?, updated_at = ? WHERE user_id = ?').bind(title, Date.now(), userId).run()
  return { player: await getPlayer(db, userId) }
}

/** スキンの変更 (null で Google の写真に戻す)。解放済みのものだけ */
export async function setSkin(db: D1Database, userId: string, skin: string | null) {
  const p = await getPlayer(db, userId)
  if (skin !== null) {
    const ev = EVENT_SKIN_MAP[skin]
    if (ev) {
      if (!hasEventSkin((p.achievements ?? []).map((a) => a.id), ev.event)) return { error: `${ev.eventName}のイベントで手に入るスキンです` }
    } else {
      const def = SKIN_MAP[skin]
      if (!def) return { error: '存在しないスキン' }
      if (!skinUnlocked(def, levelInfo(p.xp).level, p.stage, p.ownedSkins, (p.achievements ?? []).map((a) => a.id))) return { error: def.price ? 'まだ買っていないスキンです' : 'まだ解放されていません' }
    }
  }
  await db.prepare('UPDATE players SET skin = ?, updated_at = ? WHERE user_id = ?').bind(skin, Date.now(), userId).run()
  return { player: await getPlayer(db, userId) }
}

/** ゴールドでスキンを買う (買うとすぐ着替える) */
export async function buySkin(db: D1Database, userId: string, skin: string) {
  const def = SKIN_MAP[skin]
  if (!def?.price) return { error: '売っていないスキンです' }
  const p = await getPlayer(db, userId)
  if (p.ownedSkins?.includes(skin)) return { error: 'もう持っています' }
  if (p.gold < def.price) return { error: 'ゴールドが足りません' }
  const now = Date.now()
  const pay = await db
    .prepare('UPDATE players SET gold = gold - ?, skin = ?, updated_at = ? WHERE user_id = ? AND gold >= ? AND NOT EXISTS (SELECT 1 FROM owned_skins WHERE user_id = ? AND skin_id = ?)')
    .bind(def.price, skin, now, userId, def.price, userId, skin)
    .run()
  if (!pay.meta.changes) return { error: 'ゴールドが足りません' }
  await db.prepare('INSERT OR IGNORE INTO owned_skins (user_id, skin_id, created_at) VALUES (?, ?, ?)').bind(userId, skin, now).run()
  return { player: await getPlayer(db, userId) }
}

export async function addStat(db: D1Database, userId: string, stat: StatKey) {
  if (!STATS.some((s) => s.key === stat)) return { error: '不明なステータス' }
  const p = await getPlayer(db, userId)
  if (spInfo(p).free < 1) return { error: 'SPが足りません' }
  await db.prepare(`UPDATE players SET ${STAT_COL[stat]} = ${STAT_COL[stat]} + 1, updated_at = ? WHERE user_id = ?`).bind(Date.now(), userId).run()
  return { player: await getPlayer(db, userId) }
}

/** スキル習得。隠しスキルは条件 (知恵 × 攻撃/守護) を満たして見えているものだけ覚えられる */
export async function learnSkill(db: D1Database, userId: string, skillId: string) {
  const p = await getPlayer(db, userId)
  const secret = SECRET_MAP[skillId]
  if (secret) {
    const view = p.secretSkills.find((s) => s.id === skillId)
    if (!view) return { error: '存在しないスキル' }
    if (view.owned) return { error: '習得済み' }
    if (spInfo(p).free < secret.cost) return { error: 'SPが足りません' }
    await db.batch([
      db.prepare('INSERT INTO player_skills (user_id, skill_id) VALUES (?, ?)').bind(userId, skillId),
      logActivity(db, userId, 'skill', secret.name),
    ])
    return { player: await getPlayer(db, userId), revealed: [] }
  }
  const err = canLearn(p, skillId)
  if (err) return { error: err }
  await db.prepare('INSERT INTO player_skills (user_id, skill_id) VALUES (?, ?)').bind(userId, skillId).run()
  const next = await getPlayer(db, userId)
  // この習得で新しく現れた隠しスキル
  const before = new Set(p.secretSkills.map((s) => s.id))
  const revealed = next.secretSkills.filter((s) => !before.has(s.id)).map((s) => ({ name: s.name, combo: s.combo }))
  return { player: next, revealed }
}

/** SP の振り直し (何度でも無料) */
export async function resetBuild(db: D1Database, userId: string) {
  await db.batch([
    db.prepare('UPDATE players SET stat_atk = 0, stat_hp = 0, stat_crit = 0, stat_heal = 0, updated_at = ? WHERE user_id = ?').bind(Date.now(), userId),
    db.prepare('DELETE FROM player_skills WHERE user_id = ?').bind(userId),
  ])
  return { player: await getPlayer(db, userId) }
}

/** 冒険職の変更 (いつでも自由。解放済みの職業のみ) */
export async function setJob(db: D1Database, userId: string, jobId: string) {
  const p = await getPlayer(db, userId)
  if (!p.jobs.some((j) => j.id === jobId)) return { error: 'その職業は選べません' }
  await db.prepare('UPDATE players SET job = ?, updated_at = ? WHERE user_id = ?').bind(jobId, Date.now(), userId).run()
  return { player: await getPlayer(db, userId) }
}

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]

function insertItem(db: D1Database, userId: string, item: Omit<Item, 'id'>) {
  const id = crypto.randomUUID()
  return {
    item: { id, ...item } as Item,
    stmt: db
      .prepare(
        'INSERT INTO items (id, user_id, slot, name, icon, rarity, atk, hp, crit, heal, effect, created_at, base_atk, base_hp, base_crit, base_heal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(id, userId, item.slot, item.name, item.icon, item.rarity, item.atk, item.hp, item.crit, item.heal, item.effect, Date.now(), item.atk, item.hp, item.crit, item.heal),
  }
}

/** 他のファイル (レイド) から装備を作るとき用 */
export const insertItemFor = (db: D1Database, userId: string, item: Omit<Item, 'id'>) => insertItem(db, userId, item)

/** SR 以上を引いたらみんなの「最近の動き」に流す */
const itemActivity = (db: D1Database, userId: string, item: Item) =>
  item.rarity === 'UR' || item.rarity === 'SSR' || item.rarity === 'SR' ? [logActivity(db, userId, 'item', `${item.rarity} ${item.name}`)] : []

export async function ensureDaily(db: D1Database, userId: string, day: number) {
  await db.prepare('INSERT OR IGNORE INTO daily (user_id, day) VALUES (?, ?)').bind(userId, day).run()
}

/** その日の「追加した件数」「進行中にした件数」を数える (デイリーミッション用) */
export async function countDaily(db: D1Database, userId: string, col: 'adds' | 'doings', n = 1) {
  const day = jstDayStart(Date.now())
  await ensureDaily(db, userId, day)
  await db.prepare(`UPDATE daily SET ${col} = ${col} + ? WHERE user_id = ? AND day = ?`).bind(n, userId, day).run()
}

/** 現在のステージのボスに挑む。勝てば次のステージ・ゴールド・宝箱 (装備 1 つ) */
export async function fight(db: D1Database, userId: string) {
  const p = await getPlayer(db, userId)
  const enemy = enemyForStage(p.stage)
  const result = simulateBattle(p, enemy, seed())
  const day = jstDayStart(Date.now())
  await ensureDaily(db, userId, day)
  const stmts: D1PreparedStatement[] = [db.prepare('UPDATE daily SET battles = battles + 1 WHERE user_id = ? AND day = ?').bind(userId, day)]
  let reward: StageReward | null = null
  if (result.win) {
    const w = stageWin(db, userId, p, enemy)
    stmts.push(...w.stmts)
    reward = w.reward
  }
  await db.batch(stmts)
  return { result, reward, player: await getPlayer(db, userId) }
}

export type StageReward = { gold: number; item: Item | null; seed?: boolean }
/** ステージのボスに勝ったときの報酬: 次のステージ・ゴールド・宝箱 (R 以上確定)・ときどき SP のタネ (オートとターン制で共通) */
export function stageWin(db: D1Database, userId: string, p: PlayerState, enemy: { stage: number; name: string; icon: string }) {
  const stmts: D1PreparedStatement[] = []
  const gold = bossGold(enemy.stage)
  const gotSeed = rand() < SEED_DROP_STAGE
  if (gotSeed) stmts.push(addSeed(db, userId))
  // 持ち物がいっぱいならゴールドのみ
  let item: Item | null = null
  if (p.items.length < invMax(p)) {
    const rolled = rollItem(seed(), enemy.stage)
    const ins = insertItem(db, userId, rolled.rarity === 'N' ? { ...rollItem(seed(), enemy.stage, 'R') } : rolled)
    item = ins.item
    stmts.push(ins.stmt, ...itemActivity(db, userId, item))
  }
  stmts.push(
    db.prepare('UPDATE players SET stage = stage + 1, gold = gold + ?, updated_at = ? WHERE user_id = ?').bind(gold, Date.now(), userId),
    logActivity(db, userId, 'boss', `${enemy.icon} ${enemy.name}`),
  )
  return { stmts, reward: { gold, item, seed: gotSeed } as StageReward }
}

/** まとめ買いの回数の確認と、足りないときの理由 */
function chestCheck(p: PlayerState, count: number, unit: number) {
  if (!(CHEST_COUNTS as readonly number[]).includes(count)) return { error: `1回・${TEN_PULL}連・${HUNDRED_PULL}連で開けられます` }
  if (p.gold < unit * count) return { error: 'ゴールドが足りません' }
  const room = invMax(p) - p.items.length
  if (room <= 0) return { error: '持ち物がいっぱいです' }
  // 100 連は N・R を自動で売るので、空きは HUNDRED_ROOM 個あればよい
  const need = count === HUNDRED_PULL ? HUNDRED_ROOM : count
  if (room < need) return { error: `持ち物の空きが足りません（あと${room}個。${count}連は${need}個要ります）` }
  return null
}

/**
 * 宝箱を開ける (書き込みは 1 回の batch)。10 個ごとに SR 以上が 1 個、100 連はさらに SSR 以上が 1 個確定。
 * UR が出ないまま UR_PITY 回目は UR 確定 (天井)。100 連は N・R と、空きに入りきらない分を自動で売る
 */
export async function openChest(db: D1Database, userId: string, count = 1) {
  const p = await getPlayer(db, userId)
  const bad = chestCheck(p, count, CHEST_COST)
  if (bad) return bad
  const cost = CHEST_COST * count
  const pity0 = p.urPity ?? 0
  const { rarities, pity } = chestRarities(count, pity0, rand)
  const rolled = rarities.map((r) => rollItem(seed(), p.stage, r))
  const { keep, sell } = count === HUNDRED_PULL ? hundredKeep(rolled, invMax(p) - p.items.length) : { keep: rolled, sell: [] as typeof rolled }
  const ins = keep.map((it) => insertItem(db, userId, it))
  const soldGold = sell.reduce((a, i) => a + RARITY_SELL[i.rarity], 0)
  const now = Date.now()
  const day = jstDayStart(now)
  await ensureDaily(db, userId, day)
  // 先にゴールドと天井の数を書き換える。天井の数が読んだときのままのときだけ (同時に開けて数がずれないように)
  const paid = await db
    .prepare('UPDATE players SET gold = gold - ? + ?, ur_pity = ?, updated_at = ? WHERE user_id = ? AND gold >= ? AND ur_pity = ?')
    .bind(cost, soldGold, pity, now, userId, cost, pity0)
    .run()
  if (!paid.meta.changes) return { error: 'もう一度開けてください' }
  const rest = [
    ...ins.map((i) => i.stmt),
    // 売った装備も図鑑には載せる
    ...[...new Set(sell.map((i) => i.name))].map((name) => db.prepare('INSERT OR IGNORE INTO codex (user_id, name, created_at) VALUES (?, ?, ?)').bind(userId, name, now)),
    db.prepare('UPDATE daily SET chests = chests + ? WHERE user_id = ? AND day = ?').bind(count, userId, day),
    ...(count === TEN_PULL ? [db.prepare('UPDATE players SET ten_pulls = ten_pulls + 1 WHERE user_id = ?').bind(userId)] : []),
    ...(count === HUNDRED_PULL ? [db.prepare('UPDATE players SET hundred_pulls = hundred_pulls + 1 WHERE user_id = ?').bind(userId)] : []),
    // 100 連は SR が多いので、みんなの「最近の動き」には SSR 以上だけ流す
    ...ins.flatMap((i) => (count === HUNDRED_PULL && i.item.rarity === 'SR' ? [] : itemActivity(db, userId, i.item))),
  ]
  try {
    await db.batch(rest)
  } catch (e) {
    // 装備を入れられなかった: ゴールドと天井の数を戻す
    await db.prepare('UPDATE players SET gold = gold + ? - ?, ur_pity = ? WHERE user_id = ?').bind(cost, soldGold, pity0, userId).run()
    throw e
  }
  const items = ins.map((i) => i.item)
  const soldCounts: Partial<Record<Rarity, number>> = {}
  for (const i of sell) soldCounts[i.rarity] = (soldCounts[i.rarity] ?? 0) + 1
  return { item: items[0], items, sold: sell.length ? { counts: soldCounts, gold: soldGold } : null, player: await getPlayer(db, userId) }
}

export async function equipItem(db: D1Database, userId: string, itemId: string, on: boolean) {
  const p = await getPlayer(db, userId)
  const item = p.items.find((i) => i.id === itemId)
  if (!item) return { error: 'アイテムがありません' }
  const col = SLOT_COL[item.slot]
  await db.prepare(`UPDATE players SET ${col} = ?, updated_at = ? WHERE user_id = ?`).bind(on ? item.id : null, Date.now(), userId).run()
  return { player: await getPlayer(db, userId) }
}

/** まとめて装備する (おまかせ装備)。部位ごとに自分の装備の ID か、外すなら null */
export async function equipSet(db: D1Database, userId: string, set: Partial<Record<Slot, string | null>>) {
  const p = await getPlayer(db, userId)
  const cols: string[] = []
  const vals: (string | null)[] = []
  for (const s of SLOTS) {
    if (!(s.key in set)) continue
    const id = set[s.key] ?? null
    if (id !== null) {
      const item = p.items.find((i) => i.id === id)
      if (!item || item.slot !== s.key) return { error: 'その装備はつけられません' }
    }
    cols.push(`${SLOT_COL[s.key]} = ?`)
    vals.push(id)
  }
  if (!cols.length) return { player: p }
  await db.prepare(`UPDATE players SET ${cols.join(', ')}, updated_at = ? WHERE user_id = ?`).bind(...vals, Date.now(), userId).run()
  return { player: await getPlayer(db, userId) }
}

/** お気に入りを付ける / 外す。お気に入りは合成の素材にならず、売れない */
export async function setFavorite(db: D1Database, userId: string, itemId: string, on: boolean) {
  const r = await db.prepare('UPDATE items SET favorite = ? WHERE id = ? AND user_id = ?').bind(on ? 1 : 0, itemId, userId).run()
  if (!r.meta.changes) return { error: 'アイテムがありません' }
  return { player: await getPlayer(db, userId) }
}

export async function sellItem(db: D1Database, userId: string, itemId: string) {
  const p = await getPlayer(db, userId)
  const item = p.items.find((i) => i.id === itemId)
  if (!item) return { error: 'アイテムがありません' }
  if (Object.values(p.equipped).includes(item.id)) return { error: '装備中は売れません' }
  if (item.favorite) return { error: 'お気に入りは売れません' }
  await db.batch([
    db.prepare('DELETE FROM items WHERE id = ? AND user_id = ? AND favorite = 0').bind(item.id, userId),
    db.prepare('UPDATE players SET gold = gold + ?, updated_at = ? WHERE user_id = ?').bind(RARITY_SELL[item.rarity as Rarity], Date.now(), userId),
  ])
  return { player: await getPlayer(db, userId) }
}

// ---------- デイリーミッション ----------
async function dailyState(db: D1Database, userId: string) {
  const now = Date.now()
  const day = jstDayStart(now)
  await ensureDaily(db, userId, day)
  const [counts, row] = await db.batch([
    db
      .prepare(
        `SELECT COUNT(*) AS done,
                SUM(COALESCE(weight_user, weight) IN ('L', 'XL')) AS big,
                SUM(COALESCE(weight_user, weight, 'M') IN ('M', 'L', 'XL')) AS midPlus,
                SUM(done_at < ?) AS early,
                SUM(due_date IS NOT NULL AND due_date >= date(done_at / 1000 + 9 * 3600, 'unixepoch')) AS ontime,
                SUM(parent_id IS NOT NULL) AS split
           FROM tasks WHERE user_id = ? AND done_at >= ? AND xp_awarded > 0`,
      )
      .bind(day + EARLY_HOUR * 3600000, userId, day),
    db.prepare('SELECT battles, adds, doings, chests, claimed FROM daily WHERE user_id = ? AND day = ?').bind(userId, day),
  ])
  const c = counts.results[0] as any
  const d = row.results[0] as any
  const dc: DailyCounts = {
    done: c.done ?? 0,
    big: c.big ?? 0,
    midPlus: c.midPlus ?? 0,
    early: c.early ?? 0,
    ontime: c.ontime ?? 0,
    split: c.split ?? 0,
    battles: d.battles ?? 0,
    adds: d.adds ?? 0,
    doings: d.doings ?? 0,
    chests: d.chests ?? 0,
  }
  const claimed = (d.claimed as string).split(',').filter(Boolean)
  const missions = dailyMissions(day).map((m) => ({ ...m, ...missionProgress(m, dc, claimed) }))
  return { day, claimed, missions }
}

export async function getMissions(db: D1Database, userId: string) {
  const { missions } = await dailyState(db, userId)
  return { missions }
}

export async function claimMission(db: D1Database, userId: string, missionId: string) {
  const { day, claimed, missions } = await dailyState(db, userId)
  const m = missions.find((x) => x.id === missionId)
  if (!m) return { error: '今日のミッションではありません' }
  if (m.claimed) return { error: '受け取り済みです' }
  if (!m.done) return { error: 'まだ達成していません' }
  const p = await getPlayer(db, userId)
  const stmts: D1PreparedStatement[] = [
    db.prepare('UPDATE daily SET claimed = ? WHERE user_id = ? AND day = ?').bind([...claimed, m.id].join(','), userId, day),
    db.prepare('UPDATE players SET gold = gold + ?, updated_at = ? WHERE user_id = ?').bind(m.gold, Date.now(), userId),
  ]
  let item: Item | null = null
  if (m.chest && p.items.length < invMax(p)) {
    const ins = insertItem(db, userId, rollItem(seed(), p.stage))
    item = ins.item
    stmts.push(ins.stmt, ...itemActivity(db, userId, item))
  }
  await db.batch(stmts)
  return { item, gold: m.gold, player: await getPlayer(db, userId), missions: (await dailyState(db, userId)).missions }
}

/**
 * 達成済みのミッションをまとめて受け取る。受け取った数でボーナス (宝箱) も達成するなら、それも一緒に。
 * 集計 1 回・書き込み 1 回 (batch) で済ませ、ミッションの状態は手元で組み直す
 */
export async function claimAllMissions(db: D1Database, userId: string) {
  const [{ day, claimed, missions }, p] = await Promise.all([dailyState(db, userId), getPlayer(db, userId)])
  const take = missions.filter((m) => m.id !== DAILY_ALL.id && m.done && !m.claimed)
  const next = [...claimed, ...take.map((m) => m.id)]
  // ボーナスは「受け取ったミッションの数」で達成するので、今回の分を足して判定する
  const bonus = missions.find((m) => m.id === DAILY_ALL.id)
  if (bonus && !bonus.claimed && next.filter((id) => id !== DAILY_ALL.id).length >= bonus.goal) {
    take.push(bonus)
    next.push(bonus.id)
  }
  if (!take.length) return { error: '受け取れるミッションがありません' }
  const gold = take.reduce((a, m) => a + m.gold, 0)
  const stmts: D1PreparedStatement[] = [
    db.prepare('UPDATE daily SET claimed = ? WHERE user_id = ? AND day = ?').bind(next.join(','), userId, day),
    db.prepare('UPDATE players SET gold = gold + ?, updated_at = ? WHERE user_id = ?').bind(gold, Date.now(), userId),
  ]
  let item: Item | null = null
  if (take.some((m) => m.chest) && p.items.length < invMax(p)) {
    const ins = insertItem(db, userId, rollItem(seed(), p.stage))
    item = ins.item
    stmts.push(ins.stmt, ...itemActivity(db, userId, item))
  }
  await db.batch(stmts)
  const taken = next.filter((id) => id !== DAILY_ALL.id).length
  const after = missions.map((m) => {
    const x = { ...m, claimed: next.includes(m.id) }
    return m.id === DAILY_ALL.id ? { ...x, value: Math.min(taken, m.goal), done: taken >= m.goal } : x
  })
  return { item, gold, count: take.length, player: await getPlayer(db, userId), missions: after }
}

// ---------- 古いデータの整理 ----------
/** 完了から 7 日経ったタスクはボードに出さない (履歴としては残る) */
export const doneCutoff = () => Date.now() - DONE_KEEP_DAYS * 86400000

export async function purgeOldDone(db: D1Database) {
  const now = Date.now()
  const res = await db
    .prepare("DELETE FROM tasks WHERE status = 'done' AND COALESCE(done_at, updated_at) < ?")
    .bind(now - HISTORY_KEEP_DAYS * 86400000)
    .run()
  await db.batch([
    db.prepare('DELETE FROM activity WHERE created_at < ?').bind(now - ACTIVITY_KEEP_DAYS * 86400000),
    db.prepare('DELETE FROM notifications WHERE created_at < ?').bind(now - 30 * 86400000),
    db.prepare('DELETE FROM errors WHERE created_at < ?').bind(now - 30 * 86400000),
    db.prepare('DELETE FROM usage WHERE created_at < ?').bind(now - 90 * 86400000),
    // ターン制バトルの記録 (続きができるのは当日だけで十分)
    db.prepare('DELETE FROM turn_battles WHERE created_at < ?').bind(now - 2 * 86400000),
    // 時の迷宮: 踏破した記録 (実績に使う) は残し、終わらなかったものは 1 週間で消す
    db.prepare("DELETE FROM labyrinth_runs WHERE status <> 'cleared' AND created_at < ?").bind(now - 7 * 86400000),
    // 消えたタスクのコメントの既読
    db.prepare('DELETE FROM comment_reads WHERE task_id NOT IN (SELECT id FROM tasks)'),
  ])
  return res.meta.changes ?? 0
}

/** アプリ内通知を作る (自分宛てには作らない) */
export const notify = (db: D1Database, userId: string, actorId: string, kind: string, taskId: string | null, text: string) =>
  db
    .prepare('INSERT INTO notifications (user_id, actor_id, kind, task_id, text, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE ? <> ?')
    .bind(userId, actorId, kind, taskId, text, Date.now(), userId, actorId)

// ---------- AI によるタスクの重さ判定 ----------
const WEIGHT_PROMPT = `あなたは会社員のタスクの作業量を見積もる係です。各タスクを、完了までにかかる実際の作業量で 4 段階に分けてください。

XL (特大): 件名が「案件・プロジェクトの全体」を指すものだけ。めったに付けない (全体の 1 割未満)。
  会社や部署全体に関わる制度・規程の見直し、補助金・助成金の案件全体、事業計画・採用計画づくり、システムの導入・移管・移行・刷新など、
  完了まで数週間〜数か月かかり、多くの人・部署・社外とのやり取りがあるもの。
  例: 「全社就業規則見直し」「省力化補助金」「CDO事業計画」「弥生販売システム移管」「人事評価制度の刷新」「新卒採用計画」
  案件の中の 1 つの作業 (打ち合わせ・対応・提出・申請書の作成・準備・連絡など) は XL にしない。内容に応じて L か M にする。
  締切付きの申請や提出、イベントの準備も XL ではなく L。迷ったら L にする。
L (大): 半日〜数日。1 人でまとまった時間をかけて作る成果物や、大きめの準備・申請・提出。
  例: 「新人研修の資料作成」「取締役会の議案資料を作る」「四半期の売上分析レポート」「助成金申請（12/15〆）」「補助金の事務局対応と打ち合わせ」「店舗の消防計画を提出する」
M (中): 1〜2 時間。報告・見積書・議事録・打ち合わせの準備など、まとまった作業 1 つ。
  例: 「週次報告をまとめる」「見積書を作成する」「会議の議事録をまとめる」
S (小): 15 分以内。連絡・予約・登録・コピー・回覧・確認など、すぐ終わる作業。
  大きな案件の名前が入っていても、その作業自体が小さければ S。
  例: 「会議室を予約する」「補助金の申請書をコピーして回覧する」「弥生販売に得意先を1件登録する」

入力は「番号: タスク」の行です。JSON {"weights": ["S"|"M"|"L"|"XL", ...]} を入力と同じ順で返してください。`

/**
 * AI で作業量 (小・中・大・特大) を判定して保存する。失敗した分は 1 回だけやり直す。
 * それでも残ったものは、一覧を開いたときや毎晩の整理で判定し直す (sweepUnjudged)
 */
export async function classifyWeights(env: Env, tasks: { id: string; title: string }[]) {
  if (!tasks.length) return
  const left = await classifyOnce(env, tasks)
  if (left.length) await classifyOnce(env, left)
}

/** 1 回判定して、判定できなかったタスクを返す */
async function classifyOnce(env: Env, tasks: { id: string; title: string }[]) {
  try {
    const res: any = await env.AI.run('@cf/google/gemma-4-26b-a4b-it' as any, {
      messages: [
        { role: 'system', content: WEIGHT_PROMPT },
        { role: 'user', content: tasks.map((t, i) => `${i + 1}: ${t.title}`).join('\n') },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          type: 'object',
          properties: { weights: { type: 'array', items: { type: 'string', enum: ['S', 'M', 'L', 'XL'] } } },
          required: ['weights'],
        },
      },
      chat_template_kwargs: { enable_thinking: false },
      max_tokens: 300,
      temperature: 0,
    } as any)
    const text = res?.choices?.[0]?.message?.content ?? res?.response
    const data = typeof text === 'string' ? JSON.parse(text) : text
    const weights: string[] = data?.weights ?? []
    const ok = (i: number) => ['S', 'M', 'L', 'XL'].includes(weights[i])
    const stmts = tasks.flatMap((t, i) => (ok(i) ? [env.DB.prepare('UPDATE tasks SET weight = ? WHERE id = ? AND weight IS NULL').bind(weights[i], t.id)] : []))
    if (stmts.length) await env.DB.batch(stmts)
    return tasks.filter((_, i) => !ok(i))
  } catch (e) {
    // 判定できないあいだは「中」として XP を計算する (XP 計算側の既定値)
    console.error('weight classify failed', e)
    return tasks
  }
}

/** 同じ人の判定し直しは 5 分に 1 回まで (この Worker のインスタンスの中で) */
const lastSweep = new Map<string, number>()

/**
 * 判定が終わっていない未完了のタスク (追加から 1 分以上たったもの) を判定し直す。
 * userId を渡すとその人の分だけ (一覧を開いたとき)、渡さなければ全員分 (毎晩)
 */
export async function sweepUnjudged(env: Env, userId?: string) {
  const now = Date.now()
  if (userId) {
    if (now - (lastSweep.get(userId) ?? 0) < 5 * 60000) return 0
    lastSweep.set(userId, now)
  }
  const { results } = await env.DB.prepare(
    `SELECT id, title FROM tasks WHERE weight IS NULL AND status <> 'done' AND created_at < ? AND created_at > ? ${userId ? 'AND user_id = ?' : ''} ORDER BY created_at LIMIT ${userId ? 10 : 50}`,
  )
    .bind(now - 60000, now - 30 * 86400000, ...(userId ? [userId] : []))
    .all<{ id: string; title: string }>()
  // 一度に頼みすぎないよう 10 件ずつ
  for (let i = 0; i < results.length; i += 10) await classifyWeights(env, results.slice(i, i + 10))
  return results.length
}
