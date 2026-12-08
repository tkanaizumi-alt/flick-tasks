// 時の迷宮 (どこまで登れるか) の測定 (手で実行する):
//   LAB_ME=<自分のキャラの JSON> npx vitest run -c tests/balance.config.ts tests/lab-endless.sim.ts
// 「どこまで行けるか」を、実際のキャラ (LAB_ME) と、初心者・中くらいのキャラで出す
import { it } from 'vitest'
import { readFileSync } from 'node:fs'
import { BASE_JOBS, effectiveStats, jobLevelInfo, rollItem, SKIN_MAP, SLOTS, type BattleStats, type Item, type PlayerState } from '../shared/game'
import { playOut } from '../shared/turn'
import { BOON_MAP, COMBOS, LAB_SKIP_HEAL, LAB_SLOTS, activeCombos, boonOffers, combosCompletedBy, combosInProgress, floorSeed, isBossFloor, labEnemy, labOptions, labStats, runMods, tagCounts } from '../shared/labyrinth'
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
let lastTop = 0
/** 手持ちでいちばん要らないカード (そろったコンボ・作りかけのコンボの部品でなく、少ない系統のもの) */
function worst(boons: string[]) {
  const keep = new Set([...activeCombos(boons), ...combosInProgress(boons)].flatMap((c) => c.pieces))
  const c = tagCounts(boons)
  let at = 0
  let low = Infinity
  boons.forEach((id, i) => {
    const v = (keep.has(id) ? 10 : 0) + c[BOON_MAP[id].tag]
    if (v < low) ((low = v), (at = i))
  })
  return { at, value: low }
}
/** コンボを狙う作戦: そろうカード → 作りかけの部品 → (作りかけが少なければ) 新しいコンボの部品 → 系統とレア度 */
function pickCombo(offers: string[], boons: string[]) {
  const done = offers.find((id) => combosCompletedBy(boons, id).length)
  if (done) return done
  const prog = combosInProgress(boons)
  const need = new Set(prog.flatMap((c) => c.pieces.filter((p) => !boons.includes(p))))
  const inProg = offers.find((id) => need.has(id))
  if (inProg) return inProg
  if (prog.length < 2) {
    const piece = offers.find((id) => COMBOS.some((c) => c.pieces.includes(id)))
    if (piece) return piece
  }
  const score = { epic: 3, rare: 2, common: 1 }
  const c = tagCounts(boons)
  return [...offers].sort((a, b) => score[BOON_MAP[b].rarity] + 3 * c[BOON_MAP[b].tag] - (score[BOON_MAP[a].rarity] + 3 * c[BOON_MAP[a].tag]))[0]
}
type Pick = 'combo' | 'synergy' | 'scatter' | 'random' | 'none' | 'blade' | 'guard' | 'blood' | 'life' | 'time'
function climb(p: BattleStats, tasks: number, seed: number, how: Pick = 'synergy') {
  const boons: string[] = []
  let hp = effectiveStats(labStats(p, boons, tasks)).hp
  let potions = 1
  for (let f = 1; f <= 80; f++) {
    const s = playOut(labStats(p, boons, tasks), labEnemy(p, seed, f), floorSeed(seed, f), undefined, labOptions(seed, f, boons, hp, potions))
    if (!s.win) {
      lastTop = Math.max(0, ...Object.values(tagCounts(boons)))
      if (process.env.LAB_DEBUG && f >= 15) console.log(`DBG|${f}|turns ${s.turns.length}|hp ${s.hp}|enemyHp ${s.enemyHp}/${s.enemy.hp}|atk ${s.enemy.atk}|maxHp ${s.maxHp}|${boons.join(',')}`)
      return f - 1
    }
    hp = s.hp
    potions = s.potions
    if (!isBossFloor(f)) {
      const offers = boonOffers(seed, f, boons)
      // レア度と、持っている系統 (シナジー) を見て選ぶ
      const score = { epic: 3, rare: 2, common: 1 }
      const c = tagCounts(boons)
      const id =
        how === 'combo'
          ? pickCombo(offers, boons)
          : how === 'random'
          ? offers[(seed + f) % offers.length]
          : how === 'scatter'
          ? [...offers].sort((a, b) => c[BOON_MAP[a].tag] - c[BOON_MAP[b].tag])[0]
          : ['blade', 'guard', 'blood', 'life', 'time'].includes(how)
          ? [...offers].sort((a, b) => Number(BOON_MAP[b].tag === how) * 10 + score[BOON_MAP[b].rarity] - (Number(BOON_MAP[a].tag === how) * 10 + score[BOON_MAP[a].rarity]))[0]
          : [...offers].sort((a, b) => score[BOON_MAP[b].rarity] + 3 * c[BOON_MAP[b].tag] - (score[BOON_MAP[a].rarity] + 3 * c[BOON_MAP[a].tag]))[0]
      let took = how !== 'none'
      if (took && boons.length >= LAB_SLOTS) {
        if (how === 'random') boons.splice((seed + f * 7) % boons.length, 1)
        else {
          // 入れ替えて良くなるときだけ (そろうコンボがある・作りかけの部品・多い系統)。だめなら取らずに回復
          const w = worst(boons)
          const gain = (combosCompletedBy(boons, id).length ? 20 : 0) + (combosInProgress(boons).some((c) => c.pieces.includes(id)) ? 10 : 0) + tagCounts(boons)[BOON_MAP[id].tag]
          if (gain > w.value) boons.splice(w.at, 1)
          else took = false
        }
      }
      if (took) boons.push(id)
      const max = effectiveStats(labStats(p, boons, tasks)).hp
      if (took) {
        hp = Math.min(max, hp + Math.round(max * (BOON_MAP[id].healNow ?? 0)))
        potions += BOON_MAP[id].potions ?? 0
      } else if (how !== 'none') hp = Math.min(max, hp + Math.round(max * LAB_SKIP_HEAL))
    }
    // 次の階へ: 巻き戻し
    const max = effectiveStats(labStats(p, boons, tasks)).hp
    hp = Math.min(max, hp + Math.round(max * runMods(boons).rewind))
  }
  return 80
}
it('どこまで登れるか', () => {
  const builds: [string, BattleStats][] = [
    ['初心者 (Lv15・ステージ7くらい)', sample('warrior', 15, 7, 'R')],
    ['中くらい (Lv25・ステージ15くらい)', sample('knight', 25, 15, 'SR')],
    ['アサシン (Lv35)', sample('assassin', 35, 25, 'SR')],
    ['大魔導師 (Lv45)', sample('sorcerer', 45, 35, 'SR')],
    ['僧侶 (Lv20)', sample('cleric', 20, 10, 'R')],
  ]
  if (process.env.LAB_ME) builds.push(['あなた (本番のキャラ)', fromRows(JSON.parse(readFileSync(process.env.LAB_ME, 'utf8')))])
  const only = process.env.LAB_ONLY
  if (process.env.LAB_SPLIT) {
    for (const [name, p] of builds) {
      if (only && !name.includes(only)) continue
      const rows: { f: number; top: number }[] = []
      for (let i = 0; i < 120; i++) {
        const f = climb(p, 3, 7919 * (i + 1), 'random')
        rows.push({ f, top: lastTop })
      }
      const avg = (xs: number[]) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-')
      const by = (lo: number, hi: number) => rows.filter((r) => r.top >= lo && r.top < hi).map((r) => r.f)
      console.log(`SPLIT|${name}|一番そろった系統 3枚以下: ${avg(by(0, 4))}階 (${by(0, 4).length}回) / 4〜5枚: ${avg(by(4, 6))}階 (${by(4, 6).length}回) / 6枚以上: ${avg(by(6, 99))}階 (${by(6, 99).length}回)`)
    }
    return
  }
  for (const [name, p] of builds) {
    if (only && !name.includes(only)) continue
    const cells: string[] = []
    for (const how of (process.env.LAB_HOW ?? 'synergy,random,none').split(',') as Pick[]) {
      const got = Array.from({ length: 50 }, (_, i) => climb(p, 3, 7919 * (i + 1), how)).sort((a, b) => a - b)
      cells.push(`${how} 平均${(got.reduce((x, y) => x + y, 0) / got.length).toFixed(1)}・中央${got[25]}・下位1割${got[5]}・上位1割${got[44]}`)
    }
    console.log(`LAB|${name}|${cells.join(' / ')}`)
  }
}, 1_200_000)
