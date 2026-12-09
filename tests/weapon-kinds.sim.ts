// 武器の種類ごとの強さの比べ (手で実行する):
//   npx vitest run -c tests/balance.config.ts tests/weapon-kinds.sim.ts
// 同じキャラ・同じレア度で、武器だけを種類ごとに替えて、今のステージのボスへの勝率を比べる
import { it } from 'vitest'
import { BASE_JOBS, enemyForStage, rollItem, weaponKind, winRate, WEAPON_KINDS, type BattleStats, type Item, type WeaponKind } from '../shared/game'
import { JOB_MAP } from '../worker/jobs'

const player = (job: string, lv: number, stage: number, rarity: 'R' | 'SR' | 'SSR', weapon: Omit<Item, 'id'>): BattleStats => {
  const items = (['head', 'body', 'feet'] as const).map((slot, i) => ({ id: `g${i}`, ...rollItem(5000 + i, stage, rarity, slot), plus: 2 }) as Item)
  items.push({ id: 'w', ...weapon, effect: null, plus: 2 } as Item)
  const sp = (lv - 1) * 3
  return {
    stats: { atk: Math.floor(sp * 0.5), hp: Math.floor(sp * 0.4), crit: 0, heal: sp - Math.floor(sp * 0.5) - Math.floor(sp * 0.4) },
    skills: ['double', 'wall'],
    job: JOB_MAP[job] ?? BASE_JOBS[0],
    jobLevel: Math.min(30, lv),
    items,
    equipped: Object.fromEntries(items.map((i) => [i.slot, i.id])),
  }
}
/** 勝率 50% 以上で勝てる一番上のステージ */
function reach(p: BattleStats) {
  let last = 0
  for (let st = 1; st <= 120; st++) {
    const r = winRate(p, enemyForStage(st), 120)
    if (r < 0.5) return st - 1
    last = st
  }
  return last
}
it('武器の種類ごとの届くステージ', () => {
  for (const [job, lv, gearStage, rarity] of [['warrior', 10, 8, 'R'], ['warrior', 20, 15, 'SR'], ['mage', 30, 25, 'SSR'], ['knight', 45, 45, 'SSR']] as const) {
    const row: string[] = []
    for (const kind of Object.keys(WEAPON_KINDS) as WeaponKind[]) {
      let sum = 0
      let n = 0
      for (let s = 0; n < 4 && s < 4000; s++) {
        const w = rollItem(s, gearStage, rarity, 'weapon')
        if (weaponKind(w.name) !== kind) continue
        sum += reach(player(job, lv, gearStage, rarity, w))
        n++
      }
      row.push(`${WEAPON_KINDS[kind].label} ${n ? (sum / n).toFixed(1) : '-'}`)
    }
    console.log(`${job} Lv${lv} 装備ステージ${gearStage} ${rarity}: ${row.join(' / ')}`)
  }
}, 600000)
