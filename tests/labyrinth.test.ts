import { describe, expect, it } from 'vitest'
import { BASE_JOBS, effectiveStats, type BattleStats } from '../shared/game'
import { turnBattle } from '../shared/turn'
import { BOONS, BOON_MAP, LAB_BOSS, boonOffers, floorSeed, labChest, labEnemy, labFoe, labOptions, labStats, labTaskHp, runMods, TIME_GEAR } from '../shared/labyrinth'

const p: BattleStats = { stats: { atk: 20, hp: 20, crit: 5, heal: 2 }, skills: [], job: BASE_JOBS[0], jobLevel: 10 }

describe('時の迷宮', () => {
  it('その日のタスクの数だけ体力が増える (上限あり)', () => {
    const base = effectiveStats(labStats(p, [], 0)).hp
    expect(effectiveStats(labStats(p, [], 4)).hp).toBeGreaterThan(base)
    expect(labTaskHp(4)).toBeCloseTo(0.2)
    expect(labTaskHp(50)).toBe(labTaskHp(12))
  })
  it('強化カード: 3 枚とも違い、重ねられないカードは持っていたら出ない。同じ seed なら同じ', () => {
    for (let seed = 1; seed < 200; seed++) {
      const o = boonOffers(seed, 1, [])
      expect(new Set(o).size).toBe(3)
      expect(boonOffers(seed, 1, [])).toEqual(o)
      const owned = BOONS.filter((b) => !b.stack).map((b) => b.id)
      for (const id of boonOffers(seed, 2, owned)) expect(BOON_MAP[id].stack).toBe(true)
    }
  })
  it('強化カードの効き目: 攻撃・体力・効果がキャラに足される', () => {
    const s0 = effectiveStats(labStats(p, [], 0))
    const s1 = effectiveStats(labStats(p, ['might', 'vigor'], 0))
    expect(s1.atk).toBeGreaterThan(s0.atk)
    expect(s1.hp).toBeGreaterThan(s0.hp)
    expect(labStats(p, ['vamp'], 0).bonus?.effects).toContain('lifesteal')
    expect(runMods(['iron', 'iron', 'iron', 'iron', 'iron', 'iron']).guard).toBe(0.6)
  })
  it('敵: 1・2 階は日替わりで別の敵、3 階はボス。キャラの強さに合わせて強くなる', () => {
    for (let seed = 1; seed < 50; seed++) {
      expect(labFoe(seed, 1).id).not.toBe(labFoe(seed, 2).id)
      expect(labFoe(seed, 3)).toBe(LAB_BOSS)
    }
    const weak = labEnemy(p, 10, 5, 3)
    const strong = labEnemy({ ...p, stats: { atk: 80, hp: 80, crit: 5, heal: 2 } }, 10, 5, 3)
    expect(strong.hp).toBeGreaterThan(weak.hp)
    expect(strong.atk).toBeGreaterThan(weak.atk)
    expect(labEnemy(p, 10, 5, 3).hp).toBeGreaterThan(labEnemy(p, 10, 5, 1).hp)
  })
  it('体力・回復薬は持ち越し、時の砂は強攻撃を防ぐ', () => {
    const e = labEnemy(p, 10, 9, 2)
    const opts = labOptions(9, 2, ['sand'], 10, 0)
    const s = turnBattle(labStats(p, ['sand'], 0), e, floorSeed(9, 2), [], opts)
    expect(s.hp).toBe(10)
    expect(s.potions).toBe(0)
    expect(s.shields).toBe(1)
    // 強攻撃のターンまで守り続けると、時の砂が使われる
    let st = s
    const acts: string[] = []
    for (let i = 0; i < 12 && !st.done && st.shields > 0; i++) {
      acts.push('guard')
      st = turnBattle(labStats(p, ['sand'], 0), e, floorSeed(9, 2), acts, { ...opts, hp: 9999 })
    }
    if (st.turns.some((t) => t.enemyMove === 'heavy')) expect(st.turns.find((t) => t.enemyMove === 'heavy')?.blocked).toBe(true)
  })
  it('踏破の宝箱: 部位の違う時の装備 3 つ (SR 以上)。同じ seed なら同じ', () => {
    const c = labChest(123, 20)
    expect(c).toHaveLength(3)
    expect(new Set(c.map((i) => i.slot)).size).toBe(3)
    for (const it of c) {
      expect(TIME_GEAR[it.slot]).toBe(it.name)
      expect(['SR', 'SSR', 'UR']).toContain(it.rarity)
    }
    expect(labChest(123, 20)).toEqual(c)
  })
})
