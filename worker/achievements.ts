import { ACHIEVEMENTS, achieved, bestStreakOf, streakOf, type AchievementDef, type AchievementStats } from '../shared/achievements'
import { jobLevelInfo, jstDayStart, jstToday, levelInfo, setBonus } from '../shared/game'
import { codexOf } from '../shared/collection'
import { EVENT_GOAL, activeEvent } from '../shared/extras'
import { SECRET_JOBS, unlockedJobs } from './jobs'

const DAY = 86400000
const JST = 9 * 3600000
/** JST の通し日番号 (完了した日の比較用) */
export const jstDayNo = (t: number) => Math.floor((t + JST) / DAY)

/** 完了した日 (JST の通し日番号) の一覧 */
export async function doneDays(db: D1Database, userId: string) {
  const { results } = await db
    .prepare(`SELECT DISTINCT CAST((done_at + ${JST}) / ${DAY} AS INTEGER) AS d FROM tasks WHERE user_id = ? AND xp_awarded > 0 AND done_at IS NOT NULL`)
    .bind(userId)
    .all<{ d: number }>()
  return results.map((r) => r.d)
}

/** 全員分の 今の連続日数 (みんなの画面用) */
export async function streaks(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT user_id, CAST((done_at + ${JST}) / ${DAY} AS INTEGER) AS d FROM tasks
        WHERE xp_awarded > 0 AND done_at >= ? GROUP BY user_id, d`,
    )
    .bind(Date.now() - 400 * DAY)
    .all<{ user_id: string; d: number }>()
  const byUser = new Map<string, number[]>()
  for (const r of results) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r.d])
  const today = jstDayNo(Date.now())
  return new Map([...byUser].map(([u, days]) => [u, streakOf(days, today)]))
}

export async function achievementStats(db: D1Database, userId: string): Promise<AchievementStats> {
  const [agg, helps, player, ssr, maxDay, misc, jobRows, codexRows, gearRows, skinRows, achRows] = await db.batch([
    db
      .prepare(
        `SELECT COUNT(*) AS done,
                SUM(COALESCE(weight_user, weight) IN ('L', 'XL')) AS big,
                SUM(COALESCE(weight_user, weight) = 'XL') AS xl,
                SUM(requested_by IS NOT NULL) AS requests,
                SUM(parent_id IS NOT NULL) AS split,
                SUM(((done_at + ${JST}) % ${DAY}) < ${10 * 3600000}) AS early,
                SUM(((done_at + ${JST}) % ${DAY}) >= ${22 * 3600000} OR ((done_at + ${JST}) % ${DAY}) < ${4 * 3600000}) AS night,
                SUM(((CAST((done_at + ${JST}) / ${DAY} AS INTEGER) + 4) % 7) IN (0, 6)) AS weekend,
                SUM(due_date IS NOT NULL AND due_date >= date((done_at + ${JST}) / 1000, 'unixepoch')) AS ontime
           FROM tasks WHERE user_id = ? AND status = 'done' AND xp_awarded > 0`,
      )
      .bind(userId),
    // 手伝い (進める) と、困っている人へのコメント (rescue) は分けて数える
    db.prepare("SELECT SUM(kind <> 'rescue') AS n, SUM(kind = 'rescue') AS rescues FROM helps WHERE user_id = ?").bind(userId),
    db.prepare('SELECT xp, stage, gold, ten_pulls, hundred_pulls FROM players WHERE user_id = ?').bind(userId),
    db.prepare("SELECT SUM(rarity IN ('SSR', 'UR')) AS n, SUM(rarity = 'UR') AS ur, MAX(plus) AS plus FROM items WHERE user_id = ?").bind(userId),
    db
      .prepare(`SELECT MAX(n) AS n FROM (SELECT COUNT(*) AS n FROM tasks WHERE user_id = ? AND status = 'done' AND xp_awarded > 0 GROUP BY CAST((done_at + ${JST}) / ${DAY} AS INTEGER))`)
      .bind(userId),
    db.prepare(
      `SELECT (SELECT COUNT(*) FROM comments WHERE user_id = ?1) AS comments, (SELECT COUNT(*) FROM reactions WHERE user_id = ?1) AS reactions,
              (SELECT COUNT(*) FROM owned_skins WHERE user_id = ?1) AS skins,
              (SELECT COUNT(*) FROM player_skills WHERE user_id = ?1 AND substr(skill_id, 1, 2) = 'x_') AS secrets,
              (SELECT COUNT(*) FROM daily WHERE user_id = ?1 AND (',' || claimed || ',') LIKE '%,all,%') AS bonusDays,
              (SELECT COALESCE(SUM(chests), 0) FROM daily WHERE user_id = ?1) AS chests,
              (SELECT COALESCE(MAX(level), 1) FROM pet_levels WHERE user_id = ?1) AS petMax,
              (SELECT COUNT(*) FROM coop_claims WHERE user_id = ?1) AS coops,
              (SELECT lab_best FROM players WHERE user_id = ?1) AS labBest`,
    ).bind(userId),
    db.prepare('SELECT job_id, xp FROM player_jobs WHERE user_id = ?').bind(userId),
    db.prepare('SELECT name FROM codex WHERE user_id = ?').bind(userId),
    // 身につけている装備 (セット効果)
    db
      .prepare(
        'SELECT i.name FROM items i JOIN players p ON p.user_id = i.user_id WHERE i.user_id = ? AND i.id IN (p.eq_head, p.eq_body, p.eq_feet, p.eq_weapon)',
      )
      .bind(userId),
    db.prepare('SELECT skin_id FROM owned_skins WHERE user_id = ?').bind(userId),
    db.prepare('SELECT achievement_id FROM player_achievements WHERE user_id = ?').bind(userId),
  ])
  const a = agg.results[0] as any
  const p = (player.results[0] as any) ?? { xp: 0, stage: 1 }
  const days = await doneDays(db, userId)
  const m = (misc.results[0] as any) ?? {}
  const levels = Object.fromEntries((jobRows.results as any[]).map((j) => [j.job_id, jobLevelInfo(j.xp).level]))
  const opened = new Set(unlockedJobs(levels).map((j) => j.id))
  const codex = codexOf({
    names: (codexRows.results as any[]).map((r) => r.name),
    stage: p.stage ?? 1,
    level: levelInfo(p.xp ?? 0).level,
    ownedSkins: (skinRows.results as any[]).map((r) => r.skin_id),
    achieved: (achRows.results as any[]).map((r) => r.achievement_id),
  })
  return {
    done: a.done ?? 0,
    streak: streakOf(days, jstDayNo(Date.now())),
    bestStreak: bestStreakOf(days),
    big: a.big ?? 0,
    xl: a.xl ?? 0,
    helps: (helps.results[0] as any)?.n ?? 0,
    requests: a.requests ?? 0,
    split: a.split ?? 0,
    early: a.early ?? 0,
    cleared: Math.max(0, (p.stage ?? 1) - 1),
    level: levelInfo(p.xp ?? 0).level,
    ssr: (ssr.results[0] as any).n ?? 0,
    days: days.length,
    night: a.night ?? 0,
    weekend: a.weekend ?? 0,
    maxDay: (maxDay.results[0] as any)?.n ?? 0,
    ur: (ssr.results[0] as any).ur ?? 0,
    comments: (misc.results[0] as any)?.comments ?? 0,
    reactions: (misc.results[0] as any)?.reactions ?? 0,
    paidSkins: m.skins ?? 0,
    secretJobs: SECRET_JOBS.filter((j) => opened.has(j.id)).length,
    hero: opened.has('hero') ? 1 : 0,
    secretSkills: m.secrets ?? 0,
    maxPlus: (ssr.results[0] as any)?.plus ?? 0,
    gold: p.gold ?? 0,
    bonusDays: m.bonusDays ?? 0,
    chests: m.chests ?? 0,
    tenPulls: p.ten_pulls ?? 0,
    hundredPulls: p.hundred_pulls ?? 0,
    ontime: a.ontime ?? 0,
    rescues: (helps.results[0] as any)?.rescues ?? 0,
    codex: codex.pct,
    sets: setBonus(gearRows.results as any[]).count,
    petMax: m.petMax ?? 1,
    coops: m.coops ?? 0,
    labBest: m.labBest ?? 0,
  }
}

/** 条件を満たした実績を記録し、今回新しく取れたものを返す */
export async function syncAchievements(db: D1Database, userId: string): Promise<{ stats: AchievementStats; fresh: AchievementDef[] }> {
  const stats = await achievementStats(db, userId)
  const { results } = await db.prepare('SELECT achievement_id FROM player_achievements WHERE user_id = ?').bind(userId).all<{ achievement_id: string }>()
  const have = new Set(results.map((r) => r.achievement_id))
  const fresh = ACHIEVEMENTS.filter((a) => !have.has(a.id) && achieved(a, stats))
  // 開催中の季節イベント: 期間中に規定数を完了したら限定スキン (実績と同じ表に記録)
  const ev = await eventProgress(db, userId)
  if (ev && !have.has(ev.key) && ev.done >= EVENT_GOAL) {
    fresh.push({ id: ev.key, name: `${ev.name}の限定スキン「${ev.skin.name}」`, icon: ev.skin.emoji, desc: `${ev.name}で${EVENT_GOAL}件完了`, stat: 'done', goal: 0 })
  }
  if (fresh.length) {
    const now = Date.now()
    await db.batch(
      fresh.map((a) => db.prepare('INSERT OR IGNORE INTO player_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)').bind(userId, a.id, now)),
    )
  }
  return { stats, fresh }
}


/** 開催中の季節イベントと、期間中に完了した数 */
export async function eventProgress(db: D1Database, userId: string) {
  const ev = activeEvent(jstToday())
  if (!ev) return null
  const start = jstDayStart(Date.parse(`${ev.start}T00:00:00+09:00`))
  const end = jstDayStart(Date.parse(`${ev.end}T00:00:00+09:00`)) + DAY
  const r = await db
    .prepare("SELECT COUNT(*) AS n FROM tasks WHERE user_id = ? AND status = 'done' AND xp_awarded > 0 AND done_at >= ? AND done_at < ?")
    .bind(userId, start, end)
    .first<{ n: number }>()
  const got = await db.prepare('SELECT 1 FROM player_achievements WHERE user_id = ? AND achievement_id = ?').bind(userId, ev.key).first()
  return { ...ev, done: r?.n ?? 0, got: !!got }
}
