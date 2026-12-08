// 時の迷宮 (どこまで登れるか) の測定 (手で実行する):
//   LAB_ME=<自分のキャラの JSON> npx vitest run -c tests/balance.config.ts tests/lab-endless.sim.ts
// 「どこまで行けるか」を、実際のキャラ (LAB_ME) と、初心者・中くらいのキャラで出す
import { it } from 'vitest'
import { readFileSync } from 'node:fs'
import { BASE_JOBS, effectiveStats, jobLevelInfo, rollItem, SKIN_MAP, SLOTS, type BattleStats, type Item, type PlayerState } from '../shared/game'
import { playOut } from '../shared/turn'
import { BOON_MAP, boonOffers, floorSeed, isBossFloor, labEnemy, labOptions, labStats } from '../shared/labyrinth'
import { JOB_MAP } from '../worker/jobs'
import { bonusOf } from '../worker/secrets'

const SLOT_COL: Record<string, string> = { head: 'eq_head', body: 'eq_body', feet: 'eq_feet', weapon: 'eq_weapon' }
/** 本番の行 (players・skills・items・jobs) から戦いの強さを作る (getPlayer と同じ) */
function fromRows(d: { player: any; skills: string[]; items: any[]; jobs: { job_id: string; xp: number }[] }): BattleStats {
  const r = d.player
  const equipped: PlayerState['equipped'] = {}
  for (const s of SLOTS) if (r[SLOT_COL[s.key]]) equipped[s.key] = r[SLOT_COL[s.key]]
  const items = d.items.map((x) => ({ id: x.id, slot: x.slot, name: x.name, icon: x.icon, rarity: x.rarity, atk: x.atk, hp: x.hp, crit: x.crit, heal: x.heal, effect: x.effect ?? null, plus: x.plus ?? 0 }) as Item)
  const xp = d.jobs.find((j) => j.job_id === r.job)?.xp ?? 0
  const b = bonusOf(d.skills)
  const e = r.skin ? SKIN_MAP[r.skin]?.effect : undefined
  const bonus = e ? { ...b, atk: b.atk * (1 + (e.atk ?? 0)), hp: b.hp * (1 + (e.hp ?? 0)), crit: b.crit + (e.crit ?? 0) } : b
  return { stats: { atk: r.stat_atk, hp: r.stat_hp, crit: r.stat_crit, heal: r.stat_heal }, skills: d.skills, items, equipped, job: JOB_MAP[r.job], jobLevel: jobLevelInfo(xp).level, bonus }
}
const sample = (job: string, lv: number, stage: number, rarity: 'R' | 'SR'): BattleStats => {
  const items = (['head', 'body', 'feet', 'weapon'] as const).map((slot, i) => ({ id: `g${i}`, ...rollItem(5000 + i, stage, rarity, slot), plus: 2 }) as Item)
  const sp = (lv - 1) * 3
  return { stats: { atk: Math.floor(sp * 0.5), hp: Math.floor(sp * 0.4), crit: 0, heal: sp - Math.floor(sp * 0.5) - Math.floor(sp * 0.4) }, skills: ['double', 'wall'], job: JOB_MAP[job] ?? BASE_JOBS[0], jobLevel: Math.min(30, lv), items, equipped: Object.fromEntries(items.map((i) => [i.slot, i.id])) }
}
/** 1 回登る。力尽きる前に突破した階の数 */
function climb(p: BattleStats, tasks: number, seed: number) {
  const boons: string[] = []
  let hp = effectiveStats(labStats(p, boons, tasks)).hp
  let potions = 1
  for (let f = 1; f <= 80; f++) {
    const s = playOut(labStats(p, boons, tasks), labEnemy(seed, f), floorSeed(seed, f), undefined, labOptions(seed, f, boons, hp, potions))
    if (!s.win) return f - 1
    hp = s.hp
    potions = s.potions
    if (!isBossFloor(f)) {
      const offers = boonOffers(seed, f, boons)
      const order = { epic: 0, rare: 1, common: 2 }
      const id = [...offers].sort((a, b) => order[BOON_MAP[a].rarity] - order[BOON_MAP[b].rarity])[0]
      boons.push(id)
      const max = effectiveStats(labStats(p, boons, tasks)).hp
      hp = Math.min(max, hp + Math.round(max * (BOON_MAP[id].healNow ?? 0)))
      potions += BOON_MAP[id].potions ?? 0
    }
  }
  return 80
}
it('どこまで登れるか', () => {
  const builds: [string, BattleStats][] = [
    ['初心者 (Lv15・ステージ7くらい)', sample('warrior', 15, 7, 'R')],
    ['中くらい (Lv25・ステージ15くらい)', sample('knight', 25, 15, 'SR')],
  ]
  if (process.env.LAB_ME) builds.push(['あなた (本番のキャラ)', fromRows(JSON.parse(readFileSync(process.env.LAB_ME, 'utf8')))])
  for (const [name, p] of builds) {
    for (const tasks of [0, 3, 6]) {
      const got = Array.from({ length: 60 }, (_, i) => climb(p, tasks, 7919 * (i + 1))).sort((a, b) => a - b)
      const avg = got.reduce((a, b) => a + b, 0) / got.length
      console.log(`LAB|${name}|タスク${tasks}件|平均 ${avg.toFixed(1)}階|中央 ${got[30]}階|最低 ${got[0]}・最高 ${got[59]}`)
    }
  }
}, 1_200_000)
