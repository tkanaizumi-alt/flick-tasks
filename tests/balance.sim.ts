// 職業バランスの測定 (手で実行する): npm run sim:jobs
// Lv ごとに、職業ごとに一番合う SP の振り方で「勝率 50% で勝てる一番先のステージ」と、腕試しの勝率を出す
import { it } from 'vitest'
import { BASE_JOBS, duelRate, enemyForStage, rollItem, winRate, type BattleStats, type Item, type JobDef } from '../shared/game'
import { ADVANCED_JOBS, JOB_STARS, SECRET_JOBS } from '../worker/jobs'

/** SP の振り方 (攻撃・体力・会心・回復の割合) */
const PLANS: Record<string, [number, number, number, number]> = {
  攻撃: [1, 0, 0, 0],
  攻体: [0.5, 0.5, 0, 0],
  攻会: [0.6, 0.2, 0.2, 0],
  体回: [0.3, 0.4, 0, 0.3],
  均等: [0.25, 0.25, 0.25, 0.25],
  体力: [0.2, 0.8, 0, 0],
}
const alloc = (sp: number, p: [number, number, number, number]) => {
  const v = p.map((x) => Math.floor(sp * x))
  v[0] += sp - v.reduce((a, b) => a + b, 0)
  return { atk: v[0], hp: v[1], crit: v[2], heal: v[3] }
}
/** そのステージ相当の R 装備 4 部位 (決まった乱数) */
const gearFor = (stage: number) => {
  const items = (['head', 'body', 'feet', 'weapon'] as const).map((slot, i) => ({ id: `g${i}`, ...rollItem(1000 + i, stage, 'R', slot), plus: 0 }) as Item)
  return { items, equipped: Object.fromEntries(items.map((i) => [i.slot, i.id])) }
}
const build = (job: JobDef, level: number, plan: keyof typeof PLANS, stage: number): BattleStats => ({
  stats: alloc((level - 1) * 3, PLANS[plan]),
  skills: [],
  job,
  jobLevel: Math.min(30, Math.max(1, Math.floor(level / 2))),
  ...gearFor(stage),
})
/**
 * 細かい強さ: 勝てる一番先のステージ + 次のステージの勝率 (0〜0.5 を 0〜1 に広げる)。
 * 同じステージまで勝てる職業どうしも、次のステージでの粘り強さで差が付く
 */
const fineReach = (job: JobDef, level: number) => {
  let best = 0
  for (const plan of Object.keys(PLANS) as (keyof typeof PLANS)[]) {
    let s = 1
    let w = 1
    while (s < 60 && (w = winRate(build(job, level, plan, s), enemyForStage(s), 40)) >= 0.5) s++
    best = Math.max(best, s - 1 + w * 2)
  }
  return best
}
/**
 * ☆の決め方: Lv5〜30 の細かい強さの合計で並べ、上の 2 つを ☆5、残りを ☆1〜4.5 の 8 段階に同じ数ずつ分ける
 */
export const starsByRank = (scores: { id: string; score: number }[]) => {
  const sorted = [...scores].sort((x, y) => x.score - y.score)
  const rest = sorted.length - 2
  return Object.fromEntries(sorted.map((j, i) => [j.id, i >= rest ? 5 : 1 + Math.floor((i * 8) / rest) / 2]))
}

/** 勝率 50% 以上で勝てる一番先のステージ (その職業に一番合う振り方で) */
const reach = (job: JobDef, level: number, only?: keyof typeof PLANS) => {
  let best = 0
  let bestPlan = ''
  for (const plan of (only ? [only] : Object.keys(PLANS)) as (keyof typeof PLANS)[]) {
    let s = 1
    while (s < 60 && winRate(build(job, level, plan, s), enemyForStage(s), 40) >= 0.5) s++
    if (s - 1 > best) {
      best = s - 1
      bestPlan = plan
    }
  }
  return { best, plan: bestPlan }
}

it('職業の☆', () => {
  const jobs = [...BASE_JOBS, ...ADVANCED_JOBS, ...SECRET_JOBS]
  const levels = [5, 10, 15, 20, 30]
  const scores = jobs.map((j) => ({ id: j.id, name: j.name, score: levels.reduce((a, l) => a + fineReach(j, l), 0) }))
  const stars = starsByRank(scores)
  console.log('\n■ ☆の目安 (弱い順。worker/jobs.ts の JOB_STARS と違えば !)')
  for (const j of [...scores].sort((x, y) => x.score - y.score)) {
    console.log(j.name.padEnd(8, '　') + j.score.toFixed(2).padStart(7) + '  ☆' + stars[j.id] + (JOB_STARS[j.id] === stars[j.id] ? '' : `  ! 今は☆${JOB_STARS[j.id]}`))
  }
}, 600_000)

it('職業ごとの強さ', () => {
  const jobs = [...BASE_JOBS, ...ADVANCED_JOBS, ...SECRET_JOBS]
  const levels = [5, 10, 15, 20, 30]
  console.log('\n■ 勝てるステージ (Lv ごと、一番合う振り方)')
  console.log('職業'.padEnd(8) + levels.map((l) => `Lv${l}`.padStart(12)).join(''))
  for (const j of jobs) {
    console.log(j.name.padEnd(8, '　') + levels.map((l) => {
      const r = reach(j, l)
      return `${r.best}(${r.plan})`.padStart(12)
    }).join(''))
  }
  console.log('\n■ 勝てるステージ (攻撃と体力に半分ずつ振ったとき)')
  for (const j of jobs) console.log(j.name.padEnd(8, '　') + levels.map((l) => String(reach(j, l, '攻体').best).padStart(12)).join(''))
  console.log('\n■ 腕試し (Lv15、それぞれ一番合う振り方、行の職業が勝つ割合 %)')
  const base = BASE_JOBS
  const at = (j: JobDef) => build(j, 15, reach(j, 15).plan as keyof typeof PLANS, 8)
  console.log('        ' + base.map((b) => b.name.padStart(6, '　')).join(''))
  for (const a of base) console.log(a.name.padEnd(6, '　') + base.map((b) => String(Math.round(duelRate(at(a), at(b), 60) * 100)).padStart(7)).join(''))
  console.log('\n■ 腕試し (Lv25、上位職と複合職、行の職業が勝つ割合 %)')
  const high = [...ADVANCED_JOBS, ...SECRET_JOBS]
  const at25 = (j: JobDef) => build(j, 25, reach(j, 25).plan as keyof typeof PLANS, 15)
  const builds = new Map(high.map((j) => [j.id, at25(j)]))
  console.log('          ' + high.map((b) => b.name.slice(0, 3).padStart(5, '　')).join(''))
  for (const a of high) console.log(a.name.padEnd(5, '　') + high.map((b) => String(Math.round(duelRate(builds.get(a.id)!, builds.get(b.id)!, 40) * 100)).padStart(6)).join(''))
}, 600_000)
