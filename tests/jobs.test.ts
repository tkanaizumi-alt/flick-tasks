import { describe, expect, it } from 'vitest'
import { BASE_JOBS, FAV_WEAPON_ATK, effectiveStats, favWeapon, masterStage, masterText, masterTotal, type BattleStats, type Item } from '../shared/game'
import { SPECIALS, TECHS } from '../shared/turn'
import { ADVANCED_JOBS, ALL_JOBS, JOB_MAP, JOB_UNLOCK_LEVEL, SECRET_JOBS, unlockedJobs } from '../worker/jobs'

const lv = (ids: string[], level = JOB_UNLOCK_LEVEL) => Object.fromEntries(ids.map((id) => [id, level]))
const weapon = (name: string): Item => ({ id: 'w', slot: 'weapon', name, icon: 'weapon', rarity: 'R', atk: 20, hp: 0, crit: 0, heal: 0, effect: null })
const base = (job: string, item?: Item): BattleStats => ({
  stats: { atk: 10, hp: 10, crit: 0, heal: 0 },
  skills: [],
  job: JOB_MAP[job],
  jobLevel: 1,
  items: item ? [item] : [],
  equipped: item ? { weapon: item.id } : {},
})

describe('新しい職業の系統', () => {
  it('基本職は 8 つ。槍兵・弓使い・吟遊詩人が最初から選べる', () => {
    expect(BASE_JOBS.length).toBe(8)
    expect(unlockedJobs({}).map((j) => j.id)).toEqual(expect.arrayContaining(['lancer', 'archer', 'bard']))
  })
  it('槍兵 → 竜騎士、弓使い → 狙撃手、吟遊詩人 → 宮廷楽師', () => {
    expect(unlockedJobs(lv(['lancer'])).some((j) => j.id === 'dragoon')).toBe(true)
    expect(unlockedJobs(lv(['archer'])).some((j) => j.id === 'sniper')).toBe(true)
    expect(unlockedJobs(lv(['bard'])).some((j) => j.id === 'maestro')).toBe(true)
    expect(unlockedJobs(lv(['bard'], JOB_UNLOCK_LEVEL - 1)).some((j) => j.id === 'maestro')).toBe(false)
  })
  it('英傑は新しい上位職 3 つすべてが条件', () => {
    expect(unlockedJobs(lv(['dragoon', 'sniper'])).some((j) => j.id === 'legend')).toBe(false)
    expect(unlockedJobs(lv(['dragoon', 'sniper', 'maestro'])).some((j) => j.id === 'legend')).toBe(true)
  })
  it('どの職業も、わざ・必殺技・得意武器・マスター報酬を持っている', () => {
    for (const j of ALL_JOBS) {
      expect(j.techs?.length, j.id).toBeGreaterThan(0)
      for (const t of j.techs ?? []) expect(TECHS[t], `${j.id} ${t}`).toBeTruthy()
      expect(SPECIALS[j.special ?? ''], j.id).toBeTruthy()
      expect(j.weapons?.length, j.id).toBeGreaterThan(0)
      expect(masterText(j.master), j.id).not.toBe('')
    }
    expect(ADVANCED_JOBS.length).toBe(8)
    expect(new Set(ALL_JOBS.map((j) => j.id)).size).toBe(ALL_JOBS.length)
  })
  it('複合職の得意武器は、もとになった上位職の得意武器を合わせたもの', () => {
    const wyvern = SECRET_JOBS.find((j) => j.id === 'wyvern')!
    expect(wyvern.weapons?.slice().sort()).toEqual(['axe', 'spear', 'sword'])
  })
})

describe('得意武器', () => {
  it('得意な種類の武器を装備すると攻撃が上がる (槍兵 × 槍)', () => {
    const spear = base('lancer', weapon('鋼の槍'))
    const sword = base('lancer', weapon('鉄の剣'))
    expect(favWeapon(spear)).toBe(true)
    expect(favWeapon(sword)).toBe(false)
    const a = effectiveStats(spear).atk
    const b = effectiveStats(sword).atk
    expect(a / b).toBeCloseTo(1 + FAV_WEAPON_ATK, 1)
  })
  it('武器を持っていなければ何も起きない', () => {
    expect(favWeapon(base('archer'))).toBe(false)
  })
})

describe('マスター報酬', () => {
  it('職業Lv15 で半分、Lv30 で全部', () => {
    expect(masterStage(14)).toBe(0)
    expect(masterStage(15)).toBe(1)
    expect(masterStage(30)).toBe(2)
    expect(masterTotal([{ master: { atk: 0.04 }, level: 15 }])).toEqual({ atk: 0.02 })
    expect(masterTotal([{ master: { atk: 0.04 }, level: 30 }, { master: { atk: 0.06, crit: 4 }, level: 30 }, { master: { hp: 1 }, level: 3 }])).toEqual({ atk: 0.1, crit: 4 })
  })
  it('説明は「攻撃+4%」のように出る', () => {
    expect(masterText({ atk: 0.04, crit: 4 })).toBe('攻撃+4%・会心+4%')
    expect(masterText({ xp: 0.04 })).toBe('タスクのXP+4%')
    expect(masterText({ guard: 0.04 })).toBe('受けるダメージ-4%')
  })
})
