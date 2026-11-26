/**
 * 時の迷宮: 1 日 1 回の 3 連戦 (3 階はボス) のローグライク。
 * - 体力・回復薬は階をまたいで持ち越す。始めの体力は、その日に完了したタスクの数だけ増える
 * - 勝つたびに強化カードを 3 枚から 1 枚選ぶ (重ねがけできるものもある)
 * - 踏破すると、迷宮でしか出ない「時の装備」を 3 つから 1 つ選んでもらえる
 * どれも seed から決まる純粋な計算 (サーバーと画面で同じ結果になる)
 */
import { DEFAULT_JOB, MAIN_STAGES, NO_BONUS, bossGold, effectiveStats, equippedItems, hasEffect, rng, rollItem, setBonus, type BattleStats, type Enemy, type Item, type Rarity, type Slot } from './game'
import type { TbOptions, TbState } from './turn'

export const LAB_FLOORS = 3
/** その日に完了したタスク 1 件ごとの体力アップと、数える上限 */
export const LAB_TASK_HP = 0.05
export const LAB_TASK_CAP = 12
export const labTaskHp = (tasks: number) => Math.min(LAB_TASK_CAP, Math.max(0, tasks)) * LAB_TASK_HP

// ---------- 強化カード ----------
export type BoonRarity = 'common' | 'rare' | 'epic'
export const BOON_RARITY_LABEL: Record<BoonRarity, string> = { common: 'ノーマル', rare: 'レア', epic: 'エピック' }

/** 迷宮のあいだだけ効く強化の合計 */
export interface RunMods {
  atk: number // 攻撃 (倍率に加算)
  hp: number // 最大体力 (倍率に加算)
  crit: number // 会心率 (%)
  critDmg: number // 会心ダメージ
  heal: number // 毎ターンの回復 (最大体力に対する割合)
  guard: number // 受けるダメージを減らす割合
  effects: string[] // 戦闘効果 (スキル・装備の効果と同じ ID)
  cdCut: number // わざの待ち時間
  shields: number // 時の砂 (強攻撃を無効にする回数。バトルごと)
  gauge: number // 始めの必殺ゲージ
  gold: number // 迷宮の💰 (倍率に加算)
}
const NO_MODS: RunMods = { atk: 0, hp: 0, crit: 0, critDmg: 0, heal: 0, guard: 0, effects: [], cdCut: 0, shields: 0, gauge: 0, gold: 0 }

export interface Boon {
  id: string
  name: string
  icon: string
  desc: string
  rarity: BoonRarity
  /** 同じカードを何度も取れる */
  stack?: boolean
  mods?: Partial<RunMods>
  /** 取ったときにすぐ効くもの: 体力を回復 (最大体力に対する割合)・回復薬を増やす */
  healNow?: number
  potions?: number
}

export const BOONS: Boon[] = [
  // ノーマル
  { id: 'might', name: '剛力の砂', icon: '💪', desc: '攻撃+15%', rarity: 'common', stack: true, mods: { atk: 0.15 } },
  { id: 'vigor', name: '活力の砂', icon: '❤️', desc: '最大体力+20%（増えた分も回復）', rarity: 'common', stack: true, mods: { hp: 0.2 }, healNow: 0.2 },
  { id: 'focus', name: '集中の砂', icon: '🎯', desc: '会心率+10%', rarity: 'common', stack: true, mods: { crit: 10 } },
  { id: 'potion', name: '回復薬', icon: '🧪', desc: '回復薬+1', rarity: 'common', stack: true, potions: 1 },
  { id: 'rest', name: 'ひと休み', icon: '☕', desc: '体力を40%回復', rarity: 'common', stack: true, healNow: 0.4 },
  { id: 'spirit', name: '気合の砂', icon: '🔥', desc: '必殺ゲージ50%でバトルが始まる', rarity: 'common', mods: { gauge: 50 } },
  { id: 'iron', name: '鉄の皮膚', icon: '🪨', desc: '受けるダメージ-12%', rarity: 'common', stack: true, mods: { guard: 0.12 } },
  // レア
  { id: 'vamp', name: '吸血の砂', icon: '🩸', desc: '与えたダメージの10%回復', rarity: 'rare', mods: { effects: ['lifesteal'] } },
  { id: 'twin', name: '連撃の時計', icon: '⏱️', desc: '25%で2回攻撃', rarity: 'rare', mods: { effects: ['double'] } },
  { id: 'first', name: '先手必勝', icon: '⚡', desc: '1ターン目の攻撃×2', rarity: 'rare', mods: { effects: ['first'] } },
  { id: 'pendulum', name: '再生の振り子', icon: '🔄', desc: '毎ターン最大体力の5%回復', rarity: 'rare', mods: { effects: ['regen'] } },
  { id: 'thorn', name: '棘の歯車', icon: '⚙️', desc: '受けたダメージの30%を返す', rarity: 'rare', mods: { effects: ['thorns'] } },
  { id: 'haste', name: '加速', icon: '💨', desc: 'わざの待ち時間-1', rarity: 'rare', mods: { cdCut: 1 } },
  { id: 'sand', name: '時の砂', icon: '⏳', desc: '強攻撃を1回だけ無効にする（バトルごと）', rarity: 'rare', stack: true, mods: { shields: 1 } },
  { id: 'eye', name: '鋭い眼', icon: '👁️', desc: '会心ダメージ+50%', rarity: 'rare', stack: true, mods: { critDmg: 0.5 } },
  // エピック
  { id: 'guts', name: '不屈の心', icon: '😤', desc: '1度だけ体力1で踏みとどまる（バトルごと）', rarity: 'epic', mods: { effects: ['guts'] } },
  { id: 'phoenix', name: '不死鳥の羽', icon: '🪶', desc: '1度だけ体力50%で復活（バトルごと）', rarity: 'epic', mods: { effects: ['phoenix'] } },
  { id: 'berserk', name: '狂戦士の砂', icon: '👹', desc: '攻撃+10%。体力が半分以下で攻撃×1.5', rarity: 'epic', mods: { atk: 0.1, effects: ['berserk'] } },
  { id: 'stop', name: '時間停止', icon: '⏸️', desc: '各バトルの最初の3ターン、受けるダメージ-50%', rarity: 'epic', mods: { effects: ['barrier'] } },
  { id: 'golden', name: '黄金の砂時計', icon: '🏆', desc: '迷宮の💰×2', rarity: 'epic', mods: { gold: 1 } },
]
export const BOON_MAP: Record<string, Boon> = Object.fromEntries(BOONS.map((b) => [b.id, b]))

/** 取った強化カードの合計 */
export function runMods(boons: string[]): RunMods {
  const m: RunMods = { ...NO_MODS, effects: [] }
  for (const id of boons) {
    const b = BOON_MAP[id]?.mods
    if (!b) continue
    for (const k of ['atk', 'hp', 'crit', 'critDmg', 'heal', 'guard', 'cdCut', 'shields', 'gauge', 'gold'] as const) m[k] += b[k] ?? 0
    for (const e of b.effects ?? []) if (!m.effects.includes(e)) m.effects.push(e)
  }
  m.guard = Math.min(0.6, m.guard)
  m.gauge = Math.min(100, m.gauge)
  return m
}

/** 迷宮で戦うときの強さ (キャラの強さ + 強化カード + その日のタスクの体力アップ) */
export function labStats(p: BattleStats, boons: string[], tasks: number): BattleStats {
  const m = runMods(boons)
  const b = p.bonus ?? NO_BONUS
  return {
    ...p,
    bonus: {
      ...b,
      atk: b.atk * (1 + m.atk),
      hp: b.hp * (1 + m.hp + labTaskHp(tasks)),
      crit: b.crit + m.crit,
      critDmg: b.critDmg + m.critDmg,
      guard: b.guard * (1 - m.guard),
      effects: [...b.effects, ...m.effects.filter((e) => !b.effects.includes(e))],
    },
  }
}

/**
 * 次の階で出る 3 枚 (seed と階で決まる)。もう持っていて重ねられないカードは出ない。
 * 上の階ほどレア・エピックが出やすい
 */
export function boonOffers(seed: number, floor: number, owned: string[]): string[] {
  const r = rng((seed ^ (floor * 0x51ed27)) >>> 0)
  const weights: Record<BoonRarity, number> = floor <= 1 ? { common: 0.6, rare: 0.32, epic: 0.08 } : { common: 0.48, rare: 0.38, epic: 0.14 }
  const out: string[] = []
  for (let guard = 0; out.length < 3 && guard < 200; guard++) {
    const x = r()
    const rarity: BoonRarity = x < weights.epic ? 'epic' : x < weights.epic + weights.rare ? 'rare' : 'common'
    const pool = BOONS.filter((b) => b.rarity === rarity && !out.includes(b.id) && (b.stack || !owned.includes(b.id)))
    if (!pool.length) continue
    out.push(pool[Math.floor(r() * pool.length)].id)
  }
  return out
}

// ---------- 敵 ----------
export interface LabFoe {
  id: string
  name: string
  icon: string
  /** どんな敵か (画面に出す) */
  trait: string
  hp: number // 体力の倍率
  atk: number // 攻撃の倍率
  chargeRate?: number
  enrage?: number
}
const FOES: LabFoe[] = [
  { id: 'hourglass', name: '砂時計の魔物', icon: '⏳', trait: '体力が半分を切ると、怒って攻撃が上がる', hp: 1, atk: 1, enrage: 0.3 },
  { id: 'owl', name: '刻喰いの梟', icon: '🦉', trait: 'よく力をためて、強攻撃をしてくる', hp: 0.95, atk: 0.95, chargeRate: 0.5 },
  { id: 'bell', name: '時の鐘の亡霊', icon: '🔔', trait: 'とても打たれ強い', hp: 1.3, atk: 0.85 },
  { id: 'candle', name: '燭台の番人', icon: '🕯️', trait: '攻撃が鋭いが、打たれ弱い', hp: 0.8, atk: 1.2 },
  { id: 'key', name: '鍵の守護者', icon: '🗝️', trait: '攻守のバランスがよい', hp: 1.05, atk: 1.05 },
  { id: 'compass', name: '狂った羅針盤', icon: '🧭', trait: 'ときどき力をため、怒りっぽい', hp: 1, atk: 1, chargeRate: 0.4, enrage: 0.2 },
]
export const LAB_BOSS: LabFoe = { id: 'chronos', name: '時の番人クロノス', icon: '🕰️', trait: 'よく力をため、体力が半分を切ると怒って攻撃が上がる', hp: 1, atk: 1, chargeRate: 0.4, enrage: 0.25 }
/**
 * 階ごとの強さ。敵は挑戦する人の今の強さに合わせる (ステージではなく、攻撃力・体力から決める)。
 * hp: 1 ターンに与えるダメージの何倍の体力か (倒すまでのおよそのターン数)、atk: 自分の最大体力に対する 1 撃の割合
 */
export const FLOOR_SCALE = [
  { hp: 4.5, atk: 0.11 },
  { hp: 6.5, atk: 0.13 },
  { hp: 9, atk: 0.15 },
]
/** その階の敵 (1・2 階は日替わりで別の敵、3 階はボス) */
export function labFoe(seed: number, floor: number): LabFoe {
  if (floor >= LAB_FLOORS) return LAB_BOSS
  const r = rng((seed ^ 0x2545f491) >>> 0)
  const a = Math.floor(r() * FOES.length)
  const b = (a + 1 + Math.floor(r() * (FOES.length - 1))) % FOES.length
  return FOES[floor === 1 ? a : b]
}

/** その階の敵の強さ。挑戦したときのキャラの強さ (強化カード・タスクの体力アップの前) から決める */
export function labEnemy(p: BattleStats, stage: number, seed: number, floor: number): Enemy {
  const s = effectiveStats(p)
  const foe = labFoe(seed, floor)
  const sc = FLOOR_SCALE[Math.min(floor, LAB_FLOORS) - 1]
  // 1 ターンに与えるおよそのダメージ (会心も見込む)
  const perTurn = s.atk * (1 + Math.min(75, s.crit) / 100)
  // 守りの固さ (職業・隠しスキル・セット効果) と毎ターンの回復は、敵の攻撃で打ち消す (回復役だけ楽にならないように)
  const guard = (p.job ?? DEFAULT_JOB).guard * (p.bonus ?? NO_BONUS).guard * setBonus(equippedItems(p)).guard
  // 復活・踏みとどまり・回復のわざを持っていると長期戦に強いので、そのぶん敵の攻撃を上げる
  const tough = (hasEffect(p, 'phoenix') ? 1.45 : 1) * (hasEffect(p, 'guts') ? 1.1 : 1) * ((p.job?.techs ?? []).includes('pray') ? 1.3 : 1)
  const atk = ((s.hp * sc.atk + s.heal) / guard) * tough
  return { stage: Math.max(1, Math.min(stage, MAIN_STAGES)), name: foe.name, icon: foe.icon, hp: Math.max(10, Math.round(perTurn * sc.hp * foe.hp)), atk: Math.max(1, Math.round(atk * foe.atk)) }
}

/** その階のバトルの設定 (持ち越しの体力・回復薬と、強化カード・敵の性格) */
export function labOptions(seed: number, floor: number, boons: string[], hp: number, potions: number): TbOptions {
  const m = runMods(boons)
  const foe = labFoe(seed, floor)
  return { hp, potions, gauge: m.gauge, cdCut: m.cdCut, shields: m.shields, chargeRate: foe.chargeRate, enrage: foe.enrage }
}

/** 階ごとのバトルの seed (同じ迷宮でも階ごとに違う乱数) */
export const floorSeed = (seed: number, floor: number) => (seed + floor * 0x9e3779b1) >>> 0

// ---------- 報酬 ----------
/** 階を突破したときの💰 */
export const labFloorGold = (stage: number, floor: number, boons: string[]) =>
  Math.round(bossGold(Math.min(stage, MAIN_STAGES)) * [0.3, 0.4, 0.7][Math.min(floor, LAB_FLOORS) - 1] * (1 + runMods(boons).gold))

/** 迷宮でしか出ない装備 (4 部位そろうとセット効果) */
export const TIME_GEAR: Record<Slot, string> = { head: '時の冠', body: '時の衣', feet: '時の靴', weapon: '時の剣' }
/** 時の装備のレア度 (SR 以上) */
export const timeGearRarity = (x: number): Rarity => (x < 0.1 ? 'UR' : x < 0.45 ? 'SSR' : 'SR')

/** 踏破の宝箱: 部位の違う時の装備 3 つ (seed で決まるので、選ぶ前に中身が見える) */
export function labChest(seed: number, stage: number): Omit<Item, 'id'>[] {
  const r = rng((seed ^ 0x7f4a7c15) >>> 0)
  const slots: Slot[] = ['head', 'body', 'feet', 'weapon']
  const skip = Math.floor(r() * 4)
  return slots
    .filter((_, i) => i !== skip)
    .map((slot) => {
      const rolled = rollItem(Math.floor(r() * 2 ** 31), Math.min(stage, MAIN_STAGES), timeGearRarity(r()), slot)
      return { ...rolled, name: TIME_GEAR[slot] }
    })
}

/** 迷宮の進み具合 */
export type LabStatus = 'battle' | 'choose' | 'chest' | 'cleared' | 'lost'

/** 画面に返す今日の迷宮 */
export interface LabRunView {
  id: string
  day: string
  status: LabStatus
  floor: number
  boons: string[]
  tasks: number
  /** この階の始めの体力 (バトル中はバトルの体力を見る) */
  hp: number
  maxHp: number
  potions: number
  /** 迷宮で手に入れた💰の合計 */
  gold: number
  enemy: Enemy
  trait: string
  battle: TbState | null
  offers: string[]
  chest: Omit<Item, 'id'>[]
  reward: { item?: Item; gold?: number } | null
}
/** 迷宮の入口 */
export interface LabInfo {
  run: LabRunView | null
  tasksToday: number
  hpBonus: number
  clears: number
  today: { id: string; name: string; status: LabStatus; floor: number; me: boolean }[]
}
