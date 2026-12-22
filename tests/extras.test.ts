import { describe, expect, it } from 'vitest'
import { EVENTS, PETS, activeEvent, bagPrice, battleAdvice, enhanceGold, eventBoss, eventGearRarity, REMATCH_DAILY, rematchGold, hasEventSkin, bulkMergePlan, higherRarity, lowerRarity, materialsFor, PLUS_MAX, enhanceTo, statAt, statsAt, baseOf, reforgeBase, SEED_DROP_STAGE, SEED_DROP_EVENT, mondayOf, raidForWeek, shopPrice, srChestRarity } from '../shared/extras'
import { INVENTORY_MAX, MAX_TURNS, SKINS, computeXp, duelRate, effectiveStats, enemyForStage, invMax, simulateDuel, skinEffectLabel, skinUnlocked, spInfo, type BattleResult, type Item } from '../shared/game'

describe('ゲームの追加要素', () => {
  it('レイド: 週ごとに決まったボス、HP は人数 × 250', () => {
    expect(mondayOf('2026-10-27')).toBe('2026-10-26')
    expect(mondayOf('2026-11-01')).toBe('2026-10-26') // 日曜
    const a = raidForWeek('2026-10-26', 6)
    expect(a.hp).toBe(1500)
    expect(raidForWeek('2026-10-26', 6)).toEqual(a)
    expect(raidForWeek('2026-11-02', 6).name).not.toBe(a.name)
  })
  it('季節イベント: 期間中だけ開催、年ごとに記録', () => {
    expect(activeEvent('2026-10-27')?.id).toBe('halloween')
    expect(activeEvent('2026-10-27')?.key).toBe('ev_halloween_2026')
    expect(activeEvent('2026-11-05')).toBeNull()
    expect(hasEventSkin(['ev_halloween_2025'], 'halloween')).toBe(true)
    expect(EVENTS.every((e) => e.from <= e.to)).toBe(true)
  })
  it('強化は強化前の強さの ×1.03 ずつ (積み重ね)、0 は 0 のまま', () => {
    expect(statAt(100, 1)).toBe(103)
    expect(statAt(100, 10)).toBe(134)
    expect(statAt(0, 10)).toBe(0)
    // 強化前の強さを持っていない古いデータは、今の強さから戻す
    expect(baseOf({ plus: 2, atk: 106, hp: 0, crit: 0, heal: 0 }).atk).toBe(100)
    expect(statsAt(baseOf({ plus: 2, atk: 106, hp: 0, crit: 0, heal: 0 }), 3).atk).toBe(109)
  })
  it('宝箱のゆらぎがあっても、同じステージなら 1 つ上のレア度の +0 は下のレア度の +10 に負けない', async () => {
    const { rollItem } = await import('../shared/game')
    const order = ['N', 'R', 'SR', 'SSR', 'UR'] as const
    // 序盤 (数字が小さい) は四捨五入で 1〜2 の差が出ることがあるので、ステージ 10 から
    for (const stage of [10, 30, 80])
      for (let i = 1; i < order.length; i++) {
        const sum = (it: { atk: number; hp: number }) => it.atk * 5 + it.hp
        const lows = Array.from({ length: 40 }, (_, k) => sum(statsAt({ ...rollItem(k, stage, order[i - 1], 'feet') }, 10)))
        const highs = Array.from({ length: 40 }, (_, k) => sum(rollItem(k + 100, stage, order[i], 'feet')))
        expect(Math.min(...highs), `${stage} ${order[i]}`).toBeGreaterThanOrEqual(Math.max(...lows))
      }
  })
  it('同じステージなら、1 つ上のレア度の +0 は下のレア度の +10 より強い (どのステータスも)', () => {
    const order = ['N', 'R', 'SR', 'SSR', 'UR'] as const
    const zero = { atk: 1, hp: 1, crit: 1, heal: 1 }
    for (const slot of ['head', 'body', 'feet', 'weapon'] as const)
      for (let stage = 1; stage <= 100; stage += 3)
        for (let i = 1; i < order.length; i++) {
          const lo = statsAt(reforgeBase({ slot, rarity: order[i - 1], plus: 0, ...zero, base: zero }, stage), 10)
          const hi = reforgeBase({ slot, rarity: order[i], plus: 0, ...zero, base: zero }, stage)
          for (const k of ['atk', 'hp', 'crit', 'heal'] as const) if (hi[k] > 1 && lo[k] >= 10) expect(hi[k], `${slot} ${stage} ${order[i]} ${k}`).toBeGreaterThanOrEqual(lo[k])
        }
  })
  it('SR 以上確定の宝箱', () => {
    expect(srChestRarity(0.1)).toBe('SSR')
    expect(srChestRarity(0.5)).toBe('SR')
    expect(srChestRarity(0.01)).toBe('UR')
  })
  it('ペット・イベント・XP2倍チケットは XP とゴールドに上乗せ', () => {
    const now = Date.UTC(2026, 9, 27, 3)
    const base = { weight: 'M' as const, createdAt: now - 3600_000, now, doneToday: 1, doneYesterday: false, source: 'user', skills: [] }
    expect(computeXp(base).amount).toBe(20)
    expect(computeXp({ ...base, extras: [{ label: '🎫XP2倍', double: true }] }).amount).toBe(40)
    // 上乗せは合計 +100% まで。2 倍チケットはその後にかかる
    const many = [0.3, 0.3, 0.3, 0.3].map((xp, i) => ({ label: `b${i}`, xp }))
    expect(computeXp({ ...base, extras: many }).amount).toBe(40)
    expect(computeXp({ ...base, extras: [...many, { label: '🎫XP2倍', double: true }] }).amount).toBe(80)
    const pet = PETS.find((p) => p.id === 'kitten')!
    expect(computeXp({ ...base, extras: [{ label: pet.name, gold: pet.gold }] }).gold).toBe(11)
    const byAch = PETS.filter((p) => p.need.stat === 'achievements').map((p) => p.need.goal)
    expect(byAch).toEqual([...byAch].sort((a, b) => a - b))
    expect(PETS).toHaveLength(19)
    expect(new Set(PETS.map((p) => p.id)).size).toBe(19)
    expect(new Set(PETS.map((p) => p.name)).size).toBe(19)
    expect(new Set(PETS.map((p) => p.emoji)).size).toBe(19)
    // ルーシーと同じ強さのペットが、ルーシーのほかに 7 匹いる
    const lucy = PETS.find((p) => p.id === 'bird')!
    expect(PETS.filter((p) => p.xp === lucy.xp && p.gold === lucy.gold && p.id !== 'bird')).toHaveLength(7)
  })
  it('負けたときのアドバイス', () => {
    const enemy = enemyForStage(5)
    const lose = (enemyHp: number, turns = 3): BattleResult => ({
      win: false,
      maxHp: 100,
      enemy,
      turns: Array.from({ length: turns }, (_, i) => ({ turn: i + 1, hits: [], taken: 0, dodged: false, healed: 0, guts: false, revive: false, hp: 0, enemyHp })),
    })
    expect(battleAdvice({ ...lose(0), win: true })).toBeNull()
    expect(battleAdvice(lose(enemy.hp * 0.8))).toContain('攻撃が大きく不足')
    expect(battleAdvice(lose(enemy.hp * 0.4))).toContain('もう少し')
    expect(battleAdvice(lose(enemy.hp * 0.1))).toContain('あと一押し')
    expect(battleAdvice(lose(enemy.hp * 0.5, MAX_TURNS))).toContain('時間切れ')
  })
  it('ゴールドの使い道: 持ち物の枠・強化・スキン', () => {
    expect([0, 10, 20].map(bagPrice)).toEqual([300, 600, 900])
    expect(shopPrice('bag', 10)).toBe(600)
    expect(shopPrice('treat')).toBe(300)
    expect(invMax({ invExtra: 20 })).toBe(INVENTORY_MAX + 20)
    expect(enhanceGold('N', 0)).toBe(30)
    expect(enhanceGold('UR', 4)).toBe(2500)
    const ghost = SKINS.find((s) => s.id === 'ghost')!
    expect(skinUnlocked(ghost, 99, 99)).toBe(false)
    expect(skinUnlocked(ghost, 1, 1, ['ghost'])).toBe(true)
    expect(PETS.find((p) => p.id === 'chick')!.name).toBe('イナムル')
  })
})

describe('腕試しと限定ボス', () => {
  const base = { stats: { atk: 0, hp: 0, crit: 0, heal: 0 }, skills: [] as string[] }
  it('腕試し: お互いにスキルを使う 1 対 1。強い方が勝ちやすく、同じ強さならほぼ互角', () => {
    const strong = { ...base, stats: { atk: 10, hp: 10, crit: 5, heal: 2 } }
    expect(duelRate(strong, base)).toBeGreaterThan(0.9)
    expect(duelRate(base, strong)).toBeLessThan(0.1)
    const even = duelRate(base, base, 200)
    expect(even).toBeGreaterThan(0.3)
    expect(even).toBeLessThan(0.8)
    // 相手の鉄壁・不屈も効く (同じステータスでも、守りのスキルを持つ相手には勝ちにくい)
    const guard = { ...base, skills: ['wall', 'regen', 'guts'] }
    expect(duelRate(base, guard, 200)).toBeLessThan(even)
    const r = simulateDuel(strong, base, { name: '相手', icon: '🧑' }, 1)
    expect(r.enemy.hp).toBe(effectiveStats(base).hp)
    expect(r.turns.at(-1)!.enemyHp === 0 || r.turns.at(-1)!.hp === 0 || r.turns.length === 30).toBe(true)
  })
  it('限定ボスは今の進み具合に合わせた強さ (最後に倒したボスより少し弱い)', () => {
    const ev = EVENTS.find((x) => x.id === 'halloween')!
    expect(eventBoss(ev, 1).hp).toBe(Math.round(enemyForStage(1).hp * 0.95))
    expect(eventBoss(ev, 10).hp).toBeGreaterThan(eventBoss(ev, 5).hp)
    // 今挑んでいるボス (壁) より弱い。どの進み具合でも
    for (const s of [2, 10, 30, 31, 59, 100, 101, 107, 130]) {
      const e = eventBoss(ev, s)
      const prev = enemyForStage(s - 1)
      const wall = enemyForStage(s)
      expect(e.hp, `stage ${s}`).toBeLessThan(prev.hp)
      expect(e.atk, `stage ${s}`).toBeLessThanOrEqual(prev.atk)
      expect(e.hp, `stage ${s}`).toBeLessThan(wall.hp)
    }
  })
  it('お気に入りの装備は合成の素材にならない', () => {
    const gear = (id: string, extra: Partial<Item> = {}): Item => ({ id, slot: 'head', name: 'かぶと', icon: 'head', rarity: 'R', atk: 0, hp: 10, crit: 0, heal: 0, effect: null, plus: 0, ...extra })
    const items = [gear('a'), gear('b', { favorite: true }), gear('c')]
    const plan = bulkMergePlan(items, [])
    const used = plan.flatMap((s) => s.materials.map((m) => m.id))
    expect(used).not.toContain('b')
    // お気に入りは強化先にはなる (素材として消えないだけ)
    expect(plan[0].target.id).toBe('b')
    expect(materialsFor(gear('x'), items, []).map((m) => m.id)).toEqual(['a', 'c'])
    // お気に入りしかないときは合成しない
    expect(bulkMergePlan([gear('a', { favorite: true }), gear('b', { favorite: true })], [])).toEqual([])
  })
  it('どのイベントにも限定ボスと 4 部位の限定装備', () => {
    for (const ev of EVENTS) {
      expect(ev.boss.name).toBeTruthy()
      expect(Object.keys(ev.gear).sort()).toEqual(['body', 'feet', 'head', 'weapon'])
    }
    expect(['SR', 'SSR', 'UR']).toContain(eventGearRarity(0.9))
  })
})

describe('過去のボスと再戦', () => {
  it('勝つと初めて倒したときの 3 割のゴールド', () => {
    expect(rematchGold(1)).toBe(18)
    expect(rematchGold(10)).toBe(72)
    expect(REMATCH_DAILY).toBe(5)
  })
})

describe('装備の強化の素材', () => {
  const it2 = (id: string, rarity: 'N' | 'R' | 'SR' | 'SSR' | 'UR', plus = 0, slot: 'head' | 'body' = 'head') => ({ id, slot, rarity, plus })
  it('同じ部位の同じレア度、または 1 つ下のレア度の +10 (同じレア度を先に使う)', () => {
    const target = it2('t', 'R')
    const items = [target, it2('a', 'R', 3), it2('b', 'R', 0), it2('c', 'N', 10), it2('d', 'N', 9), it2('e', 'SR', 10), it2('f', 'R', 0, 'body')]
    expect(materialsFor(target, items, []).map((i) => i.id)).toEqual(['b', 'a', 'c'])
    // 装備中のものは使わない
    expect(materialsFor(target, items, ['b']).map((i) => i.id)).toEqual(['a', 'c'])
    // N には下のレア度がない、UR は上がない
    expect(materialsFor(it2('n', 'N'), [it2('x', 'N', 10)], []).map((i) => i.id)).toEqual(['x'])
    expect(lowerRarity('N')).toBeNull()
    expect(higherRarity('UR')).toBeNull()
    expect(higherRarity('SSR')).toBe('UR')
    expect(PLUS_MAX).toBe(10)
  })
})

describe('強化の引き継ぎ', () => {
  it('同じレア度の素材は段階を引き継ぐ。1 つ下のレア度の +10 は 1 段階。上限 +10', () => {
    expect(enhanceTo({ rarity: 'R', plus: 0 }, { rarity: 'R', plus: 2 })).toBe(3)
    expect(enhanceTo({ rarity: 'R', plus: 4 }, { rarity: 'R', plus: 0 })).toBe(5)
    expect(enhanceTo({ rarity: 'R', plus: 0 }, { rarity: 'N', plus: 10 })).toBe(1)
    expect(enhanceTo({ rarity: 'R', plus: 8 }, { rarity: 'R', plus: 5 })).toBe(10)
  })
})

describe('SP のタネと有料スキンの効果', () => {
  it('タネで増えた分も SP の合計に入る', () => {
    const p = { xp: 0, stats: { atk: 0, hp: 0, crit: 0, heal: 0 }, skills: [] as string[] }
    expect(spInfo(p).total).toBe(0)
    expect(spInfo({ ...p, bonusSp: 2 }).free).toBe(2)
    expect(shopPrice('seed')).toBe(800)
    expect(SEED_DROP_STAGE).toBeLessThan(SEED_DROP_EVENT)
  })
  it('有料スキンは値段が高いほど効果が強い', () => {
    const paid = SKINS.filter((s) => s.price)
    expect(paid.every((s) => s.effect && skinEffectLabel(s.effect))).toBe(true)
    // 効果の大きさ (%の合計) は値段の順に増える (同じ値段は同じ大きさ)
    const size = (s: (typeof paid)[number]) => Object.values(s.effect!).reduce((a, v) => a + (v >= 1 ? v / 100 : v), 0)
    const sorted = [...paid].sort((a, b) => a.price! - b.price!)
    for (let i = 1; i < sorted.length; i++) if (sorted[i].price! > sorted[i - 1].price!) expect(size(sorted[i])).toBeGreaterThan(size(sorted[i - 1]))
    expect(skinEffectLabel(SKINS.find((s) => s.id === 'crown')!.effect)).toBe('XP+10%・ゴールド+10%・攻撃+10%・体力+10%')
  })
})

describe('装備の一括合成', () => {
  const it_ = (id: string, rarity: 'N' | 'R' | 'SR', plus = 0, slot: 'head' | 'weapon' = 'head', effect: string | null = null) => ({ id, slot, rarity, plus, effect })
  it('同じ部位・同じレア度どうしだけを合成し、強化の高いものに吸わせる', () => {
    const plan = bulkMergePlan([it_('a', 'N', 2), it_('b', 'N'), it_('c', 'N'), it_('d', 'R'), it_('e', 'N', 0, 'weapon')], [])
    expect(plan).toHaveLength(1)
    expect(plan[0].target.id).toBe('a')
    expect(plan[0].materials.map((m) => m.id).sort()).toEqual(['b', 'c'])
    expect(plan[0].to).toBe(4)
  })
  it('装備中のものを優先して強化し、装備中と ✦ 付きは素材にしない', () => {
    const plan = bulkMergePlan([it_('a', 'N', 5), it_('eq', 'N'), it_('fx', 'N', 0, 'head', 'first'), it_('b', 'N')], ['eq'])
    expect(plan[0].target.id).toBe('eq')
    const used = plan.flatMap((s) => s.materials.map((m) => m.id))
    expect(used).not.toContain('eq')
    expect(used).not.toContain('fx')
  })
  it('+10 になったら次の強化先へ。+10 のものは素材にしない', () => {
    const items = [it_('max', 'N', 10), it_('a', 'N', 8), ...Array.from({ length: 6 }, (_, k) => it_(`m${k}`, 'N'))]
    const plan = bulkMergePlan(items, [])
    expect(plan.flatMap((s) => s.materials.map((m) => m.id))).not.toContain('max')
    expect(plan[0]).toMatchObject({ from: 8, to: 10 })
    expect(plan[0].materials).toHaveLength(2)
    expect(plan[1].to).toBe(3) // 残り 4 個のうち 1 個が強化先、3 個が素材
  })
  it('✦ 付きは素材にはしないが、強化先にはなる', () => {
    const plan = bulkMergePlan([it_('a', 'N'), it_('fx', 'N', 0, 'head', 'first')], [])
    expect(plan[0].target.id).toBe('fx')
    expect(plan[0].materials.map((m) => m.id)).toEqual(['a'])
  })
  it('条件: ✦ 付きも素材にする', () => {
    const items = [it_('a', 'N', 3), it_('fx', 'N', 0, 'head', 'first')]
    expect(bulkMergePlan(items, [], { effects: true, lowerMax: false, maxRarity: 'UR' })[0].materials.map((m) => m.id)).toEqual(['a'])
    // ✦ 付きは強化先が優先なので、✦ 付きどうしでもう一方を素材にする
    const two = bulkMergePlan([it_('fx1', 'N', 2, 'head', 'first'), it_('fx2', 'N', 0, 'head', 'wall')], [], { effects: true, lowerMax: false, maxRarity: 'UR' })
    expect(two[0].target.id).toBe('fx1')
    expect(two[0].materials.map((m) => m.id)).toEqual(['fx2'])
  })
  it('条件: 1 つ下のレア度の +10 も素材にする (1 段階ぶん)', () => {
    const items = [it_('r', 'R', 2), it_('n10', 'N', 10), it_('n3', 'N', 3)]
    const off = bulkMergePlan(items, [])
    expect(off).toEqual([])
    const on = bulkMergePlan(items, [], { effects: false, lowerMax: true, maxRarity: 'UR' })
    expect(on).toHaveLength(1)
    expect(on[0]).toMatchObject({ from: 2, to: 3 })
    expect(on[0].materials.map((m) => m.id)).toEqual(['n10'])
    // 装備中の +10 は使わない
    expect(bulkMergePlan(items, ['n10'], { effects: false, lowerMax: true, maxRarity: 'UR' })).toEqual([])
  })
  it('条件: 合成するレア度の上限', () => {
    const items = [it_('n1', 'N'), it_('n2', 'N'), it_('s1', 'SR'), it_('s2', 'SR')]
    expect(bulkMergePlan(items, []).map((s) => s.target.rarity).sort()).toEqual(['N', 'SR'])
    expect(bulkMergePlan(items, [], { effects: false, lowerMax: false, maxRarity: 'R' }).map((s) => s.target.rarity)).toEqual(['N'])
  })
  it('合成できるものがなければ空', () => {
    expect(bulkMergePlan([it_('a', 'N'), it_('b', 'R'), it_('fx1', 'SR', 0, 'head', 'first'), it_('fx2', 'SR', 0, 'head', 'wall')], [])).toEqual([])
  })
})
