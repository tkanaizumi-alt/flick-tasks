import { describe, expect, it } from 'vitest'
import { BASE_JOBS, effectiveStats, type BattleStats } from '../shared/game'
import { turnBattle } from '../shared/turn'
import { BOONS, BOON_MAP, LAB_BOSSES, boonOffers, floorSeed, isBossFloor, labChest, labEnemy, labFoe, labOptions, labStats, labTaskHp, runMods, TIME_GEAR } from '../shared/labyrinth'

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
    expect(runMods(['iron', 'iron', 'iron', 'iron', 'iron', 'iron']).guard).toBe(0.5)
  })
  it('敵: 5 階ごとにボス、ほかは日替わりの敵 (同じ敵は続かない)。上の階ほど強く、挑む人の強さに合わせる', () => {
    const strong = { ...p, stats: { atk: 80, hp: 80, crit: 5, heal: 2 } }
    expect(labEnemy(strong, 7, 3).hp).toBeGreaterThan(labEnemy(p, 7, 3).hp)
    expect(labEnemy(strong, 7, 3).atk).toBeGreaterThan(labEnemy(p, 7, 3).atk)
    for (let seed = 1; seed < 50; seed++) {
      for (let f = 2; f < 30; f++) if (!isBossFloor(f) && !isBossFloor(f - 1)) expect(labFoe(seed, f).id).not.toBe(labFoe(seed, f - 1).id)
      expect(labFoe(seed, 5)).toBe(LAB_BOSSES[0])
      expect(labFoe(seed, 10)).toBe(LAB_BOSSES[1])
    }
    for (let f = 1; f < 25; f++) {
      expect(labEnemy(p, 7, f + 1).atk).toBeGreaterThanOrEqual(labEnemy(p, 7, f).atk * 0.8)
    }
    expect(labEnemy(p, 7, 20).hp).toBeGreaterThan(labEnemy(p, 7, 2).hp * 4)
    // ボスの階はその前の階より強い
    expect(labEnemy(p, 7, 5).hp).toBeGreaterThan(labEnemy(p, 7, 4).hp)
  })
  it('体力・回復薬は持ち越し、時の砂は強攻撃を防ぐ', () => {
    const e = labEnemy(p, 9, 2)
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
  it('シナジー: 同じ系統を 2 枚・4 枚そろえると発動し、効果が足される', async () => {
    const { activeSynergies, tagCounts, runMods, BOONS } = await import('../shared/labyrinth')
    expect(activeSynergies(['might'])).toHaveLength(0)
    expect(activeSynergies(['might', 'focus']).map((s) => s.tag)).toEqual(['blade'])
    expect(runMods(['might', 'focus']).atk).toBeCloseTo(0.15 + 0.08)
    const four = ['might', 'focus', 'twin', 'eye']
    expect(tagCounts(four).blade).toBe(4)
    expect(activeSynergies(four)).toHaveLength(2)
    expect(runMods(four).crit).toBe(10 + 15)
    // 癒 4 枚で不死鳥
    expect(runMods(['vigor', 'rest', 'potion', 'herb']).effects).toContain('phoenix')
    // どのカードにも系統がある・系統ごとに 5 枚以上
    for (const tag of ['blade', 'guard', 'blood', 'life', 'time'] as const) expect(BOONS.filter((x) => x.tag === tag).length).toBeGreaterThanOrEqual(5)
  })
  it('持っている系統のカードは出やすい', () => {
    let same = 0
    let base = 0
    for (let seed = 1; seed < 300; seed++) {
      same += boonOffers(seed, 3, ['iron', 'bulwark', 'iron']).filter((id) => BOON_MAP[id].tag === 'guard').length
      base += boonOffers(seed, 3, []).filter((id) => BOON_MAP[id].tag === 'guard').length
    }
    expect(same).toBeGreaterThan(base * 1.3)
  })
  it('ボスの宝箱: 部位の違う時の装備 3 つ (SR 以上)。同じ seed・階なら同じ', () => {
    const c = labChest(123, 20, 5)
    expect(c).toHaveLength(3)
    expect(new Set(c.map((i) => i.slot)).size).toBe(3)
    for (const it of c) {
      expect(TIME_GEAR[it.slot]).toBe(it.name)
      expect(['SR', 'SSR', 'UR']).toContain(it.rarity)
    }
    expect(labChest(123, 20, 5)).toEqual(c)
    expect(labChest(123, 20, 10)).not.toEqual(c)
  })
})

describe('時の迷宮の極み (6 枚)', () => {
  it('同じ系統 6 枚で極みが発動し、強化カードを集めつづけても上の階はいつか止まる', async () => {
    const { activeSynergies, runMods, labHpGrowth, labAtkGrowth } = await import('../shared/labyrinth')
    const six = ['might', 'might', 'focus', 'twin', 'eye', 'chase']
    expect(activeSynergies(six).map((s) => s.need)).toEqual([2, 4, 6])
    expect(runMods(six).effects).toEqual(expect.arrayContaining(['combo', 'smash', 'finisher', 'lifesteal']))
    // 守り・回復には上限がある
    expect(runMods(Array(20).fill('iron')).guard).toBe(0.5)
    // 伸びは上の階ほど急になる
    expect(labHpGrowth(30) / labHpGrowth(29)).toBeGreaterThan(labHpGrowth(10) / labHpGrowth(9))
    expect(labAtkGrowth(30) / labAtkGrowth(29)).toBeGreaterThan(labAtkGrowth(10) / labAtkGrowth(9))
  })
})

describe('時の迷宮のコンボとカードの枠', () => {
  it('コンボは系統をまたいだ決まった組み合わせで、そろうと効果が足される', async () => {
    const { COMBOS, BOON_MAP, activeCombos, combosCompletedBy, combosInProgress, runMods } = await import('../shared/labyrinth')
    for (const c of COMBOS) {
      for (const p of c.pieces) expect(BOON_MAP[p], `${c.id}: ${p}`).toBeTruthy()
      expect(new Set(c.pieces.map((p) => BOON_MAP[p].tag)).size, c.id).toBeGreaterThanOrEqual(2)
    }
    expect(activeCombos(['vamp', 'twin']).length).toBe(0)
    expect(combosCompletedBy(['vamp', 'twin'], 'chase').map((c) => c.id)).toEqual(['vampire'])
    expect(combosInProgress(['vamp']).map((c) => c.id)).toContain('vampire')
    const before = runMods(['vamp', 'twin']).atk
    expect(runMods(['vamp', 'twin', 'chase']).atk).toBeGreaterThan(before + 0.4)
  })
  it('作りかけのコンボの残りの部品は出やすい', async () => {
    const { boonOffers } = await import('../shared/labyrinth')
    let withPart = 0
    let without = 0
    for (let seed = 1; seed < 400; seed++) {
      withPart += boonOffers(seed, 3, ['tome']).filter((id) => id === 'smash').length
      without += boonOffers(seed, 3, ['might']).filter((id) => id === 'smash').length
    }
    expect(withPart).toBeGreaterThan(without)
  })
  it('カードは 8 枚まで。いっぱいなら入れ替えか、取らずに進む', async () => {
    const { LAB_SLOTS, boonsAfterPick } = await import('../shared/labyrinth')
    const eight = Array(LAB_SLOTS).fill('might')
    expect(boonsAfterPick(eight, 'iron')).toBeNull()
    expect(boonsAfterPick(eight, 'iron', 2)).toEqual([...Array(LAB_SLOTS - 1).fill('might'), 'iron'])
    expect(boonsAfterPick(eight, 'iron', 99)).toBeNull()
    expect(boonsAfterPick(eight, 'skip')).toEqual(eight)
    expect(boonsAfterPick(['might'], 'iron')).toEqual(['might', 'iron'])
  })
})
