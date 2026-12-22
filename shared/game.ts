// ゲームのルール。サーバー (実際の判定) とフロント (勝率の目安表示) の両方で使う純粋関数のみ。
// 上位職の定義はサーバー側 (worker/jobs.ts) だけに置き、解放されたものだけをプレイヤー状態に含めて返す

export type StatKey = 'atk' | 'hp' | 'crit' | 'heal'
export type Weight = 'S' | 'M' | 'L' | 'XL'
export type Branch = 'warrior' | 'guardian' | 'sage'
export type Slot = 'head' | 'body' | 'feet' | 'weapon'
export type Rarity = 'N' | 'R' | 'SR' | 'SSR' | 'UR'

export interface Item {
  id: string
  slot: Slot
  name: string
  icon: string
  rarity: Rarity
  atk: number
  hp: number
  crit: number
  heal: number
  effect: string | null
  /** 強化段階 (+1〜+10) */
  plus?: number
  /** 強化する前の強さ (今の強さ = base × 1.03^plus) */
  base?: Pick<Item, 'atk' | 'hp' | 'crit' | 'heal'>
  /** お気に入り (合成の素材にしない・売れない) */
  favorite?: boolean
}

/** 冒険職。倍率は最終ステータスにかかる */
export interface JobDef {
  id: string
  name: string
  icon: string
  desc: string
  tier: 1 | 2 | 3 // 1 基本職 / 2 上位職 / 3 複合職 (上位職 2 つを育てると現れる隠し職業)
  atk: number // 攻撃の倍率
  hp: number // 体力の倍率
  crit: number // 会心率 (加算 %)
  heal: number // 回復の倍率
  healAdd: number // 毎ターン回復 (加算)
  guard: number // 受けるダメージの倍率
  critDmg: number // 会心ダメージ倍率 (加算)
  /** 職業そのものが持つ戦闘効果 (装備の効果・スキルと同じ ID)。複合職だけが持つ */
  effects?: string[]
  /** ターン制バトルで使えるわざ (shared/turn.ts の TECHS) と必殺技 (SPECIALS) */
  techs?: string[]
  special?: string
  /** 得意な武器の種類。装備している武器が得意武器なら攻撃 +FAV_WEAPON_ATK */
  weapons?: WeaponKind[]
  /** マスター報酬 (職業Lv MASTER_HALF で半分、Lv30 で全部が、どの職業でも永久に効く) */
  master?: MasterReward
}

export interface JobProgress {
  id: string
  name: string
  icon: string
  desc: string
  tier: 1 | 2 | 3 // 1 基本職 / 2 上位職 / 3 複合職 (上位職 2 つを育てると現れる隠し職業)
  xp: number
  level: number
  current: number
  next: number
  max: boolean
  weapons?: WeaponKind[]
  /** マスター報酬の中身 (Lv30 のときの全部) と、今の段階 (0 まだ / 1 半分 / 2 全部) */
  master?: { text: string; stage: 0 | 1 | 2 }
  /** 強さの目安 (☆1〜5、0.5 刻み)。npm run sim:jobs の「勝てるステージ」から決めている */
  stars?: number
}

export interface PlayerState {
  xp: number
  stats: Record<StatKey, number> // 振り分けたポイント数
  skills: string[]
  stage: number // 次に挑むステージ (1 始まり)
  gold: number
  items: Item[]
  equipped: Partial<Record<Slot, string>> // スロット → 装備中のアイテム ID
  job: JobDef
  jobLevel: number
  jobs: JobProgress[] // 選べる職業 (未解放の上位職は含まない)
  lockedJobs?: number // まだ見つかっていない職業の数 (中身は見せない)
  secretSkills: SecretSkillView[] // 解放済みの隠しスキル (条件を満たしたものだけ)
  lockedSecrets?: number // まだ見つかっていない隠しスキルの数 (中身は見せない)
  bonus: Bonus // 習得済みの隠しスキルの効果の合計
  skin?: string | null // 見た目 (null = Google の写真)
  title?: string | null // 名前の横に出す称号 (実績の ID)
  streak?: number // 今の連続日数
  achievements?: { id: string; at: number }[] // 取った実績
  pet?: string | null // 連れているペット
  boostLeft?: number // XP 2 倍チケットの残り回数
  invExtra?: number // ショップで増やした持ち物の枠
  ownedSkins?: string[] // ゴールドで買ったスキン
  treated?: boolean // 今日もう差し入れをした
  bonusSp?: number // SP のタネで増えた SP
  seedWeek?: string | null // ショップで最後に SP のタネを買った週 (月曜の日付)
  petLevels?: Record<string, number> // ペットの ★ (無いものは ★1)
  petNames?: Record<string, string> // 自分で付けたペットの名前
  labBest?: number // 時の迷宮の最高記録 (突破した階)
  urPity?: number // 宝箱で最後に UR が出てから開けた回数 (UR_PITY 回目で UR 確定)
  codexClaimed?: number // 図鑑のご褒美を受け取った数
  masterTotal?: MasterReward // マスター報酬の合計 (戦闘の分は bonus に入っている。XP・ゴールドはタスク完了時に足す)
}

/** 持てる装備の数 (ショップで増やした分を含む) */
export const invMax = (p: Pick<PlayerState, 'invExtra'>) => INVENTORY_MAX + (p.invExtra ?? 0)

/** 隠しスキルの効果。中身 (名前・条件) はサーバーだけが知っていて、フロントには数値だけが届く */
export interface Bonus {
  atk: number // 攻撃の倍率
  hp: number // 体力の倍率
  crit: number // 会心率 (加算)
  critDmg: number // 会心ダメージ (加算)
  heal: number // 毎ターン回復 (加算)
  guard: number // 受けるダメージの倍率
  xp: number // タスク XP (加算倍率)
  gold: number // タスクのゴールド (加算倍率)
  effects: string[] // 戦闘効果 (装備の効果と同じ ID)
}
export const NO_BONUS: Bonus = { atk: 1, hp: 1, crit: 0, critDmg: 0, heal: 0, guard: 1, xp: 0, gold: 0, effects: [] }

export interface SecretSkillView {
  id: string
  name: string
  desc: string
  cost: number
  combo: string // 例: 「集中 × 結界」
  owned: boolean
}

export type BattleStats = Pick<PlayerState, 'stats' | 'skills'> &
  Partial<Pick<PlayerState, 'items' | 'equipped' | 'job' | 'jobLevel' | 'bonus'>>

// ---------- 冒険職 (基本職) ----------
export const BASE_JOBS: JobDef[] = [
  { id: 'warrior', name: '戦士', icon: '⚔️', desc: '攻撃と体力のバランスが良い', tier: 1, atk: 1.2, hp: 1.1, crit: 0, heal: 1, healAdd: 0, guard: 1, critDmg: 0, techs: ['twin'], special: 'sword', weapons: ['sword', 'axe'], master: { atk: 0.04 } },
  { id: 'knight', name: '騎士', icon: '🛡️', desc: '体力が高く、受けるダメージ-12%', tier: 1, atk: 1.1, hp: 1.3, crit: 0, heal: 1, healAdd: 0, guard: 0.88, critDmg: 0, techs: ['bash'], special: 'aegis', weapons: ['sword', 'hammer'], master: { hp: 0.04 } },
  { id: 'thief', name: '盗賊', icon: '🗡️', desc: '会心率+18%、会心ダメージ+40%', tier: 1, atk: 1.15, hp: 1.05, crit: 18, heal: 1, healAdd: 0, guard: 1, critDmg: 0.4, techs: ['stab'], special: 'shadow', weapons: ['dagger'], master: { crit: 4 } },
  { id: 'cleric', name: '僧侶', icon: '✨', desc: '毎ターンの回復が大きい', tier: 1, atk: 1.05, hp: 1.15, crit: 0, heal: 1.45, healAdd: 4, guard: 1, critDmg: 0, techs: ['pray'], special: 'bless', weapons: ['staff', 'hammer'], master: { heal: 2 } },
  { id: 'mage', name: '魔法使い', icon: '🪄', desc: '攻撃力がとても高いが打たれ弱い', tier: 1, atk: 1.55, hp: 0.8, crit: 8, heal: 1, healAdd: 0, guard: 1, critDmg: 0, techs: ['fire'], special: 'meteor', weapons: ['staff'], master: { atk: 0.04 } },
  { id: 'lancer', name: '槍兵', icon: '🐎', desc: '体力が高く、会心も少しある。槍の扱いがうまい', tier: 1, atk: 1.15, hp: 1.2, crit: 4, heal: 1, healAdd: 0, guard: 1, critDmg: 0, techs: ['pierce'], special: 'dragon', weapons: ['spear'], master: { hp: 0.04 } },
  { id: 'archer', name: '弓使い', icon: '🏹', desc: '会心率+14%。離れて戦うので少し打たれ弱い', tier: 1, atk: 1.3, hp: 0.95, crit: 14, heal: 1, healAdd: 0, guard: 1, critDmg: 0.2, techs: ['volley'], special: 'arrows', weapons: ['bow'], master: { crit: 4 } },
  { id: 'bard', name: '吟遊詩人', icon: '🎻', desc: '歌で自分を強くする。受けるダメージ-5%、少し回復', tier: 1, atk: 1.05, hp: 1.1, crit: 0, heal: 1.2, healAdd: 2, guard: 0.95, critDmg: 0, techs: ['cheer'], special: 'aria', weapons: ['bow', 'staff'], master: { xp: 0.04 } },
]
export const DEFAULT_JOB = BASE_JOBS[0]

// ---------- 得意武器 ----------
/** 得意武器を装備しているときの攻撃の上乗せ */
export const FAV_WEAPON_ATK = 0.15
/** 今の職業の得意武器を装備しているか */
export function favWeapon(p: Pick<BattleStats, 'items' | 'equipped' | 'job'>) {
  const w = (p.items ?? []).find((i) => i.id === p.equipped?.weapon)
  return !!w && isFavWeapon(p.job ?? DEFAULT_JOB, w)
}
export const isFavWeapon = (job: Pick<JobDef, 'weapons'>, item: Pick<Item, 'slot' | 'name'>) => item.slot === 'weapon' && !!job.weapons?.includes(weaponKind(item.name))
export const weaponsText = (w: WeaponKind[] | undefined) => (w ?? []).map((k) => WEAPON_KINDS[k].label).join('・')

// ---------- マスター報酬 ----------
/** 職業ごとのマスター報酬。atk・hp は倍率への加算、crit は会心率 (%)、heal は毎ターン回復、guard は受けるダメージの減り、xp・gold はタスクの上乗せ */
export interface MasterReward {
  atk?: number
  hp?: number
  crit?: number
  critDmg?: number
  heal?: number
  guard?: number
  xp?: number
  gold?: number
}
/** この職業Lvで半分、JOB_LEVEL_MAX で全部 */
export const MASTER_HALF = 15
export const masterStage = (level: number): 0 | 1 | 2 => (level >= JOB_LEVEL_MAX ? 2 : level >= MASTER_HALF ? 1 : 0)
const MASTER_KEYS = ['atk', 'hp', 'crit', 'critDmg', 'heal', 'guard', 'xp', 'gold'] as const
/** 職業ごとの (マスター報酬, 職業Lv) から、今効いているマスター報酬の合計 */
export function masterTotal(list: { master?: MasterReward; level: number }[]): MasterReward {
  const out: MasterReward = {}
  for (const { master, level } of list) {
    const rate = [0, 0.5, 1][masterStage(level)]
    if (!master || !rate) continue
    for (const k of MASTER_KEYS) if (master[k]) out[k] = Math.round(((out[k] ?? 0) + master[k]! * rate) * 1000) / 1000
  }
  return out
}
const mPct = (v: number) => `${Math.round(v * 1000) / 10}%`
const mNum = (v: number) => `${Math.round(v * 10) / 10}`
/** マスター報酬の説明 (例: 攻撃+4%・会心+4%) */
export function masterText(m: MasterReward | undefined) {
  if (!m) return ''
  const out: string[] = []
  if (m.atk) out.push(`攻撃+${mPct(m.atk)}`)
  if (m.hp) out.push(`体力+${mPct(m.hp)}`)
  if (m.crit) out.push(`会心+${mNum(m.crit)}%`)
  if (m.critDmg) out.push(`会心ダメージ+${mPct(m.critDmg)}`)
  if (m.heal) out.push(`回復+${mNum(m.heal)}/ターン`)
  if (m.guard) out.push(`受けるダメージ-${mPct(m.guard)}`)
  if (m.xp) out.push(`タスクのXP+${mPct(m.xp)}`)
  if (m.gold) out.push(`タスクのゴールド+${mPct(m.gold)}`)
  return out.join('・')
}

/** 職業レベル: その職業で獲得した XP で上がる */
export const jobXpForNext = (level: number) => 30 + (level - 1) * 15
export const JOB_LEVEL_MAX = 30
export function jobLevelInfo(xp: number) {
  let level = 1
  let rest = Math.max(0, xp)
  while (level < JOB_LEVEL_MAX && rest >= jobXpForNext(level)) {
    rest -= jobXpForNext(level)
    level++
  }
  // 上限ではバーを満タンにする
  if (level >= JOB_LEVEL_MAX) return { level, current: 1, next: 1, max: true }
  return { level, current: rest, next: jobXpForNext(level), max: false }
}
/** 熟練度: 今の職業のレベル 1 ごとに攻撃・体力 +1%。MAX (Lv30) で +30% */
export const masteryBonus = (jobLevel: number) => (jobLevel >= JOB_LEVEL_MAX ? 30 : Math.max(0, jobLevel - 1)) / 100

// ---------- レベル ----------
export const SP_PER_LEVEL = 3
/** level → level+1 に必要な XP */
export const xpForNext = (level: number) => 40 + (level - 1) * 20

export function levelInfo(xp: number) {
  let level = 1
  let rest = Math.max(0, xp)
  while (rest >= xpForNext(level)) {
    rest -= xpForNext(level)
    level++
  }
  return { level, current: rest, next: xpForNext(level) }
}

export function spInfo(p: Pick<PlayerState, 'xp' | 'stats' | 'skills'> & Partial<Pick<PlayerState, 'secretSkills' | 'bonusSp'>>) {
  const { level } = levelInfo(p.xp)
  const total = (level - 1) * SP_PER_LEVEL + (p.bonusSp ?? 0)
  const spentStats = Object.values(p.stats).reduce((a, b) => a + b, 0)
  const secretCost = (id: string) => p.secretSkills?.find((s) => s.id === id)?.cost ?? 0
  const spentSkills = p.skills.reduce((a, id) => a + (SKILL_MAP[id]?.cost ?? secretCost(id)), 0)
  return { total, spent: spentStats + spentSkills, free: total - spentStats - spentSkills }
}

// ---------- ステータス ----------
export const STATS: { key: StatKey; label: string; unit: string; per: number; base: number }[] = [
  { key: 'atk', label: '攻撃', unit: '', per: 2, base: 6 },
  { key: 'hp', label: '体力', unit: '', per: 10, base: 50 },
  { key: 'crit', label: '会心', unit: '%', per: 2, base: 5 },
  { key: 'heal', label: '回復', unit: '/ターン', per: 2, base: 0 },
]

export function equippedItems(p: Partial<Pick<PlayerState, 'items' | 'equipped'>>): Item[] {
  const ids = Object.values(p.equipped ?? {})
  return (p.items ?? []).filter((i) => ids.includes(i.id))
}

/** スキルと装備の効果をまとめて判定 */
export function hasEffect(p: BattleStats, id: string) {
  return p.skills.includes(id) || equippedItems(p).some((i) => i.effect === id) || !!p.bonus?.effects.includes(id) || !!p.job?.effects?.includes(id)
}

export const CRIT_CAP = 75

export function effectiveStats(p: BattleStats) {
  const gear = equippedItems(p)
  const job = p.job ?? DEFAULT_JOB
  const m = 1 + masteryBonus(p.jobLevel ?? 1)
  const raw = (k: StatKey) => {
    const s = STATS.find((x) => x.key === k)!
    return s.base + s.per * (p.stats[k] ?? 0) + gear.reduce((a, i) => a + i[k], 0)
  }
  const b = p.bonus ?? NO_BONUS
  const sb = setBonus(gear)
  const fav = favWeapon(p) ? 1 + FAV_WEAPON_ATK : 1
  return {
    atk: Math.round(raw('atk') * job.atk * m * b.atk * sb.atk * fav),
    hp: Math.round(raw('hp') * job.hp * m * b.hp * sb.hp),
    crit: Math.min(CRIT_CAP, raw('crit') + job.crit + b.crit + sb.crit),
    heal: Math.round(raw('heal') * job.heal + job.healAdd + b.heal),
  }
}

// ---------- スキル ----------
export interface Skill {
  id: string
  branch: Branch
  name: string
  desc: string
  cost: number
  requires?: string
}

export const BRANCHES: { key: Branch; label: string; icon: string }[] = [
  { key: 'warrior', label: '攻撃', icon: '⚔️' },
  { key: 'guardian', label: '守護', icon: '🛡️' },
  { key: 'sage', label: '知恵', icon: '📜' },
]

export const SKILLS: Skill[] = [
  { id: 'double', branch: 'warrior', name: '連撃', desc: '25%の確率で2回攻撃', cost: 2 },
  { id: 'smash', branch: 'warrior', name: '渾身の一撃', desc: '3ターンごとに攻撃×3', cost: 3, requires: 'double' },
  { id: 'critup', branch: 'warrior', name: '会心強化', desc: '会心ダメージ+50%', cost: 4, requires: 'smash' },
  { id: 'berserk', branch: 'warrior', name: '背水の陣', desc: 'HPが半分以下で攻撃×1.5', cost: 4, requires: 'critup' },
  { id: 'combo', branch: 'warrior', name: '追撃', desc: '会心のとき、もう一度攻撃 (60%)', cost: 5, requires: 'berserk' },
  { id: 'finisher', branch: 'warrior', name: 'とどめ', desc: '敵のHPが25%以下でダメージ×2', cost: 6, requires: 'combo' },
  { id: 'wall', branch: 'guardian', name: '鉄壁', desc: '受けるダメージ-20%', cost: 2 },
  { id: 'regen', branch: 'guardian', name: '自己再生', desc: '毎ターン最大HPの5%回復', cost: 3, requires: 'wall' },
  { id: 'guts', branch: 'guardian', name: '不屈', desc: '1度だけHP1で踏みとどまる', cost: 4, requires: 'regen' },
  { id: 'counter', branch: 'guardian', name: 'カウンター', desc: '受けたダメージの25%を返す', cost: 4, requires: 'guts' },
  { id: 'barrier', branch: 'guardian', name: '結界', desc: '最初の3ターン、受けるダメージ-50%', cost: 5, requires: 'counter' },
  { id: 'phoenix', branch: 'guardian', name: '不死鳥', desc: '1度だけHP50%で復活', cost: 6, requires: 'barrier' },
  { id: 'early', branch: 'sage', name: '早起きの加護', desc: '朝10時までの完了でXP+20%', cost: 2 },
  { id: 'focus', branch: 'sage', name: '集中', desc: '1日5件目以降の完了でXP+30%', cost: 3, requires: 'early' },
  { id: 'ai', branch: 'sage', name: '分解の達人', desc: 'AIで作ったタスクのXP+10%', cost: 2, requires: 'early' },
  { id: 'streak', branch: 'sage', name: '継続は力', desc: '前日も完了していればXP+15%', cost: 3, requires: 'focus' },
  { id: 'goldsmith', branch: 'sage', name: '錬金術', desc: 'タスクのゴールド+30%', cost: 4, requires: 'ai' },
  { id: 'scholar', branch: 'sage', name: '博識', desc: 'タスクのXP+15%', cost: 6, requires: 'streak' },
]
export const SKILL_MAP: Record<string, Skill> = Object.fromEntries(SKILLS.map((s) => [s.id, s]))

export function canLearn(p: Pick<PlayerState, 'xp' | 'stats' | 'skills'>, id: string): string | null {
  const s = SKILL_MAP[id]
  if (!s) return '存在しないスキル'
  if (p.skills.includes(id)) return '習得済み'
  if (s.requires && !p.skills.includes(s.requires)) return `「${SKILL_MAP[s.requires].name}」が必要`
  if (spInfo(p).free < s.cost) return 'SPが足りません'
  return null
}

// ---------- 敵 ----------
export interface Enemy {
  stage: number
  name: string
  icon: string
  hp: number
  atk: number
}

/** 最初から見えるステージ (第1〜3章) */
export const OPEN_STAGES = 30
/** ステージの数。OPEN_STAGES より先はシークレット (地図には倒したボスと次のボスだけが出る)。その先は無限の塔 */
export const MAIN_STAGES = 100
export const isSecretStage = (n: number) => n > OPEN_STAGES && n <= MAIN_STAGES
/** 10 ステージごとに章が変わる。10 の倍数は章ボス。31〜100 はシークレット */
const BOSS_NAMES: [string, string][] = [
  ['スライム', '💧'], ['ゴブリン', '👺'], ['オオカミ', '🐺'], ['ゴーレム', '🗿'], ['魔術師', '🧙'],
  ['ワイバーン', '🦅'], ['騎士団長', '🤺'], ['ドラゴン', '🐲'], ['堕天使', '👼'], ['魔王', '😈'],
  ['キノコ王', '🍄'], ['大ダコ', '🐙'], ['サソリ王', '🦂'], ['雪男', '☃️'], ['吸血鬼', '🧛'],
  ['ゾンビ将軍', '🧟'], ['一つ目巨人', '👁️'], ['クラーケン', '🦑'], ['雷神', '🌩️'], ['冥王', '💀'],
  ['機械兵', '🤖'], ['炎の精霊', '🔥'], ['氷の女王', '🧊'], ['大樹の番人', '🌳'], ['海竜', '🐉'],
  ['宇宙人', '👽'], ['時の番人', '⌛'], ['影の王', '🌑'], ['星の巨人', '🌠'], ['終焉の竜', '🌋'],
  // ここからシークレット (31〜100)
  ['嵐の精霊', '🌪️'], ['砂漠の王', '🐪'], ['マンモス', '🦣'], ['鬼', '👹'], ['大蛇', '🐍'], ['大猿', '🦍'], ['大バッタ', '🦗'], ['骸骨騎士', '☠️'], ['幽霊船長', '🏴‍☠️'], ['深淵の魔王', '👿'],
  ['呪いの人形', '🪆'], ['大コウモリ', '🦇'], ['毒グモ', '🕷️'], ['巨大ガニ', '🦀'], ['サメ王', '🦈'], ['クジャク姫', '🦚'], ['雪女', '❄️'], ['雷獣', '⚡'], ['岩の巨人', '🪨'], ['天空城の主', '🏯'],
  ['からくり人形', '🎎'], ['ピエロ', '🤡'], ['ガマ仙人', '🐸'], ['ユニコーン', '🦄'], ['怪鳥', '🦤'], ['サイボーグ', '🦾'], ['謎の円盤', '🛸'], ['隕石の魔物', '☄️'], ['宇宙クジラ', '🐋'], ['銀河の王', '🌌'],
  ['悪夢', '😱'], ['鏡の魔人', '🪞'], ['時計仕掛けの竜', '⏰'], ['歯車の巨人', '⚙️'], ['黒騎士', '🗡️'], ['魔女', '🧙‍♀️'], ['影法師', '👤'], ['双頭の犬', '🐕'], ['炎の魔獣', '🦁'], ['冥界の女王', '👸'],
  ['古代兵器', '🏺'], ['アンモナイト', '🐚'], ['暴君竜', '🦖'], ['首長竜', '🦕'], ['溶岩魔人', '💥'], ['氷河の巨人', '🏔️'], ['樹海の主', '🌲'], ['毒の沼', '🦠'], ['雷雲の王', '⛈️'], ['天変地異', '🌀'],
  ['夢喰い', '🌙'], ['星獣', '⭐'], ['太陽の化身', '☀️'], ['月の女神', '🌕'], ['時空の旅人', '🧭'], ['ブラックホール', '🕳️'], ['光の天使', '😇'], ['闇の使徒', '🦹'], ['神の門番', '⛩️'], ['創造神', '✨'],
  ['終末の騎士', '🏇'], ['虚無', '⚫'], ['混沌', '🎭'], ['無限', '♾️'], ['原初の竜', '🦎'], ['世界樹', '🎋'], ['最後の審判', '⚖️'], ['運命の糸', '🧶'], ['神々の黄昏', '🌅'], ['真・終焉', '👑'],
]

/** ボスの強さ。序盤はすぐ勝て、章が進むほど伸びる */
export const bossHp = (n: number) => Math.round(30 * Math.pow(n, 1.75))
export const bossAtk = (n: number) => Math.round(4 * Math.pow(n, 1.25))

/** シークレットのステージ (31〜100) の強さ。30 からなめらかにつながり、ゆるやかに強くなる */
const secretHp = (n: number) => Math.round(bossHp(OPEN_STAGES) * Math.pow(n / OPEN_STAGES, 2.6))
const secretAtk = (n: number) => Math.round(bossAtk(OPEN_STAGES) * Math.pow(n / OPEN_STAGES, 1.9))

export function enemyForStage(stage: number): Enemy {
  if (stage <= OPEN_STAGES) {
    const [name, icon] = BOSS_NAMES[stage - 1]
    return { stage, name, icon, hp: bossHp(stage), atk: bossAtk(stage) }
  }
  if (stage <= MAIN_STAGES) {
    const [name, icon] = BOSS_NAMES[stage - 1]
    return { stage, name, icon, hp: secretHp(stage), atk: secretAtk(stage) }
  }
  // ステージ 100 の先は無限の塔。1 階ごとに強くなる
  const floor = stage - MAIN_STAGES
  return {
    stage,
    name: `無限の塔 ${floor}階`,
    icon: '🗼',
    hp: Math.round(secretHp(MAIN_STAGES) * Math.pow(1.12, floor)),
    atk: Math.round(secretAtk(MAIN_STAGES) * Math.pow(1.08, floor)),
  }
}

// ---------- 戦闘 ----------
export interface TurnLog {
  turn: number
  hits: { dmg: number; crit: boolean; smash: boolean }[]
  taken: number
  dodged: boolean
  healed: number
  guts: boolean
  revive: boolean
  hp: number
  enemyHp: number
}
export interface BattleResult {
  win: boolean
  turns: TurnLog[]
  maxHp: number
  enemy: Enemy
}

/** 再現可能な乱数 (mulberry32) */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const MAX_TURNS = 50
/**
 * 長引いた戦い: LONG_FIGHT_TURN ターンを過ぎると、相手の攻撃が 1 ターンごとに LONG_FIGHT_RATE ずつ上がる。
 * 以前は上限 30 ターンで時間切れ負けにしていたため、守りの強い装備ほど倒しきれずに負けていた (数字が上の装備で勝率が下がる)。
 * 上限を 50 にし、そのぶん長引いたときだけ厳しくして、ふつうの勝率は前とほぼ同じにしている
 * (壁のステージ前後の平均勝率: 前 32.8% → 32.6%)
 */
export const LONG_FIGHT_TURN = 25
export const LONG_FIGHT_RATE = 0.05
export const longFightMult = (turn: number) => (turn > LONG_FIGHT_TURN ? 1 + LONG_FIGHT_RATE * (turn - LONG_FIGHT_TURN) : 1)

export function simulateBattle(p: BattleStats, enemy: Enemy, seed: number): BattleResult {
  const r = rng(seed)
  const s = effectiveStats(p)
  const job = p.job ?? DEFAULT_JOB
  const has = (id: string) => hasEffect(p, id)
  const fx = effectValues(p)
  const bonus = p.bonus ?? NO_BONUS
  const sb = setBonus(equippedItems(p))
  const critMult = 2 + (has('critup') ? 0.5 : 0) + (fx.critdmg ?? 0) + job.critDmg + bonus.critDmg + sb.critDmg
  let hp = s.hp
  let enemyHp = enemy.hp
  let gutsUsed = false
  let phoenixUsed = false
  const turns: TurnLog[] = []

  const strike = (turn: number, first: boolean, scale = 1) => {
    const crit = r() * 100 < s.crit
    const smash = first && has('smash') && turn % 3 === 0
    let dmg = s.atk * (0.9 + r() * 0.2) * scale
    if (crit) dmg *= critMult
    if (smash) dmg *= 3
    if (turn === 1 && first && fx.first) dmg *= fx.first
    if (has('berserk') && hp <= s.hp / 2) dmg *= 1.5
    if (has('finisher') && enemyHp <= enemy.hp * 0.25) dmg *= 2
    dmg = Math.max(1, Math.round(dmg))
    enemyHp = Math.max(0, enemyHp - dmg)
    return { dmg, crit, smash }
  }

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const log: TurnLog = { turn, hits: [], taken: 0, dodged: false, healed: 0, guts: false, revive: false, hp, enemyHp }
    const swings = fx.double && r() < fx.double ? 2 : 1
    let dealt = 0
    for (let i = 0; i < swings && enemyHp > 0; i++) {
      const h = strike(turn, i === 0)
      log.hits.push(h)
      dealt += h.dmg
      if (h.crit && has('combo') && enemyHp > 0) {
        const c = strike(turn, false, 0.6)
        log.hits.push(c)
        dealt += c.dmg
      }
    }
    if (fx.lifesteal && dealt > 0) {
      const before = hp
      hp = Math.min(s.hp, hp + Math.round(dealt * fx.lifesteal))
      log.healed += hp - before
    }
    if (enemyHp > 0) {
      if (fx.dodge && r() < fx.dodge) {
        log.dodged = true
      } else {
        let taken = enemy.atk * (0.9 + r() * 0.2) * job.guard * bonus.guard * sb.guard * longFightMult(turn)
        if (fx.wall) taken *= 1 - fx.wall
        if (has('barrier') && turn <= 3) taken *= 0.5
        log.taken = Math.max(1, Math.round(taken))
        hp -= log.taken
        if (fx.thorns) enemyHp = Math.max(0, enemyHp - Math.round(log.taken * fx.thorns))
        if (has('counter')) enemyHp = Math.max(0, enemyHp - Math.round(log.taken * 0.25))
      }
      if (hp <= 0 && has('guts') && !gutsUsed) {
        hp = 1
        gutsUsed = true
        log.guts = true
      } else if (hp <= 0 && has('phoenix') && !phoenixUsed) {
        hp = Math.round(s.hp * 0.5)
        phoenixUsed = true
        log.revive = true
      }
      if (hp > 0) {
        const heal = s.heal + (fx.regen ? Math.round(s.hp * fx.regen) : 0)
        const before = hp
        hp = Math.min(s.hp, hp + heal)
        log.healed += hp - before
      }
    }
    log.hp = Math.max(0, hp)
    log.enemyHp = enemyHp
    turns.push(log)
    if (enemyHp <= 0 || hp <= 0) break
  }
  return { win: enemyHp <= 0, turns, maxHp: s.hp, enemy }
}

/**
 * 1 対 1 (メンバーと腕試し)。両方ともステータス・装備・職業・スキル・隠しスキルの効果を使って戦う。
 * ログは自分から見た形 (hits = 自分の攻撃、taken = 受けたダメージ)。enemy は表示用の名前・アイコンと相手の最大 HP
 */
export function simulateDuel(me: BattleStats, opp: BattleStats, who: { name: string; icon: string }, seed: number): BattleResult {
  const r = rng(seed)
  const fighter = (p: BattleStats) => {
    const s = effectiveStats(p)
    const job = p.job ?? DEFAULT_JOB
    const bonus = p.bonus ?? NO_BONUS
    const has = (id: string) => hasEffect(p, id)
    const fx = effectValues(p)
    const sb = setBonus(equippedItems(p))
    return { s, job, bonus, sb, has, fx, hp: s.hp, gutsUsed: false, phoenixUsed: false, critMult: 2 + (has('critup') ? 0.5 : 0) + (fx.critdmg ?? 0) + job.critDmg + bonus.critDmg + sb.critDmg }
  }
  type F = ReturnType<typeof fighter>
  const A = fighter(me)
  const B = fighter(opp)

  /** att の 1 撃。守る側の軽減 (職業・鉄壁・結界・隠しスキル) もここで */
  const strike = (att: F, def: F, turn: number, first: boolean, scale = 1) => {
    const crit = r() * 100 < att.s.crit
    const smash = first && att.has('smash') && turn % 3 === 0
    let dmg = att.s.atk * (0.9 + r() * 0.2) * scale
    if (crit) dmg *= att.critMult
    if (smash) dmg *= 3
    if (turn === 1 && first && att.fx.first) dmg *= att.fx.first
    if (att.has('berserk') && att.hp <= att.s.hp / 2) dmg *= 1.5
    if (att.has('finisher') && def.hp <= def.s.hp * 0.25) dmg *= 2
    dmg *= def.job.guard * def.bonus.guard * def.sb.guard
    if (def.fx.wall) dmg *= 1 - def.fx.wall
    if (def.has('barrier') && turn <= 3) dmg *= 0.5
    dmg *= longFightMult(turn)
    dmg = Math.max(1, Math.round(dmg))
    def.hp -= dmg
    // 受けた側の反撃 (棘・カウンター)
    if (def.fx.thorns) att.hp -= Math.round(dmg * def.fx.thorns)
    if (def.has('counter')) att.hp -= Math.round(dmg * 0.25)
    return { dmg, crit, smash }
  }
  /** 倒れたときの不屈・不死鳥 */
  const survive = (f: F) => {
    if (f.hp > 0) return { guts: false, revive: false }
    if (f.has('guts') && !f.gutsUsed) {
      f.hp = 1
      f.gutsUsed = true
      return { guts: true, revive: false }
    }
    if (f.has('phoenix') && !f.phoenixUsed) {
      f.hp = Math.round(f.s.hp * 0.5)
      f.phoenixUsed = true
      return { guts: false, revive: true }
    }
    return { guts: false, revive: false }
  }
  /** att の手番: 回避されなければ連撃・追撃・吸収 */
  const attack = (att: F, def: F, turn: number) => {
    if (def.fx.dodge && r() < def.fx.dodge) return { hits: [] as TurnLog['hits'], dealt: 0, dodged: true, stolen: 0 }
    const hits: TurnLog['hits'] = []
    const swings = att.fx.double && r() < att.fx.double ? 2 : 1
    for (let i = 0; i < swings && def.hp > 0; i++) {
      const h = strike(att, def, turn, i === 0)
      hits.push(h)
      if (h.crit && att.has('combo') && def.hp > 0) hits.push(strike(att, def, turn, false, 0.6))
    }
    const dealt = hits.reduce((a, h) => a + h.dmg, 0)
    const before = att.hp
    if (att.fx.lifesteal && dealt > 0 && att.hp > 0) att.hp = Math.min(att.s.hp, att.hp + Math.round(dealt * att.fx.lifesteal))
    return { hits, dealt, dodged: false, stolen: att.hp - before }
  }
  const heal = (f: F) => {
    if (f.hp <= 0) return 0
    const before = f.hp
    f.hp = Math.min(f.s.hp, f.hp + f.s.heal + (f.fx.regen ? Math.round(f.s.hp * f.fx.regen) : 0))
    return f.hp - before
  }

  const turns: TurnLog[] = []
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    // お互いに同時に攻撃する (先に動く側が有利にならないように)。倒れたかどうかは両方の攻撃のあとで見る
    const mine = attack(A, B, turn)
    const theirs = attack(B, A, turn)
    const saved = survive(A)
    survive(B)
    const healed = heal(A)
    heal(B)
    turns.push({
      turn,
      hits: mine.hits,
      taken: theirs.dealt,
      dodged: theirs.dodged,
      healed: mine.stolen + healed,
      guts: saved.guts,
      revive: saved.revive,
      hp: Math.max(0, A.hp),
      enemyHp: Math.max(0, B.hp),
    })
    if (B.hp <= 0 || A.hp <= 0) break
  }
  // 相打ち・時間切れは、残った体力の割合が多い方の勝ち
  const ratio = (f: F) => f.hp / f.s.hp
  const win = A.hp > 0 && B.hp <= 0 ? true : A.hp <= 0 && B.hp > 0 ? false : ratio(A) > ratio(B)
  return { win, turns, maxHp: A.s.hp, enemy: { stage: 0, name: who.name, icon: who.icon, hp: B.s.hp, atk: B.s.atk } }
}

/** 腕試しの勝率の目安 */
export function duelRate(me: BattleStats, opp: BattleStats, trials = 40) {
  let wins = 0
  for (let i = 0; i < trials; i++) if (simulateDuel(me, opp, { name: '', icon: '' }, 7919 * (i + 1)).win) wins++
  return wins / trials
}

/** 勝率の目安 (表示用) */
export function winRate(p: BattleStats, enemy: Enemy, trials = 60) {
  let wins = 0
  for (let i = 0; i < trials; i++) if (simulateBattle(p, enemy, 7919 * (i + 1)).win) wins++
  return wins / trials
}

/** ボス撃破の報酬ゴールド */
export const bossGold = (stage: number) => 40 + stage * 20

// ---------- 経験値・ゴールド ----------
export const WEIGHT_XP: Record<Weight, number> = { S: 10, M: 20, L: 40, XL: 80 }
export const WEIGHT_LABEL: Record<Weight, string> = { S: '小', M: '中', L: '大', XL: '特大' }
export const WEIGHTS: Weight[] = ['S', 'M', 'L', 'XL']
/**
 * 本人が選べる作業量: AI の判定から 1 段階まで (中 → 小・大、小 → 中、大 → 中、特大 → 大)。判定前は選べない。
 * 特大はめったに出ないものにするため、AI が特大と判定したときだけ選べる (自分で特大には上げられない)
 */
export const weightChoices = (ai: Weight | null | undefined): Weight[] =>
  ai ? WEIGHTS.filter((w) => Math.abs(WEIGHTS.indexOf(w) - WEIGHTS.indexOf(ai)) <= 1 && (w !== 'XL' || ai === 'XL')) : []

/** AI が作業量を判定するときの基準 (説明画面にもそのまま出す) */
export const WEIGHT_GUIDE: Record<Weight, string> = { S: '15分以内で終わる', M: '1〜2時間ほど', L: '半日以上・複数の工程', XL: '数週間〜数か月の案件そのもの（制度の見直し・補助金・事業計画・システム移管など）' }

/** 他の人のタスクを進めたときの手伝い XP: 進行中にしたら固定、完了にしたら持ち主が得た XP の半分 (どちらもタスクごとに 1 回) */
export const HELP_DOING_XP = 3
export const HELP_DONE_RATE = 0.5
export const helpXp = (to: 'doing' | 'done', ownerXp: number) => (to === 'doing' ? HELP_DOING_XP : Math.max(1, Math.round(ownerXp * HELP_DONE_RATE)))

/** 分解は 1 回 (1 段) まで、子タスクは合計この数まで */
export const BREAKDOWN_MAX = 7
/** 分解した子タスク 1 件の XP。元タスクの XP を子タスクの数で分け合う (細かくしても合計は増えない) */
export const childXp = (parentWeight: Weight | null, siblings: number) =>
  Math.max(2, Math.round(WEIGHT_XP[parentWeight ?? 'M'] / Math.max(1, siblings)))

/** タスク 1 件の基本 XP の見込み (ボーナス抜き)。表示用 */
export function baseXp(t: { weight?: Weight | null; parent?: { weight: Weight | null; siblings: number } | null; children?: { total: number } | null }) {
  if (t.children?.total) return 0
  if (t.parent) return childXp(t.parent.weight, t.parent.siblings)
  return WEIGHT_XP[t.weight ?? 'M']
}

const JST = 9 * 60 * 60 * 1000
const DAY = 86400000
/** JST の日付の 0 時 (UTC ミリ秒) */
export const jstDayStart = (t: number) => Math.floor((t + JST) / DAY) * DAY - JST
const jstHour = (t: number) => new Date(t + JST).getUTCHours()

/** 完了タスクをボードに残す日数 (過ぎたら履歴へ) */
export const DONE_KEEP_DAYS = 7
/** 完了タスクの履歴を残す日数 */
export const HISTORY_KEEP_DAYS = 400
/** 最近の動きを残す日数 */
export const ACTIVITY_KEEP_DAYS = 90
export const doneDaysLeft = (doneAt: number, now = Date.now()) =>
  Math.max(0, DONE_KEEP_DAYS - Math.floor((now - doneAt) / DAY))

export interface XpInput {
  weight: Weight | null
  /** 基本 XP の上書き (分解した子タスク)。0 なら分解済みの元タスクで XP なし */
  base?: number
  createdAt: number
  now: number
  doneToday: number // この完了より前に今日完了した件数
  doneYesterday: boolean
  source: string
  skills: string[]
  effects?: Record<string, number> // 装備の ✦ 効果とその強さ
  bonus?: Pick<Bonus, 'xp' | 'gold'> // 隠しスキルの効果
  /** ペット・季節イベント・XP 2 倍チケットなどの上乗せ (加算倍率) */
  extras?: { label: string; xp?: number; gold?: number; double?: boolean }[]
  /** 前日までに決めた期限を守って完了した */
  ontime?: boolean
  /** 他の人から依頼されたタスク */
  requested?: boolean
}

/** 仕事ぶりのボーナス (上乗せの上限とは別): 期限内 +10%・依頼 +10% */
export const ONTIME_BONUS = 0.1
export const REQUEST_BONUS = 0.1
/** 困っている人のタスクにコメントしたときの助け合い XP (タスクごとに 1 回) */
export const RESCUE_XP = 5

/** XP の上乗せ (スキル・装備・ペット・イベントなど) の合計の上限 */
export const BONUS_CAP = 1

export function computeXp(x: XpInput) {
  const bonuses: string[] = []
  const fx = x.effects ?? {}
  const has = (id: string) => x.skills.includes(id)
  if (x.base === 0) return { amount: 0, gold: 0, bonuses: ['分解済み: XPは子タスクへ'] }
  let amount = x.base ?? WEIGHT_XP[x.weight ?? 'M']
  if (x.base !== undefined) bonuses.push('分解: XPを分配')
  // 作ってすぐ完了したものは大きく減らす (稼ぎ防止)
  if (x.now - x.createdAt < 2 * 60 * 1000) {
    amount = Math.max(1, Math.round(amount * 0.25))
    bonuses.push('即完了 ×0.25')
  }
  let mult = 1
  // label が空のもの (有料スキンなど、効果を見せないもの) は内訳に出さない
  const add = (ok: boolean, v: number, label: string) => {
    if (!ok) return
    mult += v
    if (label) bonuses.push(label)
  }
  add(has('early') && jstHour(x.now) < EARLY_SKILL_HOUR, 0.2, '早起き +20%')
  add(has('focus') && x.doneToday >= 4, 0.3, '集中 +30%')
  add(has('ai') && x.source === 'ai', 0.1, '分解の達人 +10%')
  add(has('streak') && x.doneYesterday, 0.15, '継続 +15%')
  add(has('scholar'), 0.15, '博識 +15%')
  add(!!fx.xpup, fx.xpup ?? 0, `装備 XP+${Math.round((fx.xpup ?? 0) * 100)}%`)
  add((x.bonus?.xp ?? 0) > 0, x.bonus?.xp ?? 0, `隠しスキル XP+${Math.round((x.bonus?.xp ?? 0) * 100)}%`)
  for (const e of x.extras ?? []) if (!e.double) add(!!e.xp, e.xp ?? 0, e.label)
  // スキル・装備・ペット・イベントなどの上乗せは合計 BONUS_CAP (+100%) まで (重なりすぎてレベルが上がりすぎないように)
  if (mult > 1 + BONUS_CAP) {
    mult = 1 + BONUS_CAP
    bonuses.push(`上乗せは最大+${Math.round(BONUS_CAP * 100)}%`)
  }
  amount = Math.round(amount * mult)
  // 期限を守った・依頼に応えた分は上限とは別に足す (仕事ぶりのボーナス)
  const work = (x.ontime ? ONTIME_BONUS : 0) + (x.requested ? REQUEST_BONUS : 0)
  if (work > 0) {
    amount = Math.round(amount * (1 + work))
    if (x.ontime) bonuses.push(`期限内 +${Math.round(ONTIME_BONUS * 100)}%`)
    if (x.requested) bonuses.push(`依頼 +${Math.round(REQUEST_BONUS * 100)}%`)
  }
  // XP 2 倍チケットは上限とは別に、最後に 2 倍
  const double = (x.extras ?? []).find((e) => e.double)
  if (double) {
    amount *= 2
    bonuses.push(double.label)
  }
  if (x.doneToday === 0) {
    amount += 5
    bonuses.push('今日の初完了 +5')
  }
  const goldMult =
    1 + (fx.goldup ?? 0) + (has('goldsmith') ? 0.3 : 0) + (x.bonus?.gold ?? 0) + (x.extras ?? []).reduce((a, e) => a + (e.gold ?? 0), 0)
  const gold = Math.ceil((amount / 2) * goldMult)
  return { amount, gold, bonuses }
}

// ---------- 装備 ----------
export const CHEST_COST = 100
/** 10連ガチャ: 10 回まとめて開け、うち TEN_PULL_SR 個は SR 以上が確定 */
export const TEN_PULL = 10
export const TEN_PULL_SR = 1
/** 100連ガチャ: 10 個ごとに SR 以上 1 個 (10連と同じ) に加えて、SSR 以上が 1 個確定 */
export const HUNDRED_PULL = 100
/** 100 連は N・R を自動で売る (持ち物に入るのは SR 以上)。開けるには持ち物の空きがこれだけ要る */
export const HUNDRED_ROOM = 10
/** 天井: 宝箱を開けて UR が出ないまま UR_PITY 回目になると UR 確定 (UR が出たら数え直し) */
export const UR_PITY = 300
/** 宝箱を開けられる回数 (1 回・10 連・100 連) */
export const CHEST_COUNTS = [1, TEN_PULL, HUNDRED_PULL] as const
/** SSR 以上確定の枠のレア度 (UR は 1/8) */
export const ssrChestRarity = (r: number): Rarity => (r < 0.125 ? 'UR' : 'SSR')
/** SR 以上確定の枠のレア度 (SR以上の宝箱と同じ: UR 2%・SSR 20%) */
const srSure = (r: number): Rarity => (r < 0.02 ? 'UR' : r < 0.22 ? 'SSR' : 'SR')
/**
 * まとめて開けたときの 1 個ずつのレア度と、開けたあとの天井の数。
 * pity = 最後に UR が出てから開けた回数。10 個ごとの最後は SR 以上、100 連の最後は (まだ出ていなければ) SSR 以上
 */
export function chestRarities(count: number, pity: number, r: () => number): { rarities: Rarity[]; pity: number } {
  const out: Rarity[] = []
  for (let k = 0; k < count; k++) {
    pity++
    let rarity: Rarity
    if (pity >= UR_PITY) rarity = 'UR'
    else if (count === HUNDRED_PULL && k === count - 1 && !out.some((x) => x === 'UR' || x === 'SSR')) rarity = ssrChestRarity(r())
    else if (count >= TEN_PULL && k % TEN_PULL === TEN_PULL - 1) rarity = srSure(r())
    else {
      const roll = r()
      rarity = RARITY_RATE.find(([, p]) => roll < p)![0]
    }
    if (rarity === 'UR') pity = 0
    out.push(rarity)
  }
  return { rarities: out, pity }
}
/** 100 連で持ち物に入れるもの (SR 以上をいい順に、空きの数まで) と売るもの */
export function hundredKeep<T extends { rarity: Rarity }>(items: T[], room: number) {
  const good = items.filter((i) => i.rarity === 'UR' || i.rarity === 'SSR' || i.rarity === 'SR').sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity))
  const keep = good.slice(0, Math.max(0, room))
  const kept = new Set(keep)
  return { keep, sell: items.filter((i) => !kept.has(i)) }
}
export const INVENTORY_MAX = 40
export const SLOTS: { key: Slot; label: string }[] = [
  { key: 'head', label: '頭' },
  { key: 'body', label: '胴体' },
  { key: 'feet', label: '靴' },
  { key: 'weapon', label: '武器' },
]
/** レア度の高い順 (並び替え用) */
export const RARITY_ORDER: Rarity[] = ['UR', 'SSR', 'SR', 'R', 'N']
export const RARITY_SELL: Record<Rarity, number> = { N: 10, R: 25, SR: 60, SSR: 150, UR: 400 }
/** 宝箱の出やすさ (累積): UR 0.5% ・ SSR 3% ・ SR 9% ・ R 18% ・ N 69.5% */
export const RARITY_RATE: [Rarity, number][] = [
  ['UR', 0.005],
  ['SSR', 0.035],
  ['SR', 0.12],
  ['R', 0.3],
  ['N', 1],
]
/**
 * レア度ごとの強さ。1 つ上のレア度の +0 が、下のレア度の +10 (×1.03^10 ≒ 1.34。宝箱のゆらぎ ±3% こみ) に負けないように差をつける。
 * UR は上げず、R・SR・SSR を下げて差をつけた
 */
const RARITY_MULT: Record<Rarity, number> = { N: 1, R: 1.55, SR: 2.25, SSR: 3.3, UR: 4.8 }

type FxTier = 'SR' | 'SSR' | 'UR'
/**
 * ✦ 効果の強さ。レア度が高いほど強い。
 * N・R に付いたときと、スキル・職業・隠しスキルで付く効果は SR と同じ。同じ効果が重なったときは一番強いものだけ効く
 */
export const EFFECT_VALUES: Record<string, Record<FxTier, number>> = {
  first: { SR: 2, SSR: 2.5, UR: 3 }, // 1ターン目の攻撃の倍率
  lifesteal: { SR: 0.1, SSR: 0.12, UR: 0.15 },
  double: { SR: 0.25, SSR: 0.3, UR: 0.35 },
  critdmg: { SR: 0.5, SSR: 0.65, UR: 0.8 },
  xpup: { SR: 0.1, SSR: 0.12, UR: 0.15 },
  goldup: { SR: 0.2, SSR: 0.25, UR: 0.3 },
  thorns: { SR: 0.3, SSR: 0.4, UR: 0.5 },
  wall: { SR: 0.2, SSR: 0.25, UR: 0.3 },
  regen: { SR: 0.05, SSR: 0.06, UR: 0.08 },
  dodge: { SR: 0.15, SSR: 0.18, UR: 0.22 },
}
const fxTier = (r?: Rarity | null): FxTier => (r === 'SSR' || r === 'UR' ? r : 'SR')
export const effectValue = (id: string, rarity?: Rarity | null) => EFFECT_VALUES[id]?.[fxTier(rarity)] ?? 0
const pct = (v: number) => `${Math.round(v * 100)}%`
/** 効果の説明 (レア度に合わせた数字で) */
export function effectLabel(id: string, rarity?: Rarity | null): string {
  const v = effectValue(id, rarity)
  const text: Record<string, string> = {
    first: `先制: 1ターン目の攻撃×${v}`,
    lifesteal: `吸収: 与ダメージの${pct(v)}回復`,
    double: `連撃: ${pct(v)}で2回攻撃`,
    critdmg: `鋭眼: 会心ダメージ+${pct(v)}`,
    xpup: `学び: タスクのXP+${pct(v)}`,
    goldup: `金運: タスクのゴールド+${pct(v)}`,
    thorns: `反撃: 受けたダメージの${pct(v)}を返す`,
    wall: `鉄壁: 受けるダメージ-${pct(v)}`,
    regen: `再生: 毎ターン最大HPの${pct(v)}回復`,
    dodge: `回避: ${pct(v)}で攻撃をかわす`,
  }
  return text[id] ?? id
}
/** 基本 (SR) の説明 */
export const EFFECTS: Record<string, string> = Object.fromEntries(Object.keys(EFFECT_VALUES).map((id) => [id, effectLabel(id)]))

/** 効いている ✦ 効果とその強さ (重なったら一番強いもの) */
export function effectValues(p: BattleStats): Record<string, number> {
  const out: Record<string, number> = {}
  const put = (id: string, v: number) => {
    if (v > (out[id] ?? 0)) out[id] = v
  }
  for (const id of [...p.skills, ...(p.bonus?.effects ?? []), ...(p.job?.effects ?? [])]) if (EFFECT_VALUES[id]) put(id, effectValue(id))
  for (const i of equippedItems(p)) if (i.effect) put(i.effect, effectValue(i.effect, i.rarity))
  return out
}
export const EFFECT_POOL: Record<Slot, string[]> = {
  weapon: ['first', 'lifesteal', 'double'],
  head: ['critdmg', 'xpup', 'goldup'],
  body: ['thorns', 'wall', 'regen'],
  feet: ['dodge', 'first', 'goldup'],
}

/** 部位・レア度ごとの名前 (レア度が上がるほど良い名前になる) */
export const GEAR_NAMES: Record<Slot, Record<Rarity, string[]>> = {
  head: {
    N: ['革の帽子', '鉄の兜', '布の頭巾', '木の兜', '麦わら帽子', 'バンダナ'],
    R: ['鉄の兜', '騎士の兜', '羽根付き帽子', '銀の髪飾り', '狩人の帽子', '青銅の兜', '風の羽根飾り'],
    SR: ['騎士の兜', '竜の兜', '魔導士の帽子', '月光のサークレット', '桜の簪', '氷結の兜', '影の頭巾'],
    SSR: ['竜の兜', '王者の冠', '天空の兜', '神々の冠', '炎帝の兜', '聖女のヴェール', '月読の冠'],
    UR: ['創世の冠', '星詠みの宝冠', '虹のティアラ', '覇王の兜', '深淵の王冠', '日輪の冠'],
  },
  body: {
    N: ['布の服', '革の鎧', '旅人のマント', '木の胸当て', '麻のシャツ', '作業着'],
    R: ['革の鎧', '鋼の鎧', '鎖かたびら', '銀の胸当て', '狩人の外套', '青銅の鎧', '風のマント'],
    SR: ['鋼の鎧', '竜鱗の鎧', '魔法のローブ', '白銀の鎧', '桜吹雪の羽織', '氷結の鎧', '影の装束'],
    SSR: ['竜鱗の鎧', '聖なる鎧', '星屑のローブ', '神鉄の鎧', '炎帝の鎧', '聖女の法衣', '月読の衣'],
    UR: ['創世の鎧', '天衣無縫', '虹の羽衣', '覇王の鎧', '深淵の鎧', '日輪の鎧'],
  },
  feet: {
    N: ['布の靴', '革のブーツ', 'わらじ', '木靴', 'サンダル', '長靴'],
    R: ['革のブーツ', '鉄の具足', '銀の靴', '旅人のブーツ', '狩人のブーツ', '青銅の具足', '風の靴'],
    SR: ['鉄の具足', '疾風の靴', '忍びの足袋', '雷光のブーツ', '桜の草履', '氷結のブーツ', '影の足袋'],
    SSR: ['疾風の靴', '天馬の靴', '神速のサンダル', '天空のブーツ', '炎帝の具足', '聖女のサンダル', '月読の沓'],
    UR: ['創世の靴', '時を駆けるブーツ', '虹の翼靴', '覇王の具足', '深淵の靴', '日輪の具足'],
  },
  weapon: {
    N: ['木の剣', '鉄の剣', 'こんぼう', '銅のナイフ', 'ほうき', '石の斧', '竹槍', '木の弓', '樫の杖'],
    R: ['鉄の剣', '炎の剣', '鋼の槍', '銀の斧', '狩人の弓', '青銅の剣', '風の短剣', '見習いの杖', '鉄の槌', '狩人の槍'],
    SR: ['炎の剣', '雷の槍', '氷の大剣', '魔弓アルテミス', '桜花の刀', '氷結の槍', '影の手裏剣', '魔導士の杖', '戦斧', '鬼の金棒', '疾風の弓'],
    SSR: ['雷の槍', '勇者の剣', '聖剣エクスカリバー', '神槍グングニル', '炎帝の大剣', '聖女の杖', '月読の弓', '巨人の斧', '賢者の杖', '暗殺者の短剣', '金剛の鎚'],
    UR: ['創世の剣', '星砕きの大剣', '虹の聖剣', '覇王の槍', '深淵の魔剣', '日輪の刀', '天穹の弓', '世界樹の杖', '雷神の鎚'],
  },
}

/** 装備の強さはステージに比例して伸びる */
export const gearPower = (rarity: Rarity, stage: number) => RARITY_MULT[rarity] * (1 + (stage - 1) * 0.12)

// ---------- 武器の種類 (名前で決まる。種類ごとに伸びる強さが違う) ----------
export type WeaponKind = 'sword' | 'spear' | 'bow' | 'axe' | 'staff' | 'dagger' | 'hammer'
export const WEAPON_KINDS: Record<WeaponKind, { label: string; desc: string }> = {
  sword: { label: '剣', desc: 'バランス型。会心率が付くこともある' },
  spear: { label: '槍', desc: '攻撃に加えて体力も付く' },
  bow: { label: '弓', desc: '攻撃は控えめで、会心率が必ず付く' },
  axe: { label: '斧', desc: '攻撃がいちばん高い' },
  staff: { label: '杖', desc: '攻撃は控えめで、回復が付く' },
  dagger: { label: '短剣', desc: '攻撃は低めで、会心率が高い' },
  hammer: { label: '槌', desc: '攻撃に加えて体力が多めに付く' },
}
/** 武器の名前 → 種類 (「手裏剣」は剣ではなく短剣、のように先に見るものから) */
export function weaponKind(name: string): WeaponKind {
  if (name.includes('弓')) return 'bow'
  if (name.includes('槍') || name.includes('グングニル')) return 'spear'
  if (name.includes('斧')) return 'axe'
  if (name.includes('杖') || name.includes('ほうき')) return 'staff'
  if (/短剣|ナイフ|手裏剣/.test(name)) return 'dagger'
  if (/こんぼう|金棒|鎚|槌/.test(name)) return 'hammer'
  return 'sword'
}
/** 武器の種類ごとの強さ (装備の強さに掛ける)。critChance は会心率が付く確率 (剣は N には付かない) */
const WEAPON_STATS: Record<WeaponKind, { atk: number; crit?: number; critChance?: number; hp?: number; heal?: number }> = {
  sword: { atk: 2.2, crit: 1.1, critChance: 0.5 },
  spear: { atk: 2.2, hp: 4 },
  bow: { atk: 1.8, crit: 1.6, critChance: 1 },
  axe: { atk: 2.75 },
  staff: { atk: 1.8, heal: 1.2 },
  dagger: { atk: 1.6, crit: 2.0, critChance: 1 },
  hammer: { atk: 2.0, hp: 7 },
}

/** 宝箱から装備を 1 つ生成 */
export function rollItem(seed: number, stage: number, forceRarity?: Rarity, forceSlot?: Slot): Omit<Item, 'id'> {
  const r = rng(seed)
  const roll = r()
  const rarity = forceRarity ?? RARITY_RATE.find(([, p]) => roll < p)![0]
  const pick = (['head', 'body', 'feet', 'weapon'] as Slot[])[Math.floor(r() * 4)]
  const slot = forceSlot ?? pick
  const names = GEAR_NAMES[slot][rarity]
  const name = names[Math.floor(r() * names.length)]
  const power = gearPower(rarity, stage)
  const j = () => 0.97 + r() * 0.06
  const st = { atk: 0, hp: 0, crit: 0, heal: 0 }
  if (slot === 'weapon') {
    const w = WEAPON_STATS[weaponKind(name)]
    st.atk = Math.round(w.atk * power * j())
    if (w.crit && (w.critChance === 1 || (rarity !== 'N' && r() < (w.critChance ?? 0)))) st.crit = Math.round(w.crit * power * j())
    if (w.hp) st.hp = Math.round(w.hp * power * j())
    if (w.heal) st.heal = Math.round(w.heal * power * j())
  } else if (slot === 'head') {
    st.hp = Math.round(5 * power * j())
    st.crit = Math.round(1.3 * power * j())
  } else if (slot === 'body') {
    st.hp = Math.round(12 * power * j())
    if (rarity !== 'N' && r() < 0.5) st.heal = Math.round(power * j())
  } else {
    st.atk = Math.round(0.9 * power * j())
    st.hp = Math.round(4 * power * j())
    if (r() < 0.5) st.heal = Math.round(0.6 * power * j())
  }
  const effect = rarity === 'UR' || rarity === 'SSR' || (rarity === 'SR' && r() < 0.6) ? EFFECT_POOL[slot][Math.floor(r() * 3)] : null
  return { slot, name, icon: slot, rarity, ...st, effect }
}

// ---------- 特殊効果の付け直し ----------
/** ✦ 効果の付け直しの値段 (レア度ごと) */
export const REROLL_GOLD: Record<Rarity, number> = { N: 100, R: 100, SR: 150, SSR: 300, UR: 600 }
/** 今と違う効果を、その部位の効果からランダムに選ぶ */
export function rerollEffect(slot: Slot, current: string | null, r: number) {
  const pool = EFFECT_POOL[slot].filter((e) => e !== current)
  return pool[Math.min(pool.length - 1, Math.floor(r * pool.length))]
}

// ---------- セット効果 (同じシリーズの装備を SET_NEED 部位そろえると発動) ----------
export interface GearSet {
  id: string
  name: string
  /** シリーズの装備の名前 (部位ごとに 1 つ) */
  pieces: string[]
  atk?: number // 攻撃 (倍率に加算)
  hp?: number // 体力 (倍率に加算)
  crit?: number // 会心率 (%)
  critDmg?: number // 会心ダメージ (加算)
  guard?: number // 受けるダメージの倍率
  /** 季節イベントの限定装備のセット */
  event?: boolean
}
export const SET_NEED = 3
/** 季節イベントの限定装備のセットは shared/extras.ts で足す */
export const GEAR_SETS: GearSet[] = [
  { id: 'leather', name: '革の装備', pieces: ['革の帽子', '革の鎧', '革のブーツ'], hp: 0.06 },
  { id: 'iron', name: '鉄の装備', pieces: ['鉄の兜', '鉄の具足', '鉄の剣'], atk: 0.06 },
  { id: 'silver', name: '銀の装備', pieces: ['銀の髪飾り', '銀の胸当て', '銀の靴', '銀の斧'], crit: 5 },
  { id: 'gods', name: '神々の装備', pieces: ['神々の冠', '神鉄の鎧', '神速のサンダル', '神槍グングニル'], atk: 0.08, hp: 0.08 },
  { id: 'star', name: '星の装備', pieces: ['星詠みの宝冠', '星屑のローブ', '星砕きの大剣'], atk: 0.1, crit: 5 },
  { id: 'genesis', name: '創世の装備', pieces: ['創世の冠', '創世の鎧', '創世の靴', '創世の剣'], atk: 0.12, hp: 0.06 },
  { id: 'overlord', name: '覇王の装備', pieces: ['覇王の兜', '覇王の鎧', '覇王の具足', '覇王の槍'], hp: 0.12, guard: 0.92 },
  { id: 'rainbow', name: '虹の装備', pieces: ['虹のティアラ', '虹の羽衣', '虹の翼靴', '虹の聖剣'], crit: 8, critDmg: 0.3 },
  { id: 'hunter', name: '狩人の装備', pieces: ['狩人の帽子', '狩人の外套', '狩人のブーツ', '狩人の弓'], atk: 0.05, crit: 3 },
  { id: 'bronze', name: '青銅の装備', pieces: ['青銅の兜', '青銅の鎧', '青銅の具足', '青銅の剣'], hp: 0.08 },
  { id: 'wind', name: '風の装備', pieces: ['風の羽根飾り', '風のマント', '風の靴', '風の短剣'], atk: 0.03, crit: 5 },
  { id: 'sakura', name: '桜の装備', pieces: ['桜の簪', '桜吹雪の羽織', '桜の草履', '桜花の刀'], crit: 6, critDmg: 0.2 },
  { id: 'frost', name: '氷結の装備', pieces: ['氷結の兜', '氷結の鎧', '氷結のブーツ', '氷結の槍'], hp: 0.08, guard: 0.95 },
  { id: 'shadow', name: '影の装備', pieces: ['影の頭巾', '影の装束', '影の足袋', '影の手裏剣'], atk: 0.07, crit: 4 },
  { id: 'flame', name: '炎帝の装備', pieces: ['炎帝の兜', '炎帝の鎧', '炎帝の具足', '炎帝の大剣'], atk: 0.1, critDmg: 0.1 },
  { id: 'saint', name: '聖女の装備', pieces: ['聖女のヴェール', '聖女の法衣', '聖女のサンダル', '聖女の杖'], hp: 0.1, guard: 0.95 },
  { id: 'moon', name: '月読の装備', pieces: ['月読の冠', '月読の衣', '月読の沓', '月読の弓'], crit: 6, critDmg: 0.25 },
  { id: 'abyss', name: '深淵の装備', pieces: ['深淵の王冠', '深淵の鎧', '深淵の靴', '深淵の魔剣'], atk: 0.14, critDmg: 0.2 },
  { id: 'sun', name: '日輪の装備', pieces: ['日輪の冠', '日輪の鎧', '日輪の具足', '日輪の刀'], atk: 0.08, hp: 0.1, crit: 5 },
  // 時の迷宮でしか出ない装備 (shared/labyrinth.ts の TIME_GEAR)
  { id: 'time', name: '時の装備', pieces: ['時の冠', '時の衣', '時の靴', '時の剣'], atk: 0.08, hp: 0.08, crit: 5 },
]
/** 装備の名前 → シリーズ (戦闘のたびに引くので表にしておく。季節のセットが後から足されたら作り直す) */
let setIndex: { size: number; map: Map<string, GearSet> } | null = null
const setMap = () => {
  if (!setIndex || setIndex.size !== GEAR_SETS.length) setIndex = { size: GEAR_SETS.length, map: new Map(GEAR_SETS.flatMap((s) => s.pieces.map((n) => [n, s] as const))) }
  return setIndex.map
}
/** 装備の名前 → そのシリーズ */
export const setOf = (name: string) => setMap().get(name) ?? null
/** 身につけている装備のシリーズごとの数 (1 つ以上あるもの)。同じ名前は 1 部位として数える */
export function setCounts(items: Pick<Item, 'name'>[]) {
  const seen = new Set<string>()
  const counts = new Map<GearSet, number>()
  for (const i of items) {
    const set = setOf(i.name)
    if (!set || seen.has(i.name)) continue
    seen.add(i.name)
    counts.set(set, (counts.get(set) ?? 0) + 1)
  }
  return [...counts].map(([set, count]) => ({ set, count, on: count >= SET_NEED }))
}
const NO_SET = { atk: 1, hp: 1, crit: 0, critDmg: 0, guard: 1, count: 0 }
/** 発動しているセット効果の合計 */
export function setBonus(items: Pick<Item, 'name'>[]) {
  if (items.length < SET_NEED) return NO_SET
  const on = setCounts(items).filter((x) => x.on).map((x) => x.set)
  if (!on.length) return NO_SET
  return {
    atk: 1 + on.reduce((a, s) => a + (s.atk ?? 0), 0),
    hp: 1 + on.reduce((a, s) => a + (s.hp ?? 0), 0),
    crit: on.reduce((a, s) => a + (s.crit ?? 0), 0),
    critDmg: on.reduce((a, s) => a + (s.critDmg ?? 0), 0),
    guard: on.reduce((a, s) => a * (s.guard ?? 1), 1),
    count: on.length,
  }
}
/** セット効果の説明 (攻撃+12%・会心率+5% など) */
export const setEffectLabel = (s: GearSet) =>
  [
    s.atk && `攻撃+${Math.round(s.atk * 100)}%`,
    s.hp && `体力+${Math.round(s.hp * 100)}%`,
    s.crit && `会心率+${s.crit}%`,
    s.critDmg && `会心ダメージ+${Math.round(s.critDmg * 100)}%`,
    s.guard && `受けるダメージ-${Math.round((1 - s.guard) * 100)}%`,
  ]
    .filter(Boolean)
    .join('・')

// ---------- デイリーミッション ----------
export interface MissionDef {
  id: string
  label: string
  goal: number
  gold: number
  chest?: boolean
}
/** 午前ミッションの締め切り (時) */
export const EARLY_HOUR = 12
/** スキル「早起きの加護」が効く締め切り (時) */
export const EARLY_SKILL_HOUR = 10
const MISSION_POOL: MissionDef[] = [
  { id: 'done5', label: 'タスクを5件完了', goal: 5, gold: 60 },
  { id: 'big', label: '「大」以上のタスクを1件完了', goal: 1, gold: 40 },
  { id: 'early', label: `午前中（${EARLY_HOUR}時まで）に1件完了`, goal: 1, gold: 30 },
  { id: 'battle', label: 'ボスに挑戦する', goal: 1, gold: 20 },
  { id: 'mid2', label: '「中」以上のタスクを2件完了', goal: 2, gold: 40 },
  { id: 'add3', label: 'タスクを3件追加', goal: 3, gold: 20 },
  { id: 'doing2', label: 'タスクを2件進行中にする', goal: 2, gold: 20 },
  { id: 'chest', label: '宝箱を1回開ける', goal: 1, gold: 20 },
  { id: 'ontime', label: '期限つきのタスクを期限内に1件完了', goal: 1, gold: 40 },
  { id: 'split2', label: 'AIで分解したタスクを2件完了', goal: 2, gold: 30 },
]
/** 毎日必ず出るミッション */
export const DAILY_BASE: MissionDef = { id: 'done3', label: 'タスクを3件完了', goal: 3, gold: 30 }
/** 日替わりで選ばれる数 */
export const DAILY_PICKS = 6
/** ○個クリアで宝箱 (id は旧「全部クリア」と同じ 'all' を使い続ける) */
export const DAILY_BONUS_GOAL = 4
export const DAILY_ALL: MissionDef = { id: 'all', label: `ミッションを${DAILY_BONUS_GOAL}個クリア`, goal: DAILY_BONUS_GOAL, gold: 0, chest: true }

/** その日のミッション (日付から決まるので全員共通) */
export function dailyMissions(dayStart: number): MissionDef[] {
  const r = rng(Math.floor(dayStart / DAY))
  const pool = [...MISSION_POOL]
  const picks: MissionDef[] = []
  for (let i = 0; i < DAILY_PICKS; i++) picks.push(pool.splice(Math.floor(r() * pool.length), 1)[0])
  return [DAILY_BASE, ...picks, DAILY_ALL]
}

export interface DailyCounts {
  done: number
  big: number
  midPlus: number
  early: number
  ontime: number // 期限つきのタスクを期限内に完了した数
  split: number // 分解した子タスクを完了した数
  battles: number
  adds: number
  doings: number
  chests: number
}

export function missionProgress(m: MissionDef, c: DailyCounts, claimed: string[]) {
  const byId: Record<string, number> = {
    done3: c.done,
    done5: c.done,
    big: c.big,
    mid2: c.midPlus,
    early: c.early,
    ontime: c.ontime,
    split2: c.split,
    battle: c.battles,
    add3: c.adds,
    doing2: c.doings,
    chest: c.chests,
    // 受け取り済みの数 (ボーナス自身は数えない)
    all: claimed.filter((id) => id !== 'all').length,
  }
  const value = byId[m.id] ?? 0
  return { value: Math.min(value, m.goal), done: value >= m.goal, claimed: claimed.includes(m.id) }
}

// ---------- 期限 ----------
/** 期限まであと何日か (JST の日付で比較。0 = 今日、負 = 期限切れ) */
export function daysUntilDue(due: string, now = Date.now()) {
  const today = jstDayStart(now)
  const [y, m, d] = due.split('-').map(Number)
  const dueStart = Date.UTC(y, m - 1, d) - JST
  return Math.round((dueStart - today) / DAY)
}

/** JST の今日の日付 (YYYY-MM-DD) */
export function jstToday(now = Date.now()) {
  return new Date(jstDayStart(now) + JST).toISOString().slice(0, 10)
}

// ---------- スキン ----------
export interface SkinDef {
  id: string
  name: string
  emoji: string
  /** 背景のグラデーション */
  bg: string
  level?: number
  stage?: number
  /** ゴールドで買うスキン */
  price?: number
  /** 絵文字のかわりに使うイラスト (public/skins/ の画像) */
  img?: string
  /** つけている間の効果 (ゴールドで買うスキン。値段が高いほど強い) */
  effect?: SkinEffect
  /** 隠しスキン: この実績 (隠し実績) を取ると解放される。取るまで中身は見せない */
  secret?: string
}
export interface SkinEffect {
  xp?: number // タスク XP (加算倍率)
  gold?: number // タスクのゴールド (加算倍率)
  atk?: number // 攻撃 (倍率に加算)
  hp?: number // 体力 (倍率に加算)
  crit?: number // 会心率 (%)
}
/** 効果の説明 (XP+5%・会心率+8% など) */
export const skinEffectLabel = (e?: SkinEffect) =>
  e
    ? [
        e.xp && `XP+${Math.round(e.xp * 100)}%`,
        e.gold && `ゴールド+${Math.round(e.gold * 100)}%`,
        e.atk && `攻撃+${Math.round(e.atk * 100)}%`,
        e.hp && `体力+${Math.round(e.hp * 100)}%`,
        e.crit && `会心率+${e.crit}%`,
      ]
        .filter(Boolean)
        .join('・')
    : ''
export const SKINS: SkinDef[] = [
  // 最初から選べる
  { id: 'rabbit', name: 'うさぎ', emoji: '🐰', bg: 'linear-gradient(135deg,#fde2e4,#fad0c4)' },
  { id: 'bear', name: 'くま', emoji: '🐻', bg: 'linear-gradient(135deg,#e6c9a8,#c79a6b)' },
  { id: 'hamster', name: 'ハムスター', emoji: '🐹', bg: 'linear-gradient(135deg,#fff1d6,#ffd59e)' },
  { id: 'koala', name: 'コアラ', emoji: '🐨', bg: 'linear-gradient(135deg,#e0e7ef,#b8c6db)' },
  { id: 'tiger', name: 'とら', emoji: '🐯', bg: 'linear-gradient(135deg,#ffe29f,#ffa751)' },
  { id: 'pig', name: 'ぶた', emoji: '🐷', bg: 'linear-gradient(135deg,#ffd1dc,#ff9aae)' },
  { id: 'monkey', name: 'さる', emoji: '🐵', bg: 'linear-gradient(135deg,#f3e0c7,#d9a86c)' },
  { id: 'chick', name: 'ひよこ', emoji: '🐥', bg: 'linear-gradient(135deg,#fff9c4,#ffe066)' },
  { id: 'octopus', name: 'たこ', emoji: '🐙', bg: 'linear-gradient(135deg,#ffc3a0,#ff7e7e)' },
  { id: 'owl', name: 'ふくろう', emoji: '🦉', bg: 'linear-gradient(135deg,#d7c9b8,#a68a6d)' },
  { id: 'whale', name: 'くじら', emoji: '🐳', bg: 'linear-gradient(135deg,#b5e8ff,#6ec6ff)' },
  { id: 'cactus', name: 'サボテン', emoji: '🌵', bg: 'linear-gradient(135deg,#d8f5c4,#9be15d)' },
  { id: 'bigguy', name: '大男', emoji: '💪', bg: 'linear-gradient(135deg,#7fd3e8,#f6d39b)', img: '/skins/big-guy.svg' },
  // レベル・ステージで解放
  { id: 'cat', name: 'ねこ', emoji: '🐱', bg: 'linear-gradient(135deg,#ffe0b2,#ffb74d)', level: 2 },
  { id: 'dog', name: 'いぬ', emoji: '🐶', bg: 'linear-gradient(135deg,#ffecd2,#fcb69f)', level: 3 },
  { id: 'frog', name: 'かえる', emoji: '🐸', bg: 'linear-gradient(135deg,#d4fc79,#96e6a1)', stage: 3 },
  { id: 'fox', name: 'きつね', emoji: '🦊', bg: 'linear-gradient(135deg,#ffd194,#ff8a5c)', level: 5 },
  { id: 'panda', name: 'パンダ', emoji: '🐼', bg: 'linear-gradient(135deg,#f5f7fa,#c3cfe2)', stage: 6 },
  { id: 'penguin', name: 'ペンギン', emoji: '🐧', bg: 'linear-gradient(135deg,#a1c4fd,#c2e9fb)', level: 8 },
  { id: 'lion', name: 'ライオン', emoji: '🦁', bg: 'linear-gradient(135deg,#f6d365,#fda085)', stage: 10 },
  { id: 'robot', name: 'ロボ', emoji: '🤖', bg: 'linear-gradient(135deg,#cfd9df,#a3bded)', level: 12 },
  { id: 'wizard', name: 'まほうつかい', emoji: '🧙', bg: 'linear-gradient(135deg,#c471f5,#fa71cd)', level: 15 },
  { id: 'ninja', name: 'にんじゃ', emoji: '🥷', bg: 'linear-gradient(135deg,#434343,#7a7a7a)', stage: 15 },
  { id: 'unicorn', name: 'ユニコーン', emoji: '🦄', bg: 'linear-gradient(135deg,#fbc2eb,#a6c1ee)', level: 20 },
  { id: 'dragon', name: 'ドラゴン', emoji: '🐉', bg: 'linear-gradient(135deg,#43e97b,#38f9d7)', stage: 20 },
  { id: 'king', name: 'おうさま', emoji: '🤴', bg: 'linear-gradient(135deg,#f7b733,#fc4a1a)', stage: 30 },
  // ゴールドで買う
  { id: 'ghost', name: 'おばけ', emoji: '👻', bg: 'linear-gradient(135deg,#e0eafc,#cfdef3)', price: 300, effect: { atk: 0.05 } },
  { id: 'sushi', name: 'おすし', emoji: '🍣', bg: 'linear-gradient(135deg,#ffecd2,#ff9a8b)', price: 300, effect: { crit: 5 } },
  { id: 'alien', name: 'うちゅうじん', emoji: '👽', bg: 'linear-gradient(135deg,#a8ff78,#78ffd6)', price: 500, effect: { xp: 0.08 } },
  { id: 'rocket', name: 'ロケット', emoji: '🚀', bg: 'linear-gradient(135deg,#0f2027,#2c5364)', price: 600, effect: { gold: 0.1 } },
  { id: 'dino', name: 'きょうりゅう', emoji: '🦖', bg: 'linear-gradient(135deg,#b4ec51,#429321)', price: 800, effect: { hp: 0.13 } },
  { id: 'crown', name: 'ゴールドクラウン', emoji: '👑', bg: 'linear-gradient(135deg,#fceabb,#f8b500)', price: 1200, effect: { xp: 0.1, gold: 0.1, atk: 0.1, hp: 0.1 } },
  // 隠しスキン (隠し実績で解放)
  { id: 'vampire', name: 'きゅうけつき', emoji: '🧛', bg: 'linear-gradient(135deg,#2b1055,#d53369)', secret: 'h_night' },
  { id: 'fairy', name: 'ようせい', emoji: '🧚', bg: 'linear-gradient(135deg,#e0c3fc,#8ec5fc)', secret: 'h_twoways' },
  { id: 'mermaid', name: 'にんぎょ', emoji: '🧜', bg: 'linear-gradient(135deg,#43cea2,#185a9d)', secret: 'h_secret3' },
  { id: 'genie', name: 'まじん', emoji: '🧞', bg: 'linear-gradient(135deg,#667eea,#f6d365)', secret: 'h_rich' },
  { id: 'superhero', name: 'ヒーロー', emoji: '🦸', bg: 'linear-gradient(135deg,#ff512f,#f09819)', secret: 'h_hero' },
]
export const SKIN_MAP: Record<string, SkinDef> = Object.fromEntries(SKINS.map((s) => [s.id, s]))
/** 選べるスキンか (買うスキンは買ったものだけ、隠しスキンはその実績を取ったものだけ) */
export const skinUnlocked = (s: SkinDef, level: number, stage: number, owned: string[] = [], achieved: string[] = []) =>
  (s.level ?? 0) <= level && (s.stage ?? 0) <= stage && (!s.price || owned.includes(s.id)) && (!s.secret || achieved.includes(s.secret))
export const skinCondition = (s: SkinDef) => [s.level && `Lv${s.level}`, s.stage && `ステージ${s.stage}到達`].filter(Boolean).join('・')
