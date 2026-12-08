/**
 * 時の迷宮: 1 日 1 回、どこまで登れるかのローグライク。5 階ごとにボス。
 * - 体力・回復薬は階をまたいで持ち越す。始めの体力は、その日に完了したタスクの数だけ増える
 * - ふつうの階を勝つたびに強化カードを 3 枚から 1 枚選ぶ (重ねがけできるものもある)
 * - ボスの階を勝つと、迷宮でしか出ない「時の装備」を 3 つから 1 つ選べる
 * - 敵は挑む人の強さに合わせ、上の階ほど強くなる。カードの系統をそろえるとシナジー。最高記録はプロフィールに出る
 * どれも seed から決まる純粋な計算 (サーバーと画面で同じ結果になる)
 */
import { DEFAULT_JOB, MAIN_STAGES, NO_BONUS, effectiveStats, effectValues, equippedItems, hasEffect, rng, rollItem, setBonus, type BattleStats, type Enemy, type Item, type Rarity, type Slot } from './game'
import type { TbOptions, TbState } from './turn'

/** 迷宮のバトルのターンの上限 (守りの固い組み合わせでも勝ち切れるよう、ふつうより長い) */
export const LAB_MAX_TURNS = 50
/** ボスは 5 階ごと */
export const LAB_BOSS_EVERY = 5
export const isBossFloor = (floor: number) => floor % LAB_BOSS_EVERY === 0
/** その日に完了したタスク 1 件ごとの体力アップと、数える上限 */
export const LAB_TASK_HP = 0.05
export const LAB_TASK_CAP = 12
export const labTaskHp = (tasks: number) => Math.min(LAB_TASK_CAP, Math.max(0, tasks)) * LAB_TASK_HP

// ---------- 強化カード ----------
export type BoonRarity = 'common' | 'rare' | 'epic'
export const BOON_RARITY_LABEL: Record<BoonRarity, string> = { common: 'ノーマル', rare: 'レア', epic: 'エピック' }

/** カードの系統。同じ系統を 2 枚・4 枚・6 枚そろえるとシナジー (ボーナス) */
export type BoonTag = 'blade' | 'guard' | 'blood' | 'life' | 'time'
export const BOON_TAGS: { id: BoonTag; icon: string; name: string }[] = [
  { id: 'blade', icon: '⚔️', name: '剣' },
  { id: 'guard', icon: '🛡️', name: '盾' },
  { id: 'blood', icon: '🩸', name: '血' },
  { id: 'life', icon: '🌿', name: '癒' },
  { id: 'time', icon: '⏳', name: '時' },
]
export const BOON_TAG_MAP = Object.fromEntries(BOON_TAGS.map((t) => [t.id, t])) as Record<BoonTag, (typeof BOON_TAGS)[number]>

/** 迷宮のあいだだけ効く強化の合計 */
export interface RunMods {
  atk: number // 攻撃 (倍率に加算)
  hp: number // 最大体力 (倍率に加算。マイナスもある)
  crit: number // 会心率 (%)
  critDmg: number // 会心ダメージ
  heal: number // 毎ターンの回復 (最大体力に対する割合)
  guard: number // 受けるダメージを減らす割合
  effects: string[] // 戦闘効果 (スキル・装備の効果と同じ ID)
  cdCut: number // わざの待ち時間
  shields: number // 時の砂 (強攻撃を無効にする回数。バトルごと)
  gauge: number // 始めの必殺ゲージ
  gold: number // 迷宮の💰 (倍率に加算)
  potion: number // 回復薬の効き目 (倍率に加算)
  gaugeRate: number // 必殺ゲージのたまり方 (倍率に加算)
  skill: number // 必殺技の威力 (倍率に加算)
  rewind: number // 次の階に進むたびに回復 (最大体力に対する割合)
}
const NO_MODS: RunMods = { atk: 0, hp: 0, crit: 0, critDmg: 0, heal: 0, guard: 0, effects: [], cdCut: 0, shields: 0, gauge: 0, gold: 0, potion: 0, gaugeRate: 0, skill: 0, rewind: 0 }

export interface Boon {
  id: string
  name: string
  icon: string
  desc: string
  rarity: BoonRarity
  tag: BoonTag
  /** 同じカードを何度も取れる */
  stack?: boolean
  mods?: Partial<RunMods>
  /** 取ったときにすぐ効くもの: 体力を回復 (最大体力に対する割合)・回復薬を増やす */
  healNow?: number
  potions?: number
}

export const BOONS: Boon[] = [
  // ⚔️ 剣: 攻撃・会心・連続攻撃
  { id: 'might', name: '剛力の砂', icon: '💪', desc: '攻撃+15%', rarity: 'common', tag: 'blade', stack: true, mods: { atk: 0.15 } },
  { id: 'focus', name: '集中の砂', icon: '🎯', desc: '会心率+10%', rarity: 'common', tag: 'blade', stack: true, mods: { crit: 10 } },
  { id: 'twin', name: '連撃の時計', icon: '⏱️', desc: '25%で2回攻撃', rarity: 'rare', tag: 'blade', mods: { effects: ['double'] } },
  { id: 'first', name: '先手必勝', icon: '⚡', desc: '1ターン目の攻撃×2', rarity: 'rare', tag: 'blade', mods: { effects: ['first'] } },
  { id: 'eye', name: '鋭い眼', icon: '👁️', desc: '会心ダメージ+50%', rarity: 'rare', tag: 'blade', stack: true, mods: { critDmg: 0.5 } },
  { id: 'chase', name: '追撃の型', icon: '🌪️', desc: '会心のとき、もう一度攻撃（60%の威力）', rarity: 'rare', tag: 'blade', mods: { effects: ['combo'] } },
  { id: 'execute', name: '介錯', icon: '🗡️', desc: '敵の体力が25%以下でダメージ×2', rarity: 'epic', tag: 'blade', mods: { effects: ['finisher'] } },
  { id: 'smash', name: '渾身の一撃', icon: '🔨', desc: '3ターンごとに攻撃×3', rarity: 'epic', tag: 'blade', mods: { effects: ['smash'] } },
  // 🛡️ 盾: 受けるダメージを減らす・返す・かわす
  { id: 'iron', name: '鉄の皮膚', icon: '🪨', desc: '受けるダメージ-12%', rarity: 'common', tag: 'guard', stack: true, mods: { guard: 0.12 } },
  { id: 'bulwark', name: '城塞', icon: '🏰', desc: '最大体力+12%・受けるダメージ-6%', rarity: 'common', tag: 'guard', stack: true, mods: { hp: 0.12, guard: 0.06 }, healNow: 0.12 },
  { id: 'thorn', name: '棘の歯車', icon: '⚙️', desc: '受けたダメージの30%を返す', rarity: 'rare', tag: 'guard', mods: { effects: ['thorns'] } },
  { id: 'mirror', name: '返し刃', icon: '🪞', desc: '受けたダメージの25%を返す（棘の歯車と重なる）', rarity: 'rare', tag: 'guard', mods: { effects: ['counter'] } },
  { id: 'shade', name: '残像', icon: '👥', desc: '15%で攻撃をかわす', rarity: 'rare', tag: 'guard', mods: { effects: ['dodge'] } },
  { id: 'stop', name: '時間停止', icon: '⏸️', desc: '各バトルの最初の3ターン、受けるダメージ-50%', rarity: 'epic', tag: 'guard', mods: { effects: ['barrier'] } },
  // 🩸 血: 吸収・捨て身・踏みとどまり
  { id: 'vamp', name: '吸血の砂', icon: '🩸', desc: '与えたダメージの10%回復', rarity: 'rare', tag: 'blood', mods: { effects: ['lifesteal'] } },
  { id: 'pact', name: '血の契約', icon: '📜', desc: '攻撃+25%・最大体力-12%', rarity: 'common', tag: 'blood', stack: true, mods: { atk: 0.25, hp: -0.12 } },
  { id: 'feast', name: '血の宴', icon: '🍖', desc: '体力を60%回復', rarity: 'common', tag: 'blood', stack: true, healNow: 0.6 },
  { id: 'berserk', name: '狂戦士の砂', icon: '👹', desc: '攻撃+10%。体力が半分以下で攻撃×1.5', rarity: 'epic', tag: 'blood', mods: { atk: 0.1, effects: ['berserk'] } },
  { id: 'guts', name: '不屈の心', icon: '😤', desc: '1度だけ体力1で踏みとどまる（バトルごと）', rarity: 'epic', tag: 'blood', mods: { effects: ['guts'] } },
  // 🌿 癒: 回復・最大体力・回復薬
  { id: 'vigor', name: '活力の砂', icon: '❤️', desc: '最大体力+20%（増えた分も回復）', rarity: 'common', tag: 'life', stack: true, mods: { hp: 0.2 }, healNow: 0.2 },
  { id: 'rest', name: 'ひと休み', icon: '☕', desc: '体力を40%回復', rarity: 'common', tag: 'life', stack: true, healNow: 0.4 },
  { id: 'potion', name: '回復薬', icon: '🧪', desc: '回復薬+1', rarity: 'common', tag: 'life', stack: true, potions: 1 },
  { id: 'herb', name: '薬草学', icon: '🌱', desc: '回復薬の効き目+60%', rarity: 'rare', tag: 'life', stack: true, mods: { potion: 0.6 } },
  { id: 'spring', name: '癒やしの泉', icon: '⛲', desc: '毎ターン最大体力の3%回復（重なる）', rarity: 'rare', tag: 'life', stack: true, mods: { heal: 0.03 } },
  { id: 'pendulum', name: '再生の振り子', icon: '🔄', desc: '毎ターン最大体力の5%回復', rarity: 'rare', tag: 'life', mods: { effects: ['regen'] } },
  { id: 'phoenix', name: '不死鳥の羽', icon: '🪶', desc: '1度だけ体力50%で復活（バトルごと）', rarity: 'epic', tag: 'life', mods: { effects: ['phoenix'] } },
  // ⏳ 時: 必殺技・わざ・時の砂・報酬
  { id: 'spirit', name: '気合の砂', icon: '🔥', desc: '必殺ゲージ50%でバトルが始まる', rarity: 'common', tag: 'time', mods: { gauge: 50 } },
  { id: 'accel', name: '加速の歯車', icon: '⚙️', desc: '必殺ゲージのたまり方+40%', rarity: 'common', tag: 'time', stack: true, mods: { gaugeRate: 0.4 } },
  { id: 'rewind', name: '巻き戻し', icon: '⏪', desc: '次の階に進むたびに体力15%回復', rarity: 'rare', tag: 'time', stack: true, mods: { rewind: 0.15 } },
  { id: 'haste', name: '加速', icon: '💨', desc: 'わざの待ち時間-1', rarity: 'rare', tag: 'time', mods: { cdCut: 1 } },
  { id: 'sand', name: '時の砂', icon: '⏳', desc: '強攻撃を1回だけ無効にする（バトルごと）', rarity: 'rare', tag: 'time', stack: true, mods: { shields: 1 } },
  { id: 'tome', name: '奥義の書', icon: '📖', desc: '必殺技の威力+50%', rarity: 'epic', tag: 'time', stack: true, mods: { skill: 0.5 } },
  { id: 'golden', name: '黄金の砂時計', icon: '🏆', desc: '迷宮の💰×2', rarity: 'epic', tag: 'time', mods: { gold: 1 } },
]
export const BOON_MAP: Record<string, Boon> = Object.fromEntries(BOONS.map((b) => [b.id, b]))

/** 持てるカードは 8 枚まで。いっぱいのときは 1 枚と入れ替えるか、取らずに回復する */
export const LAB_SLOTS = 8
/** カードを取らずに進むときの回復 (最大体力に対する割合) */
export const LAB_SKIP_HEAL = 0.25
/**
 * カードを選んだあとの手持ち。choice が 'skip' なら変わらない。
 * いっぱいのときは discard 番目と入れ替える (いっぱいでないのに discard を渡したら、それも入れ替える)。できなければ null
 */
export function boonsAfterPick(boons: string[], choice: string, discard?: number | null): string[] | null {
  if (choice === 'skip') return boons
  if (discard !== undefined && discard !== null) {
    if (!Number.isInteger(discard) || discard < 0 || discard >= boons.length) return null
    return [...boons.slice(0, discard), ...boons.slice(discard + 1), choice]
  }
  if (boons.length >= LAB_SLOTS) return null
  return [...boons, choice]
}

/** シナジー: 同じ系統のカードを 2 枚・4 枚・6 枚そろえると発動 (6 枚は「極み」) */
export interface Synergy {
  tag: BoonTag
  need: number
  desc: string
  mods: Partial<RunMods>
}
export const SYNERGIES: Synergy[] = [
  { tag: 'blade', need: 2, desc: '攻撃+8%', mods: { atk: 0.08 } },
  { tag: 'blade', need: 4, desc: '攻撃+30%・会心率+15%・会心ダメージ+50%・次の階に進むたびに体力20%回復', mods: { atk: 0.3, crit: 15, critDmg: 0.5, rewind: 0.2 } },
  { tag: 'blade', need: 6, desc: '剣の極み: 攻撃+100%・与えたダメージの10%回復・会心のとき追撃・3ターンごとに攻撃×3・とどめ', mods: { atk: 1, effects: ['lifesteal', 'combo', 'smash', 'finisher'] } },
  { tag: 'guard', need: 2, desc: '受けるダメージ-6%', mods: { guard: 0.06 } },
  { tag: 'guard', need: 4, desc: '受けるダメージ-15%・強攻撃を1回無効（バトルごと）・受けたダメージの30%を返す', mods: { guard: 0.15, shields: 1, effects: ['thorns'] } },
  { tag: 'guard', need: 6, desc: '盾の極み: 受けるダメージ-25%・最大体力+30%・強攻撃をさらに2回無効・15%でかわす・受けたダメージの25%を返す', mods: { guard: 0.25, hp: 0.3, shields: 2, effects: ['dodge', 'counter'] } },
  { tag: 'blood', need: 2, desc: '与えたダメージの10%回復', mods: { effects: ['lifesteal'] } },
  { tag: 'blood', need: 4, desc: '攻撃+30%・1度だけ体力1で踏みとどまる', mods: { atk: 0.3, effects: ['guts'] } },
  { tag: 'blood', need: 6, desc: '血の極み: 攻撃+80%・最大体力+30%・体力が半分以下で攻撃×1.5・1度だけ復活', mods: { atk: 0.8, hp: 0.3, effects: ['berserk', 'phoenix'] } },
  { tag: 'life', need: 2, desc: '毎ターン最大体力の3%回復', mods: { heal: 0.03 } },
  { tag: 'life', need: 4, desc: '1度だけ体力50%で復活・毎ターンさらに4%回復・回復薬の効き目+50%', mods: { effects: ['phoenix'], heal: 0.04, potion: 0.5 } },
  { tag: 'life', need: 6, desc: '癒の極み: 最大体力+60%・毎ターンさらに8%回復・次の階に進むたびに体力40%回復', mods: { hp: 0.6, heal: 0.08, rewind: 0.4 } },
  { tag: 'time', need: 2, desc: '必殺ゲージ+30%で始まる', mods: { gauge: 30 } },
  { tag: 'time', need: 4, desc: 'わざの待ち時間-1・必殺技の威力+80%・必殺ゲージのたまり方+50%・次の階に進むたびに体力20%回復', mods: { cdCut: 1, skill: 0.8, gaugeRate: 0.5, rewind: 0.2 } },
  { tag: 'time', need: 6, desc: '時の極み: 攻撃+30%・必殺ゲージのたまり方+150%・必殺技の威力+150%・強攻撃を1回無効', mods: { atk: 0.3, gaugeRate: 1.5, skill: 1.5, shields: 1 } },
]

/**
 * コンボ: 系統をまたいだ決まったカードの組み合わせ。そろうと強いボーナス。
 * 最初は「？？？」でヒントだけ見え、一度発動させると発見として残る
 */
export interface Combo {
  id: string
  name: string
  icon: string
  pieces: string[]
  desc: string
  /** まだ見つけていないときに出すヒント */
  hint: string
  mods: Partial<RunMods>
}
export const COMBOS: Combo[] = [
  { id: 'vampire', name: '吸血鬼', icon: '🧛', pieces: ['vamp', 'twin', 'chase'], hint: '🩸と⚔️。何度も斬って、そのたびに血を吸う', desc: '攻撃+50%・毎ターン最大体力の7%回復', mods: { atk: 0.5, heal: 0.07 } },
  { id: 'undying', name: '不死身', icon: '🧟', pieces: ['guts', 'phoenix', 'pendulum'], hint: '🩸と🌿。倒れても、また立ち上がる', desc: '受けるダメージ-25%・最大体力+50%', mods: { guard: 0.25, hp: 0.5 } },
  { id: 'chronoblade', name: '時の剣', icon: '🌀', pieces: ['tome', 'smash'], hint: '⏳と⚔️。奥義と渾身の一撃', desc: '必殺技の威力+200%・攻撃+40%', mods: { skill: 2, atk: 0.4 } },
  { id: 'fortress', name: '時の要塞', icon: '🏯', pieces: ['iron', 'sand', 'stop'], hint: '🛡️と⏳。時を止め、砂で守る', desc: '強攻撃を2回無効・受けるダメージ-20%', mods: { shields: 2, guard: 0.2 } },
  { id: 'alchemy', name: '錬金術', icon: '⚗️', pieces: ['herb', 'potion', 'golden'], hint: '🌿と⏳。薬と黄金', desc: '回復薬の効き目+200%・毎ターン最大体力の4%回復・迷宮の💰+50%', mods: { potion: 2, heal: 0.04, gold: 0.5 } },
  { id: 'storm', name: '疾風怒濤', icon: '🌪️', pieces: ['first', 'twin', 'haste'], hint: '⚔️と⏳。先手を取って、休まず攻める', desc: '攻撃+60%・わざの待ち時間-1', mods: { atk: 0.6, cdCut: 1 } },
  { id: 'frenzy', name: '狂乱', icon: '😈', pieces: ['berserk', 'might', 'pact'], hint: '🩸と⚔️。力に身をまかせる', desc: '攻撃+80%', mods: { atk: 0.8 } },
  { id: 'perpetual', name: '永久機関', icon: '♾️', pieces: ['accel', 'spirit', 'focus'], hint: '⏳と⚔️。気合と集中で、ゲージが止まらない', desc: '必殺ゲージのたまり方+200%・会心率+20%・必殺技の威力+50%', mods: { gaugeRate: 2, crit: 20, skill: 0.5 } },
  { id: 'reaper', name: '死神', icon: '💀', pieces: ['execute', 'eye', 'shade'], hint: '⚔️と🛡️。影にひそみ、急所をねらう', desc: '会心率+30%・会心ダメージ+150%', mods: { crit: 30, critDmg: 1.5 } },
  { id: 'payback', name: '倍返し', icon: '🦔', pieces: ['thorn', 'mirror', 'berserk'], hint: '🛡️と🩸。受けた痛みを力に', desc: '攻撃+40%・受けるダメージ-20%', mods: { atk: 0.4, guard: 0.2 } },
  { id: 'fountain', name: '時の泉', icon: '⛲', pieces: ['rewind', 'spring', 'vigor'], hint: '⏳と🌿。時を戻し、泉で癒す', desc: '次の階に進むたびに体力50%回復・毎ターン最大体力の6%回復', mods: { rewind: 0.5, heal: 0.06 } },
  { id: 'bloodmoon', name: '紅い月', icon: '🌕', pieces: ['feast', 'rest', 'pact'], hint: '🩸と🌿。たらふく食べて、よく休む', desc: '最大体力+50%・攻撃+40%', mods: { hp: 0.5, atk: 0.4 } },
]
export const COMBO_MAP: Record<string, Combo> = Object.fromEntries(COMBOS.map((c) => [c.id, c]))
/** そろっているコンボ */
export const activeCombos = (boons: string[]) => COMBOS.filter((c) => c.pieces.every((p) => boons.includes(p)))
/** このカードを取ると、新しくそろうコンボ */
export const combosCompletedBy = (boons: string[], card: string) => {
  const before = new Set(activeCombos(boons).map((c) => c.id))
  return activeCombos([...boons, card]).filter((c) => !before.has(c.id))
}
/** 持っている部品があって、まだそろっていないコンボ (このカードがその部品なら「あと○枚」) */
export const combosInProgress = (boons: string[]) => COMBOS.filter((c) => c.pieces.some((p) => boons.includes(p)) && !c.pieces.every((p) => boons.includes(p)))

/** 系統ごとの枚数 */
export function tagCounts(boons: string[]): Record<BoonTag, number> {
  const c = { blade: 0, guard: 0, blood: 0, life: 0, time: 0 }
  for (const id of boons) {
    const b = BOON_MAP[id]
    if (b) c[b.tag]++
  }
  return c
}
/** 発動しているシナジー */
export const activeSynergies = (boons: string[]) => {
  const c = tagCounts(boons)
  return SYNERGIES.filter((s) => c[s.tag] >= s.need)
}

/** 取った強化カード (と発動しているシナジー) の合計 */
export function runMods(boons: string[]): RunMods {
  const m: RunMods = { ...NO_MODS, effects: [] }
  const add = (x?: Partial<RunMods>) => {
    if (!x) return
    for (const k of ['atk', 'hp', 'crit', 'critDmg', 'heal', 'guard', 'cdCut', 'shields', 'gauge', 'gold', 'potion', 'gaugeRate', 'skill', 'rewind'] as const) m[k] += x[k] ?? 0
    for (const e of x.effects ?? []) if (!m.effects.includes(e)) m.effects.push(e)
  }
  for (const id of boons) add(BOON_MAP[id]?.mods)
  for (const s of activeSynergies(boons)) add(s.mods)
  for (const c of activeCombos(boons)) add(c.mods)
  m.guard = Math.min(0.5, m.guard)
  m.gauge = Math.min(100, m.gauge)
  m.hp = Math.max(-0.5, m.hp)
  m.heal = Math.min(0.12, m.heal)
  m.rewind = Math.min(0.5, m.rewind)
  return m
}

/** 迷宮で戦うときの強さ (キャラの強さ + 強化カード + シナジー + その日のタスクの体力アップ) */
export function labStats(p: BattleStats, boons: string[], tasks: number): BattleStats {
  const m = runMods(boons)
  const b = p.bonus ?? NO_BONUS
  const hpMult = b.hp * (1 + m.hp + labTaskHp(tasks))
  const withHp: BattleStats = { ...p, bonus: { ...b, hp: hpMult } }
  // 毎ターンの回復 (最大体力に対する割合) は、そのときの最大体力から決める
  const heal = m.heal ? Math.round(effectiveStats(withHp).hp * m.heal) : 0
  return {
    ...p,
    bonus: {
      ...b,
      atk: b.atk * (1 + m.atk),
      hp: hpMult,
      crit: b.crit + m.crit,
      critDmg: b.critDmg + m.critDmg,
      heal: b.heal + heal,
      guard: b.guard * (1 - m.guard),
      effects: [...b.effects, ...m.effects.filter((e) => !b.effects.includes(e))],
    },
  }
}

/**
 * 次の階で出る 3 枚 (seed と階で決まる)。もう持っていて重ねられないカードは出ない。
 * 上の階ほどレア・エピックが出やすい。持っている系統のカードは少し出やすい (シナジーを組みやすく)
 */
export function boonOffers(seed: number, floor: number, owned: string[]): string[] {
  const r = rng((seed ^ (floor * 0x51ed27)) >>> 0)
  const deep = Math.min(1, (floor - 1) / 15)
  const weights: Record<BoonRarity, number> = { common: 0.6 - 0.2 * deep, rare: 0.32 + 0.08 * deep, epic: 0.08 + 0.12 * deep }
  const counts = tagCounts(owned)
  const out: string[] = []
  for (let guard = 0; out.length < 3 && guard < 200; guard++) {
    const x = r()
    const rarity: BoonRarity = x < weights.epic ? 'epic' : x < weights.epic + weights.rare ? 'rare' : 'common'
    const pool = BOONS.filter((b) => b.rarity === rarity && !out.includes(b.id) && (b.stack || !owned.includes(b.id)))
    if (!pool.length) continue
    // 持っている系統は少し出やすい (系統をしぼるとシナジーをそろえやすい)。
    // 作りかけのコンボの残りの部品も少し出やすい (狙って組めるように。ただし選ぶのは自分)
    const wanted = new Set(combosInProgress(owned).flatMap((c) => c.pieces.filter((p) => !owned.includes(p))))
    const w = pool.map((b) => 1 + 0.6 * counts[b.tag] + (wanted.has(b.id) ? 1.5 : 0))
    let pick = r() * w.reduce((a, v) => a + v, 0)
    let i = 0
    while (pick >= w[i] && i < pool.length - 1) pick -= w[i++]
    out.push(pool[i].id)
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
/** 5 階ごとのボス (順に入れかわる) */
export const LAB_BOSSES: LabFoe[] = [
  { id: 'chronos', name: '時の番人クロノス', icon: '🕰️', trait: 'よく力をため、体力が半分を切ると怒って攻撃が上がる', hp: 1, atk: 1, chargeRate: 0.4, enrage: 0.25 },
  { id: 'dragon', name: '時喰らいの竜', icon: '🐲', trait: '体力がとても多く、怒ると手がつけられない', hp: 1.2, atk: 0.95, chargeRate: 0.3, enrage: 0.35 },
  { id: 'witch', name: '永劫の魔女', icon: '🧙‍♀️', trait: '何度も力をためて強攻撃を放つ', hp: 0.9, atk: 1.05, chargeRate: 0.55, enrage: 0.15 },
  { id: 'king', name: '終わりなき王', icon: '👑', trait: '攻守ともに最強。体力が半分を切ると本気を出す', hp: 1.1, atk: 1.1, chargeRate: 0.4, enrage: 0.3 },
]
export const LAB_BOSS = LAB_BOSSES[0]

/**
 * 階の強さ。敵は挑む人の今の強さ (レベル・装備・職業・スキル) に合わせて作る:
 * 体力 = 1 ターンに与えるおよそのダメージ × LAB_HP0 × 伸び(階)
 * 攻撃 = (最大体力 × LAB_ATK0 × 伸び(階) + 毎ターンの回復) ÷ 守りの固さ
 * 伸びは下の階ではゆるやかで、上の階ほど急になる (強化カードを集めつづけても、どこかで止まる)。ボスの階はさらに強い。だれでも同じくらいの階まで登れ、あとは強化カードの選び方と作戦しだい
 */
export const LAB_HP0 = 3.6
export const LAB_ATK0 = 0.09
/** 階による伸び: exp(a × (階-1) + b × (階-1)^2) */
const growth = (floor: number, a: number, b: number) => Math.exp(a * (floor - 1) + b * (floor - 1) ** 2)
export const labHpGrowth = (floor: number) => growth(floor, 0.085, 0.0012)
export const labAtkGrowth = (floor: number) => growth(floor, 0.055, 0.0008)
const BOSS_HP = 1.15
const BOSS_ATK = 1
/** 守り・粘りの効果 (持っていると敵の攻撃を上げる) と、攻めの効果 (敵の体力を上げる) */
const SUSTAIN_FX: [string, number][] = [
  ['phoenix', 1.3], ['guts', 1.1], ['regen', 1.12], ['lifesteal', 1.1], ['wall', 1.08], ['barrier', 1.06], ['dodge', 1.08], ['thorns', 1.04], ['counter', 1.04],
]
const OFFENSE_FX: [string, number][] = [
  ['double', 1.12], ['combo', 1.1], ['smash', 1.15], ['finisher', 1.1], ['first', 1.06], ['berserk', 1.08], ['critup', 1.08],
]

/** floor 階の敵の種類の番号 (同じ敵が 2 階続かないように、1 階から順に決める) */
function foeIndex(seed: number, floor: number) {
  let prev = -1
  let idx = 0
  for (let f = 1; f <= floor; f++) {
    if (isBossFloor(f)) continue
    idx = Math.floor(rng((seed ^ Math.imul(f, 0x2545f491)) >>> 0)() * FOES.length)
    if (idx === prev) idx = (idx + 1) % FOES.length
    prev = idx
  }
  return idx
}

/** その階の敵 (ふつうの階は日替わりの敵、5 階ごとにボス) */
export function labFoe(seed: number, floor: number): LabFoe {
  if (isBossFloor(floor)) return LAB_BOSSES[(floor / LAB_BOSS_EVERY - 1) % LAB_BOSSES.length]
  return FOES[foeIndex(seed, floor)]
}

/** その階の敵の強さ。挑む人の強さ (強化カード・タスクの体力アップの前) と階で決まる */
export function labEnemy(p: BattleStats, seed: number, floor: number): Enemy {
  const st = effectiveStats(p)
  const foe = labFoe(seed, floor)
  const boss = isBossFloor(floor)
  // 1 ターンに与えるおよそのダメージ (会心率と会心ダメージも見込む)
  const fx = effectValues(p)
  const critMult = 2 + (hasEffect(p, 'critup') ? 0.5 : 0) + (fx.critdmg ?? 0) + (p.job ?? DEFAULT_JOB).critDmg + (p.bonus ?? NO_BONUS).critDmg + setBonus(equippedItems(p)).critDmg
  // (会心は運しだいで、打たれ弱い職業も多いので、見込みは 7 割にとどめる)
  const perTurn = st.atk * (1 + (Math.min(75, st.crit) / 100) * (critMult - 1) * 0.7)
  // 守りの固さ (職業・隠しスキル・セット効果) と毎ターンの回復は、敵の攻撃で打ち消す (回復役だけ楽にならないように)
  const guard = (p.job ?? DEFAULT_JOB).guard * (p.bonus ?? NO_BONUS).guard * setBonus(equippedItems(p)).guard
  // スキル・装備・職業の戦闘効果も強さに数える: 守り・粘りの効果は敵の攻撃を、攻めの効果は敵の体力を上げる
  const tough = SUSTAIN_FX.reduce((a, [id, v]) => a * (hasEffect(p, id) ? v : 1), (p.job?.techs ?? []).includes('pray') ? 1.2 : 1)
  const sharp = OFFENSE_FX.reduce((a, [id, v]) => a * (hasEffect(p, id) ? v : 1), 1)
  // 上位職・複合職は、わざ・必殺技が強いぶん敵も強く
  const tier = [1, 1, 1.08, 1.18][p.job?.tier ?? 1]
  const hp = perTurn * sharp * tier * LAB_HP0 * labHpGrowth(floor) * foe.hp * (boss ? BOSS_HP : 1)
  const atk = ((st.hp * LAB_ATK0 * labAtkGrowth(floor) + st.heal) / guard) * tough * tier * foe.atk * (boss ? BOSS_ATK : 1)
  return { stage: Math.min(MAIN_STAGES, floor), name: foe.name, icon: foe.icon, hp: Math.max(10, Math.round(hp)), atk: Math.max(1, Math.round(atk)) }
}

/** その階のバトルの設定 (持ち越しの体力・回復薬と、強化カード・敵の性格) */
export function labOptions(seed: number, floor: number, boons: string[], hp: number, potions: number): TbOptions {
  const m = runMods(boons)
  const foe = labFoe(seed, floor)
  return { hp, potions, gauge: m.gauge, cdCut: m.cdCut, shields: m.shields, chargeRate: foe.chargeRate, enrage: foe.enrage, potionMult: 1 + m.potion, gaugeMult: 1 + m.gaugeRate, skillMult: 1 + m.skill, maxTurns: LAB_MAX_TURNS }
}

/** 階ごとのバトルの seed (同じ迷宮でも階ごとに違う乱数) */
export const floorSeed = (seed: number, floor: number) => (seed + floor * 0x9e3779b1) >>> 0

// ---------- 報酬 ----------
/** 階を突破したときの💰 (上の階ほど多い) */
export const labFloorGold = (floor: number, boons: string[]) => Math.round((30 + floor * 15) * (isBossFloor(floor) ? 3 : 1) * (1 + runMods(boons).gold))

/** 迷宮でしか出ない装備 (4 部位そろうとセット効果) */
export const TIME_GEAR: Record<Slot, string> = { head: '時の冠', body: '時の衣', feet: '時の靴', weapon: '時の剣' }
/** 時の装備のレア度 (SR 以上。上の階のボスほど UR が出やすい) */
export const timeGearRarity = (x: number, floor = LAB_BOSS_EVERY): Rarity => {
  const ur = Math.min(0.35, 0.06 + 0.012 * floor)
  return x < ur ? 'UR' : x < ur + 0.35 ? 'SSR' : 'SR'
}

/** ボスの宝箱: 部位の違う時の装備 3 つ (seed と階で決まるので、選ぶ前に中身が見える) */
export function labChest(seed: number, stage: number, floor: number): Omit<Item, 'id'>[] {
  const r = rng((seed ^ 0x7f4a7c15 ^ Math.imul(floor, 0x9e3779b1)) >>> 0)
  const slots: Slot[] = ['head', 'body', 'feet', 'weapon']
  const skip = Math.floor(r() * 4)
  return slots
    .filter((_, i) => i !== skip)
    .map((slot) => {
      const rolled = rollItem(Math.floor(r() * 2 ** 31), Math.min(stage, MAIN_STAGES), timeGearRarity(r(), floor), slot)
      return { ...rolled, name: TIME_GEAR[slot] }
    })
}

/** 迷宮の進み具合 */
/** cleared は前の 3 階建てのときの記録 (いまは使わない) */
export type LabStatus = 'battle' | 'choose' | 'chest' | 'cleared' | 'lost'

/** 画面に返す今日の迷宮 */
export interface LabRunView {
  id: string
  day: string
  status: LabStatus
  floor: number
  /** 自己ベスト (突破した階) */
  best: number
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
  /** この迷宮で手に入れたもの (ボスの宝箱)。item は前の 3 階建てのときの記録 */
  reward: { items?: Item[]; item?: Item; gold?: number } | null
}
/** 迷宮の入口 */
export interface LabInfo {
  run: LabRunView | null
  tasksToday: number
  hpBonus: number
  /** 見つけたコンボ */
  combos: string[]
  /** 自己ベスト (突破した階) */
  best: number
  /** みんなの最高記録 (高い順) */
  ranking: { id: string; name: string; best: number; me: boolean }[]
  today: { id: string; name: string; status: LabStatus; floor: number; me: boolean }[]
}
