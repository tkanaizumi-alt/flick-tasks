/** 実績 (称号)。条件はサーバーで集計した数値 (AchievementStats) で判定する */

export interface AchievementStats {
  done: number // 完了したタスク (XP が付いたもの)
  streak: number // 今の連続日数
  bestStreak: number // これまでの最長連続日数
  big: number // 大以上の完了
  xl: number // 特大の完了
  helps: number // 他の人のタスクを進めた回数
  requests: number // 依頼されたタスクの完了
  split: number // 分解した子タスクの完了
  early: number // 朝 10 時までの完了
  cleared: number // クリアしたステージ数
  level: number
  ssr: number // 持っている SSR 以上の装備
  paidSkins: number // ゴールドで買ったスキンの数
  days: number // タスクを完了した日の合計 (連続でなくてよい)
  night: number // 夜 22 時〜朝 4 時の完了
  weekend: number // 土日の完了
  maxDay: number // 1 日に完了した数の最多
  ur: number // 持っている UR の装備
  comments: number // 書いたコメント
  reactions: number // 他の人のタスクに付けたリアクション
  secretJobs: number // 解放した複合職 (隠し職業) の数
  hero: number // 勇者を解放したか (0/1)
  secretSkills: number // 習得した隠しスキルの数
  maxPlus: number // 持っている装備の強化値の最大
  gold: number // 今持っているゴールド
  bonusDays: number // ミッションの宝箱 (ボーナス) を受け取った日数
  chests: number // 宝箱を開けた回数 (10 連は 10 回)
  tenPulls: number // 10 連ガチャを回した回数
  hundredPulls: number // 100 連ガチャを回した回数
  sets: number // 今発動しているセット効果の数
  ontime: number // 期限つきのタスクを期限内に完了した数
  rescues: number // 困っている人のタスクにコメントして助けた回数
  codex: number // 図鑑をうめた割合 (%)
  petMax: number // いちばん進化させたペットの ★
  coops: number // 協力クエストの報酬を受け取った回数
  labBest: number // 時の迷宮で突破した一番上の階
}

export interface AchievementDef {
  id: string
  /** 称号として名前の横に出す */
  name: string
  icon: string
  desc: string
  stat: keyof AchievementStats
  goal: number
  /** 難しさ。称号の色が変わる (1 ブロンズ / 2 シルバー / 3 ゴールド / 4 レジェンド) */
  tier?: Tier
  /** 隠し実績: 取るまで名前も条件も見せない */
  hidden?: boolean
}

export type Tier = 1 | 2 | 3 | 4
export const TIERS: Record<Tier, { key: string; label: string }> = {
  1: { key: 'bronze', label: 'ブロンズ' },
  2: { key: 'silver', label: 'シルバー' },
  3: { key: 'gold', label: 'ゴールド' },
  4: { key: 'legend', label: 'レジェンド' },
}
/** 称号の色 (CSS のクラス t-bronze など) */
export const tierClass = (id: string | null | undefined) => `t-${TIERS[(id && ACHIEVEMENT_MAP[id]?.tier) || 1].key}`

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first', name: 'はじめの一歩', icon: '🌱', desc: 'タスクを1件完了', stat: 'done', goal: 1, tier: 1 },
  { id: 'done10', name: '見習い', icon: '📗', desc: 'タスクを10件完了', stat: 'done', goal: 10, tier: 1 },
  { id: 'done50', name: '働き者', icon: '📘', desc: 'タスクを50件完了', stat: 'done', goal: 50, tier: 2 },
  { id: 'done200', name: '仕事の鬼', icon: '📕', desc: 'タスクを200件完了', stat: 'done', goal: 200, tier: 3 },
  { id: 'streak3', name: '三日坊主卒業', icon: '🔥', desc: '3日連続で完了', stat: 'bestStreak', goal: 3, tier: 1 },
  { id: 'streak7', name: '習慣の人', icon: '📅', desc: 'タスクを完了した日が合計7日', stat: 'days', goal: 7, tier: 2 },
  { id: 'streak30', name: '継続の達人', icon: '☄️', desc: 'タスクを完了した日が合計30日', stat: 'days', goal: 30, tier: 4 },
  { id: 'big10', name: '大物狙い', icon: '🐋', desc: '「大」以上のタスクを10件完了', stat: 'big', goal: 10, tier: 2 },
  { id: 'xl1', name: '伝説の案件', icon: '🏔️', desc: '「特大」のタスクを完了', stat: 'xl', goal: 1, tier: 3 },
  { id: 'help5', name: '助っ人', icon: '🤝', desc: '他の人のタスクを5回進める', stat: 'helps', goal: 5, tier: 1 },
  { id: 'help30', name: 'みんなの味方', icon: '🦸', desc: '他の人のタスクを30回進める', stat: 'helps', goal: 30, tier: 3 },
  { id: 'req5', name: '頼れる人', icon: '📨', desc: '依頼されたタスクを5件完了', stat: 'requests', goal: 5, tier: 2 },
  { id: 'split20', name: '分解名人', icon: '🧩', desc: '分解したタスクを20件完了', stat: 'split', goal: 20, tier: 2 },
  { id: 'early20', name: '朝型', icon: '🌅', desc: '朝10時までに20件完了', stat: 'early', goal: 20, tier: 2 },
  { id: 'stage10', name: '冒険者', icon: '🗺️', desc: 'ステージ10をクリア', stat: 'cleared', goal: 10, tier: 2 },
  { id: 'stage30', name: '伝説の勇者', icon: '👑', desc: 'ステージ30をクリア', stat: 'cleared', goal: 30, tier: 4 },
  { id: 'h_stage50', name: '深淵の探索者', icon: '🌌', desc: 'シークレットのステージ50をクリア', stat: 'cleared', goal: 50, tier: 3, hidden: true },
  { id: 'h_stage100', name: '真・終焉を越えし者', icon: '🌟', desc: 'シークレットのステージ100をクリア', stat: 'cleared', goal: 100, tier: 4, hidden: true },
  { id: 'lv20', name: 'ベテラン', icon: '🎖️', desc: 'レベル20になる', stat: 'level', goal: 20, tier: 3 },
  { id: 'ssr', name: '幸運の持ち主', icon: '🍀', desc: 'SSR以上の装備を手に入れる', stat: 'ssr', goal: 1, tier: 3 },
  { id: 'skin1', name: 'おしゃれさん', icon: '👗', desc: 'ゴールドでスキンを買う', stat: 'paidSkins', goal: 1, tier: 1 },
  { id: 'ten1', name: '一攫千金', icon: '🎰', desc: '宝箱の10連ガチャを回す', stat: 'tenPulls', goal: 1, tier: 1 },
  { id: 'chest30', name: 'トレジャーハンター', icon: '🧭', desc: '宝箱を30回開ける（10連は10回）', stat: 'chests', goal: 30, tier: 2 },
  { id: 'ontime10', name: '時間厳守', icon: '⏰', desc: '期限つきのタスクを期限内に10件完了', stat: 'ontime', goal: 10, tier: 1 },
  { id: 'ontime50', name: '段取り名人', icon: '📐', desc: '期限つきのタスクを期限内に50件完了', stat: 'ontime', goal: 50, tier: 3 },
  { id: 'rescue3', name: '駆けつけ隊', icon: '🚑', desc: '困っている人のタスクに3回コメントで助ける', stat: 'rescues', goal: 3, tier: 1 },
  { id: 'rescue20', name: '頼れる仲間', icon: '🫶', desc: '困っている人のタスクに20回コメントで助ける', stat: 'rescues', goal: 20, tier: 3 },
  { id: 'coop1', name: 'チームワーク', icon: '🤜', desc: '協力クエストの報酬を受け取る', stat: 'coops', goal: 1, tier: 1 },
  { id: 'coop10', name: '最強のチーム', icon: '🏆', desc: '協力クエストの報酬を10回受け取る', stat: 'coops', goal: 10, tier: 3 },
  { id: 'lab1', name: '迷宮の踏破者', icon: '⏳', desc: '時の迷宮で5階を突破', stat: 'labBest', goal: 5, tier: 2 },
  { id: 'lab10', name: '時の支配者', icon: '🕰️', desc: '時の迷宮で15階を突破', stat: 'labBest', goal: 15, tier: 3 },
  { id: 'h_lab25', name: '時の果てを見た者', icon: '🌀', desc: '時の迷宮で25階を突破', stat: 'labBest', goal: 25, tier: 4, hidden: true },
  { id: 'set1', name: 'そろえる喜び', icon: '🧩', desc: '装備のセット効果を発動する', stat: 'sets', goal: 1, tier: 2 },
  { id: 'pet3', name: '名トレーナー', icon: '🐾', desc: 'ペットを★3まで進化させる', stat: 'petMax', goal: 3, tier: 3 },
  { id: 'codex50', name: '図鑑の旅人', icon: '📖', desc: '図鑑を50%うめる', stat: 'codex', goal: 50, tier: 2 },
  { id: 'codex100', name: '図鑑マスター', icon: '📚', desc: '図鑑を100%うめる', stat: 'codex', goal: 100, tier: 4 },
  { id: 'skin_all', name: 'コレクター', icon: '🎨', desc: 'ゴールドで買えるスキンを全部そろえる', stat: 'paidSkins', goal: 6, tier: 3 },
  // ---- 12/9 に追加 ----
  { id: 'done100', name: '一人前', icon: '📙', desc: 'タスクを100件完了', stat: 'done', goal: 100, tier: 2 },
  { id: 'done500', name: '仕事の神', icon: '📚', desc: 'タスクを500件完了', stat: 'done', goal: 500, tier: 4 },
  { id: 'days50', name: '積み重ね', icon: '🧱', desc: 'タスクを完了した日が合計50日', stat: 'days', goal: 50, tier: 3 },
  { id: 'big50', name: '大物食い', icon: '🦈', desc: '「大」以上のタスクを50件完了', stat: 'big', goal: 50, tier: 3 },
  { id: 'early50', name: '朝の達人', icon: '☀️', desc: '朝10時までに50件完了', stat: 'early', goal: 50, tier: 3 },
  { id: 'ontime100', name: '納期の守護者', icon: '🛡️', desc: '期限つきのタスクを期限内に100件完了', stat: 'ontime', goal: 100, tier: 3 },
  { id: 'help100', name: '縁の下の力持ち', icon: '🏋️', desc: '他の人のタスクを100回進める', stat: 'helps', goal: 100, tier: 3 },
  { id: 'req20', name: '指名の多い人', icon: '📮', desc: '依頼されたタスクを20件完了', stat: 'requests', goal: 20, tier: 3 },
  { id: 'comment10', name: 'ひとこと添える', icon: '✍️', desc: 'コメントを10件書く', stat: 'comments', goal: 10, tier: 1 },
  { id: 'react10', name: 'いいね名人', icon: '👏', desc: 'リアクションを10回付ける', stat: 'reactions', goal: 10, tier: 1 },
  { id: 'rescue10', name: '救援隊長', icon: '⛑️', desc: '困っている人のタスクに10回コメントで助ける', stat: 'rescues', goal: 10, tier: 2 },
  { id: 'lv10', name: '一人前の冒険者', icon: '🎗️', desc: 'レベル10になる', stat: 'level', goal: 10, tier: 1 },
  { id: 'lv30', name: '歴戦の勇士', icon: '🏅', desc: 'レベル30になる', stat: 'level', goal: 30, tier: 3 },
  { id: 'lv50', name: '生ける伝説', icon: '🐉', desc: 'レベル50になる', stat: 'level', goal: 50, tier: 4 },
  { id: 'stage20', name: '歴戦の冒険者', icon: '⚔️', desc: 'ステージ20をクリア', stat: 'cleared', goal: 20, tier: 3 },
  { id: 'hundred1', name: '豪運の百連', icon: '💫', desc: '宝箱の100連ガチャを回す', stat: 'hundredPulls', goal: 1, tier: 2 },
  { id: 'chest100', name: '宝の山', icon: '💰', desc: '宝箱を100回開ける（10連は10回）', stat: 'chests', goal: 100, tier: 2 },
  { id: 'chest500', name: '財宝王', icon: '🏴‍☠️', desc: '宝箱を500回開ける（100連は100回）', stat: 'chests', goal: 500, tier: 3 },
  { id: 'ssr5', name: 'SSRコレクター', icon: '✨', desc: 'SSR以上の装備を5個持つ', stat: 'ssr', goal: 5, tier: 3 },
  { id: 'ur3', name: '虹の収集家', icon: '🌈', desc: 'URの装備を3個持つ', stat: 'ur', goal: 3, tier: 3 },
  { id: 'plus5', name: '鍛冶見習い', icon: '⚒️', desc: '装備を+5まで強化する', stat: 'maxPlus', goal: 5, tier: 1 },
  { id: 'ten10', name: 'ガチャ好き', icon: '🎲', desc: '宝箱の10連ガチャを10回回す', stat: 'tenPulls', goal: 10, tier: 2 },
  { id: 'pet2', name: '育て上手', icon: '🐣', desc: 'ペットを★2まで進化させる', stat: 'petMax', goal: 2, tier: 2 },
  { id: 'codex25', name: '図鑑の入口', icon: '🔖', desc: '図鑑を25%うめる', stat: 'codex', goal: 25, tier: 1 },
  { id: 'codex75', name: '図鑑の探究者', icon: '🔍', desc: '図鑑を75%うめる', stat: 'codex', goal: 75, tier: 3 },
  { id: 'coop3', name: '息の合う仲間', icon: '🤝', desc: '協力クエストの報酬を3回受け取る', stat: 'coops', goal: 3, tier: 2 },
  { id: 'lab10f', name: '迷宮の探索者', icon: '🧭', desc: '時の迷宮で10階を突破', stat: 'labBest', goal: 10, tier: 2 },
  { id: 'lab20', name: '時を越える者', icon: '⌛', desc: '時の迷宮で20階を突破', stat: 'labBest', goal: 20, tier: 3 },
  { id: 'bonus5', name: 'コツコツ派', icon: '🎁', desc: 'ミッションの宝箱を5日受け取る', stat: 'bonusDays', goal: 5, tier: 1 },
]
/** 隠し実績 (取るまで「？？？」) */
export const HIDDEN_ACHIEVEMENTS: AchievementDef[] = [
  { id: 'h_night', name: '夜ふかしの番人', icon: '🦉', desc: '夜22時〜朝4時に10件完了', stat: 'night', goal: 10, tier: 2, hidden: true },
  { id: 'h_weekend', name: '休日出勤', icon: '🏖️', desc: '土日に10件完了', stat: 'weekend', goal: 10, tier: 2, hidden: true },
  { id: 'h_rush', name: '電光石火', icon: '⚡', desc: '1日に15件完了', stat: 'maxDay', goal: 15, tier: 3, hidden: true },
  { id: 'h_talker', name: '話し上手', icon: '💬', desc: 'コメントを50件書く', stat: 'comments', goal: 50, tier: 2, hidden: true },
  { id: 'h_cheer', name: '応援団長', icon: '📣', desc: 'リアクションを30回付ける', stat: 'reactions', goal: 30, tier: 2, hidden: true },
  { id: 'h_xl5', name: '伝説の請負人', icon: '🏰', desc: '「特大」のタスクを5件完了', stat: 'xl', goal: 5, tier: 3, hidden: true },
  { id: 'h_ur', name: '虹をつかむ者', icon: '🌈', desc: 'URの装備を手に入れる', stat: 'ur', goal: 1, tier: 3, hidden: true },
  { id: 'h_days100', name: '百日の功', icon: '💯', desc: 'タスクを完了した日が合計100日', stat: 'days', goal: 100, tier: 4, hidden: true },
  { id: 'h_twoways', name: '二つの道', icon: '🔀', desc: '隠し職業「複合職」を見つける', stat: 'secretJobs', goal: 1, tier: 3, hidden: true },
  { id: 'h_hero', name: '真の勇者', icon: '🌠', desc: '職業「勇者」にたどり着く', stat: 'hero', goal: 1, tier: 4, hidden: true },
  { id: 'h_secret3', name: '秘伝の継承者', icon: '📜', desc: '隠しスキルを3つ覚える', stat: 'secretSkills', goal: 3, tier: 3, hidden: true },
  { id: 'h_plus10', name: '鍛冶の極み', icon: '🔨', desc: '装備を+10まで強化する', stat: 'maxPlus', goal: 10, tier: 3, hidden: true },
  { id: 'h_rich', name: '大富豪', icon: '💎', desc: 'ゴールドを5000貯める', stat: 'gold', goal: 5000, tier: 3, hidden: true },
  { id: 'h_perfect', name: '皆勤賞', icon: '🗓️', desc: 'ミッションの宝箱を20日受け取る', stat: 'bonusDays', goal: 20, tier: 2, hidden: true },
  { id: 'h_hundred5', name: '百連の覇者', icon: '🎇', desc: '宝箱の100連ガチャを5回回す', stat: 'hundredPulls', goal: 5, tier: 3, hidden: true },
  { id: 'h_chest1000', name: '宝の海を泳ぐ者', icon: '🐳', desc: '宝箱を1000回開ける', stat: 'chests', goal: 1000, tier: 4, hidden: true },
  { id: 'h_rush25', name: '疾風迅雷', icon: '🌩️', desc: '1日に25件完了', stat: 'maxDay', goal: 25, tier: 3, hidden: true },
  { id: 'h_night50', name: '夜の支配者', icon: '🌙', desc: '夜22時〜朝4時に50件完了', stat: 'night', goal: 50, tier: 3, hidden: true },
  { id: 'h_weekend50', name: '休日の英雄', icon: '🏝️', desc: '土日に50件完了', stat: 'weekend', goal: 50, tier: 3, hidden: true },
  { id: 'h_ten50', name: '回し続ける者', icon: '🔁', desc: '宝箱の10連ガチャを50回回す', stat: 'tenPulls', goal: 50, tier: 3, hidden: true },
  { id: 'h_rich20k', name: '黄金郷の主', icon: '👑', desc: 'ゴールドを20000貯める', stat: 'gold', goal: 20000, tier: 3, hidden: true },
  { id: 'h_secret6', name: '秘伝の大家', icon: '🗝️', desc: '隠しスキルを6つ覚える', stat: 'secretSkills', goal: 6, tier: 3, hidden: true },
  { id: 'h_lab40', name: '永劫の旅人', icon: '♾️', desc: '時の迷宮で40階を突破', stat: 'labBest', goal: 40, tier: 4, hidden: true },
]
ACHIEVEMENTS.push(...HIDDEN_ACHIEVEMENTS)

export const ACHIEVEMENT_MAP: Record<string, AchievementDef> = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]))

export const achieved = (a: AchievementDef, s: AchievementStats) => s[a.stat] >= a.goal

/**
 * 連続日数。days は完了した日 (JST の通し日番号) の一覧。
 * 今日まだ完了していなくても、昨日まで続いていれば途切れていない扱い
 */
export function streakOf(days: number[], today: number) {
  const set = new Set(days)
  let d = set.has(today) ? today : today - 1
  let n = 0
  while (set.has(d)) {
    n++
    d--
  }
  return n
}

/** これまでの最長連続日数 */
export function bestStreakOf(days: number[]) {
  const sorted = [...new Set(days)].sort((a, b) => a - b)
  let best = 0
  let run = 0
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1
    best = Math.max(best, run)
  }
  return best
}
