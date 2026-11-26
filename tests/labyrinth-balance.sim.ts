// 時の迷宮のバランス測定 (手で実行する): npx vitest run -c tests/balance.config.ts tests/labyrinth-balance.sim.ts
// 「オートで勝率 50% 前後のステージ」にいるキャラで、その日のタスク数ごとの踏破率を出す
import { it } from 'vitest'
import { effectiveStats, enemyForStage, rollItem, winRate, type BattleStats, type Item, type JobDef } from '../shared/game'
import { playOut } from '../shared/turn'
import { BOON_MAP, boonOffers, floorSeed, labEnemy, labOptions, labStats, LAB_FLOORS } from '../shared/labyrinth'
import { JOB_MAP } from '../worker/jobs'

const gear = (stage: number) => {
  const items = (['head', 'body', 'feet', 'weapon'] as const).map((slot, i) => ({ id: `g${i}`, ...rollItem(3000 + i, stage, 'SR', slot), plus: 2 }) as Item)
  return { items, equipped: Object.fromEntries(items.map((i) => [i.slot, i.id])) }
}
const build = (job: JobDef, level: number, stage: number): BattleStats => {
  const sp = (level - 1) * 3
  return { stats: { atk: Math.floor(sp * 0.5), hp: Math.floor(sp * 0.35), crit: Math.floor(sp * 0.15), heal: 0 }, skills: ['double', 'wall'], job, jobLevel: Math.min(30, level), ...gear(stage) }
}
/** 1 回の挑戦。pick: 'best' はレア度の高いカード、'random' は適当 */
function run(p: BattleStats, stage: number, tasks: number, seed: number, pick: 'best' | 'random') {
  const boons: string[] = []
  let hp = effectiveStats(labStats(p, boons, tasks)).hp
  let potions = 1
  for (let f = 1; f <= LAB_FLOORS; f++) {
    const s = playOut(labStats(p, boons, tasks), labEnemy(p, stage, seed, f), floorSeed(seed, f), undefined, labOptions(seed, f, boons, hp, potions))
    if (!s.win) return f - 1
    hp = s.hp
    potions = s.potions
    if (f < LAB_FLOORS) {
      const offers = boonOffers(seed, f, boons)
      const order = { epic: 0, rare: 1, common: 2 }
      const id = pick === 'best' ? [...offers].sort((a, b) => order[BOON_MAP[a].rarity] - order[BOON_MAP[b].rarity])[0] : offers[seed % 3]
      boons.push(id)
      const max = effectiveStats(labStats(p, boons, tasks)).hp
      hp = Math.min(max, hp + Math.round(max * (BOON_MAP[id].healNow ?? 0)))
      potions += BOON_MAP[id].potions ?? 0
    }
  }
  return LAB_FLOORS
}
it('踏破率', () => {
  const rows: string[] = []
  for (const [lv, jobId] of [[15, 'warrior'], [25, 'knight'], [32, 'assassin'], [45, 'samurai'], [60, 'sorcerer'], [40, 'cleric']] as [number, string][]) {
    const job = JOB_MAP[jobId]
    let st = 1
    while (st < 100 && winRate(build(job, lv, st), enemyForStage(st), 30) >= 0.5) st++
    for (const pick of ['best', 'random'] as const) {
      const cells: string[] = []
      for (const tasks of [0, 3, 6, 10]) {
        const floors = [0, 0, 0, 0]
        for (let i = 0; i < 120; i++) floors[run(build(job, lv, st), st, tasks, 7919 * (i + 1) + lv, pick)]++
        cells.push(`${tasks}件 踏破${Math.round((floors[3] / 120) * 100)}% (1F負け${Math.round((floors[0] / 120) * 100)}%)`)
      }
      rows.push(`Lv${lv} ${job.name} st${st} ${pick}: ${cells.join(' / ')}`)
    }
  }
  console.log(rows.join('\n'))
}, 600000)
