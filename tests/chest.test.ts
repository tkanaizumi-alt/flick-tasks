import { describe, expect, it } from 'vitest'
import { GEAR_NAMES, GEAR_SETS, HUNDRED_PULL, TEN_PULL, UR_PITY, chestRarities, hundredKeep, rng, rollItem, weaponKind, type Rarity } from '../shared/game'
import '../shared/extras'

const top = (r: Rarity) => r === 'UR' || r === 'SSR'
const srUp = (r: Rarity) => top(r) || r === 'SR'

describe('宝箱のまとめ開け', () => {
  it('10 連は最後が SR 以上', () => {
    for (let s = 0; s < 200; s++) {
      const { rarities } = chestRarities(TEN_PULL, 0, rng(s))
      expect(rarities).toHaveLength(10)
      expect(srUp(rarities[9])).toBe(true)
    }
  })
  it('100 連は SSR 以上が必ず入り、10 個ごとに SR 以上', () => {
    for (let s = 0; s < 300; s++) {
      const { rarities } = chestRarities(HUNDRED_PULL, 0, rng(s))
      expect(rarities).toHaveLength(100)
      expect(rarities.some(top)).toBe(true)
      for (let k = 9; k < 100; k += 10) expect(srUp(rarities[k])).toBe(true)
    }
  })
  it('UR が出ないまま 300 回目は UR 確定で、天井の数はもどる', () => {
    // UR が出ない乱数 (いつも 0.99 = N、確定枠も SR)
    const never = () => 0.99
    let pity = 0
    let got = -1
    for (let i = 0; i < UR_PITY + 5; i++) {
      const r = chestRarities(1, pity, never)
      if (r.rarities[0] === 'UR') {
        got = i + 1
        expect(r.pity).toBe(0)
        break
      }
      pity = r.pity
    }
    expect(got).toBe(UR_PITY)
    // 100 連 3 回でも 300 回目で UR
    const a = chestRarities(HUNDRED_PULL, 0, never)
    const b = chestRarities(HUNDRED_PULL, a.pity, never)
    const c = chestRarities(HUNDRED_PULL, b.pity, never)
    expect(a.rarities.includes('UR') || b.rarities.includes('UR')).toBe(false)
    expect(c.rarities[99]).toBe('UR')
    expect(c.pity).toBe(0)
  })
  it('途中で UR が出たら数え直し', () => {
    const r = chestRarities(1, 120, () => 0.001)
    expect(r.rarities[0]).toBe('UR')
    expect(r.pity).toBe(0)
  })
  it('100 連は SR 以上をいい順に空きの数だけ残し、ほかは売る', () => {
    const items = (['N', 'SR', 'R', 'UR', 'SR', 'SSR', 'N'] as Rarity[]).map((rarity, i) => ({ rarity, i }))
    const { keep, sell } = hundredKeep(items, 3)
    expect(keep.map((x) => x.rarity)).toEqual(['UR', 'SSR', 'SR'])
    expect(sell.map((x) => x.rarity).sort()).toEqual(['N', 'N', 'R', 'SR'])
  })
})

describe('装備', () => {
  it('武器の種類は名前で決まる (手裏剣は短剣)', () => {
    expect(weaponKind('影の手裏剣')).toBe('dagger')
    expect(weaponKind('神槍グングニル')).toBe('spear')
    expect(weaponKind('魔弓アルテミス')).toBe('bow')
    expect(weaponKind('鬼の金棒')).toBe('hammer')
    expect(weaponKind('世界樹の杖')).toBe('staff')
    expect(weaponKind('巨人の斧')).toBe('axe')
    expect(weaponKind('聖剣エクスカリバー')).toBe('sword')
  })
  it('どのレア度にも剣以外の武器がある', () => {
    for (const r of ['N', 'R', 'SR', 'SSR', 'UR'] as Rarity[]) {
      const kinds = new Set(GEAR_NAMES.weapon[r].map(weaponKind))
      expect(kinds.size).toBeGreaterThanOrEqual(4)
    }
  })
  it('弓・短剣は会心率、杖は回復、槍・槌は体力が付く', () => {
    const find = (kind: string) => {
      for (let s = 0; s < 3000; s++) {
        const it = rollItem(s, 10, 'SR', 'weapon')
        if (weaponKind(it.name) === kind) return it
      }
      throw new Error(kind)
    }
    expect(find('bow').crit).toBeGreaterThan(0)
    expect(find('dagger').crit).toBeGreaterThan(0)
    expect(find('staff').heal).toBeGreaterThan(0)
    expect(find('spear').hp).toBeGreaterThan(0)
    expect(find('hammer').hp).toBeGreaterThan(0)
  })
  it('セットの部品はどれも宝箱 (か迷宮・イベント) の装備で、ほかのセットと重ならない', () => {
    const all = GEAR_SETS.flatMap((s) => s.pieces)
    expect(new Set(all).size).toBe(all.length)
    const names = new Set(Object.values(GEAR_NAMES).flatMap((r) => Object.values(r).flat()))
    for (const s of GEAR_SETS.filter((s) => !s.event && s.id !== 'time')) for (const p of s.pieces) expect(names.has(p)).toBe(true)
  })
})
