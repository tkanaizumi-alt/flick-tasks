import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, m as motion } from 'motion/react'
import {
  BRANCHES,
  effectLabel,
  CHEST_COST,
  CHEST_COUNTS,
  TEN_PULL,
  TEN_PULL_SR,
  HUNDRED_PULL,
  HUNDRED_ROOM,
  UR_PITY,
  invMax,
  RARITY_ORDER,
  SKILLS,
  SKINS,
  SLOTS,
  STATS,
  canLearn,
  effectiveStats,
  enemyForStage,
  FAV_WEAPON_ATK,
  isFavWeapon,
  levelInfo,
  masterText,
  MASTER_HALF,
  weaponsText,
  skinCondition,
  skinUnlocked,
  spInfo,
  winRate,
  type BattleResult,
  type Item,
  type PlayerState,
  type StatKey,
} from '../../shared/game'
import { api, HttpError, type ChestSold, type Mission } from '../api'
import { store } from '../store'
import { bestGear } from '../../shared/optimize'
import { BattleModal } from '../components/BattleModal'
import { TurnBattleModal } from '../components/TurnBattle'
import type { TurnBattleInfo, TurnKind } from '../api'
import { CharacterHeader } from '../components/CharacterHeader'
import { ChestReveal, ChestRevealMany, ItemCard, ItemSheet, MergeSheet } from '../components/Loot'
import { StageMap } from '../components/StageMap'
import { GearIcon } from '../components/GearIcon'
import { Avatar } from '../components/Dock'
import type { Celebration } from '../components/Rewards'
import { Achievements } from '../components/Achievements'
import { EventBanner, EventBossPanel, PetPanel, RaidPanel, ShopPanel, SparPanel } from '../components/GameExtras'
import { CodexPanel, CoopPanel, SetSummary } from '../components/Collection'
import { LabyrinthPanel } from '../components/Labyrinth'

import type { BattleMode } from '../components/BattleModal'
import { DEFAULT_MERGE, EVENT_SKINS, REMATCH_DAILY, bulkMergePlan, type MergeOptions, hasEventSkin, materialsFor, rematchGold } from '../../shared/extras'

type Tab = 'battle' | 'loot' | 'mission' | 'train' | 'achieve'

/** 持ち物の並び順: 新しい順 / レア度順 (同じなら強化の高い順) / 部位順 (頭・胴体・靴・武器、その中はレア度順) */
type InvSort = 'new' | 'rarity' | 'slot'
const INV_SORT_KEY = 'flick.sort.items'
/** 一括合成の条件 (この端末に残す) */
const MERGE_KEY = 'flick.merge.opts'
const INV_SORTS: { key: InvSort; label: string }[] = [
  { key: 'new', label: '新しい順' },
  { key: 'rarity', label: 'レア度順' },
  { key: 'slot', label: '部位順' },
]
/** バトルの進め方: オート (結果を再生) / ターン制 (毎ターン行動を選ぶ)。この端末に保存 */
type BattleStyle = 'auto' | 'turn'
const BATTLE_STYLE_KEY = 'flick.battle.style'

const rarityRank = (i: Item) => RARITY_ORDER.indexOf(i.rarity)
const slotRank = (i: Item) => SLOTS.findIndex((s) => s.key === i.slot)
// 新しい順はサーバーの並び (入手が新しい順) のまま
const INV_CMP: Record<InvSort, (a: Item, b: Item) => number> = {
  new: () => 0,
  rarity: (a, b) => rarityRank(a) - rarityRank(b) || (b.plus ?? 0) - (a.plus ?? 0) || slotRank(a) - slotRank(b),
  slot: (a, b) => slotRank(a) - slotRank(b) || rarityRank(a) - rarityRank(b) || (b.plus ?? 0) - (a.plus ?? 0),
}

interface Props {
  player: PlayerState
  name: string
  picture?: string
  onPlayer: (p: PlayerState) => void
  toast: (text: string) => void
  onCelebrate?: (c: Celebration) => void
}

export function Adventure({ player, name, picture, onPlayer, toast, onCelebrate }: Props) {
  const [tab, setTab] = useState<Tab>('battle')
  const [busy, setBusy] = useState(false)
  const [battle, setBattle] = useState<{ result: BattleResult; reward: { gold: number; item: Item | null; seed?: boolean } | null; mode?: BattleMode } | null>(null)
  // 腕試し・限定ボスのあとに一覧を読み直す
  const [arenaTick, setArenaTick] = useState(0)
  // 過去のボスと再戦: 地図で選んだステージと、今日の残り回数
  const [picked, setPicked] = useState<number | null>(null)
  const [rematchLeft, setRematchLeft] = useState<number | null>(null)
  useEffect(() => {
    api.rematchState().then((r) => setRematchLeft(r.left), () => {})
  }, [arenaTick])
  const pickedEnemy = picked ? enemyForStage(picked) : null
  const pickedRate = useMemo(() => (pickedEnemy ? winRate(player, pickedEnemy) : 0), [player, pickedEnemy?.stage])
  // ターン制バトル: 進め方の切り替えと、戦っている最中 (続き) のバトル
  const [style, setStyleState] = useState<BattleStyle>(() => (store.get<BattleStyle>(BATTLE_STYLE_KEY, 'auto') === 'turn' ? 'turn' : 'auto'))
  const setStyle = (v: BattleStyle) => {
    setStyleState(v)
    store.set(BATTLE_STYLE_KEY, v)
  }
  const [turnBattle, setTurnBattle] = useState<TurnBattleInfo | null>(null)
  const [pending, setPending] = useState<TurnBattleInfo | null>(null)
  useEffect(() => {
    api.turnActive().then((r) => setPending(r.battle), () => {})
  }, [])
  const startTurn = async (kind: TurnKind, stage?: number) => {
    if (busy) return
    setBusy(true)
    try {
      const b = await api.turnStart(kind, stage)
      setPending(null)
      setTurnBattle(b)
      if (kind === 'rematch') api.rematchState().then((r) => setRematchLeft(r.left), () => {})
    } catch (e) {
      toast(e instanceof HttpError && e.reason ? e.reason : '始められませんでした')
    } finally {
      setBusy(false)
    }
  }
  const me = { name, picture, skin: player.skin }
  const [reveal, setReveal] = useState<Item | null>(null)
  const [revealMany, setRevealMany] = useState<Item[] | null>(null)
  /** 100 連で自動で売ったもの (まとめて開けた画面に出す) */
  const [revealSold, setRevealSold] = useState<ChestSold | null>(null)
  const [merging, setMerging] = useState(false)
  const [mergeOpts, setMergeOptsState] = useState<MergeOptions>(() => ({ ...DEFAULT_MERGE, ...store.get<Partial<MergeOptions>>(MERGE_KEY, {}) }))
  const setMergeOpts = (patch: Partial<MergeOptions>) =>
    setMergeOptsState((o) => {
      const next = { ...o, ...patch }
      store.set(MERGE_KEY, next)
      return next
    })
  const [openItem, setOpenItem] = useState<Item | null>(null)
  const [missions, setMissions] = useState<Mission[]>([])
  const [confirmReset, setConfirmReset] = useState(false)
  // 持ち物の並び順 (この端末に保存)
  const [invSort, setInvSortState] = useState<InvSort>(() => {
    const v = store.get<InvSort>(INV_SORT_KEY, 'new')
    return v in INV_CMP ? v : 'new'
  })
  const setInvSort = (v: InvSort) => {
    setInvSortState(v)
    store.set(INV_SORT_KEY, v)
  }
  const items = useMemo(() => [...player.items].sort(INV_CMP[invSort]), [player.items, invSort])
  // 一括合成でできること (同じ部位・同じレア度の装備どうし)
  const mergePlan = useMemo(() => bulkMergePlan(player.items, Object.values(player.equipped) as string[], mergeOpts), [player.items, player.equipped, mergeOpts])
  const sp = spInfo(player)
  const achievedIds = useMemo(() => (player.achievements ?? []).map((a) => a.id), [player.achievements])
  const eff = effectiveStats(player)
  const enemy = enemyForStage(player.stage)
  const rate = useMemo(() => winRate(player, enemy), [player, enemy.stage])
  const claimable = missions.filter((m) => m.done && !m.claimed).length

  const loadMissions = useCallback(() => {
    api.missions().then((r) => setMissions(r.missions), () => {})
  }, [])
  useEffect(loadMissions, [loadMissions, player.xp])

  const run = async <T extends { player: PlayerState }>(fn: () => Promise<T>): Promise<T | null> => {
    if (busy) return null
    setBusy(true)
    try {
      const r = await fn()
      onPlayer(r.player)
      return r
    } catch (e) {
      toast(e instanceof HttpError && e.reason ? e.reason : '失敗しました')
      return null
    } finally {
      setBusy(false)
    }
  }

  // おまかせ装備: 組み合わせをシミュレーションで比べて、一番勝てるものをまとめて装備する
  const [optimizing, setOptimizing] = useState(false)
  const autoEquip = async () => {
    setOptimizing(true)
    // 計算の前に「考え中」を描くため 1 フレーム待つ
    await new Promise((ok) => setTimeout(ok, 30))
    try {
      const best = bestGear(player)
      if (!best.changed) {
        toast(`今の装備が一番です（勝率 ${Math.round(best.rate * 100)}%）`)
        return
      }
      const set = Object.fromEntries(SLOTS.map((s) => [s.key, best.equipped[s.key] ?? null]))
      const r = await run(() => api.equipSet(set))
      if (!r) return
      // 勝率が変わらないとき (どちらも 0% や 100%) は、攻撃と体力の変化を出す
      const a = effectiveStats(player)
      const b = effectiveStats(r.player)
      const before = Math.round(best.before * 100)
      const after = Math.round(best.rate * 100)
      toast(before !== after ? `おまかせで装備しました（勝率 ${before}% → ${after}%）` : `おまかせで装備しました（攻撃 ${a.atk}→${b.atk}・体力 ${a.hp}→${b.hp}）`)
    } finally {
      setOptimizing(false)
    }
  }

  const challenge = async () => {
    if (style === 'turn') return startTurn('stage')
    const r = await run(api.battle)
    if (r) {
      setBattle({ result: r.result, reward: r.reward })
      loadMissions()
    }
  }

  const TABS: { key: Tab; label: string; badge?: number }[] = [
    { key: 'battle', label: 'バトル' },
    { key: 'loot', label: '宝箱' },
    { key: 'mission', label: 'ミッション', badge: claimable },
    { key: 'train', label: '育成', badge: Math.max(0, sp.free) },
    { key: 'achieve', label: '実績' },
  ]

  return (
    <div className="adv" data-testid="adventure">
      <CharacterHeader name={name} picture={picture} player={player} gold />
      <EventBanner refresh={player.xp} />

      <div className="sub-tabs glass" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={`sub-tab ${tab === t.key ? 'on' : ''}`} onClick={() => setTab(t.key)} data-testid={`adv-${t.key}`}>
            {tab === t.key && <motion.span layoutId="sub-pill" className="stab-pill" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
            <span className="stab-label">{t.label}</span>
            {!!t.badge && <span className="sub-badge">{t.badge}</span>}
          </button>
        ))}
      </div>

      {tab === 'battle' && (
        <>
          <div className="battle-style" role="radiogroup" aria-label="バトルの進め方" data-testid="battle-style">
            <span className="muted">バトルの進め方</span>
            {(
              [
                ['auto', '⚡ オート'],
                ['turn', '🎮 ターン制'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} role="radio" aria-checked={style === k} className={`sort-btn ${style === k ? 'on' : ''}`} onClick={() => setStyle(k)} data-testid={`style-${k}`}>
                {label}
              </button>
            ))}
          </div>
          {pending && (
            <button className="pill-btn ghost resume-battle" onClick={() => {
                setTurnBattle(pending)
                setPending(null)
              }} data-testid="turn-resume">
              ⚔️ 続きのバトルがあります（{pending.state.enemy.name}・ターン{pending.state.turns.length}）
            </button>
          )}
          <LabyrinthPanel me={me} onPlayer={onPlayer} toast={toast} />
          <RaidPanel
            refresh={player.xp}
            toast={toast}
            onReward={(r) => {
              onPlayer(r.player)
              if (r.item) setReveal(r.item)
              toast(`💰${r.gold}${r.seed ? ' と 🌱 SPのタネ（SP+1）' : ''} を受け取りました`)
            }}
          />
          <CoopPanel
            refresh={player.xp}
            toast={toast}
            onReward={(r) => {
              onPlayer(r.player)
              if (r.item) setReveal(r.item)
              toast(`協力クエストの報酬 💰${r.gold} を受け取りました`)
            }}
          />
          <EventBossPanel
            player={player}
            busy={busy}
            refresh={arenaTick}
            onFight={async () => {
              if (style === 'turn') {
                await startTurn('event')
                setArenaTick((n) => n + 1)
                return
              }
              const r = await run(api.fightEventBoss)
              if (r) {
                setBattle({ result: r.result, reward: r.reward, mode: 'event' })
                setArenaTick((n) => n + 1)
              }
            }}
          />
          <section className="panel glass boss" data-testid="boss">
            <div className="boss-icon">{enemy.icon}</div>
            <div className="boss-body">
              <div className="boss-stage">ステージ {enemy.stage}</div>
              <div className="boss-name">{enemy.name}</div>
              <div className="boss-stats">
                HP {enemy.hp} ・ 攻撃 {enemy.atk}
              </div>
              <div className="rate">
                <div className="rate-bar">
                  <span style={{ width: `${Math.round(rate * 100)}%` }} className={rate >= 0.6 ? 'good' : rate >= 0.3 ? 'mid' : 'bad'} />
                </div>
                <span className="rate-text" data-testid="win-rate">
                  勝率 {Math.round(rate * 100)}%
                </span>
              </div>
            </div>
            <button className="pill-btn primary" onClick={challenge} disabled={busy} data-testid="fight">
              挑戦
            </button>
          </section>
          <section className="panel glass">
            <div className="panel-head">
              <h2>冒険の地図</h2>
              <span className="muted">{player.stage > 1 ? '倒したボスを押すと再戦' : '撃破で 💰 と 🎁'}</span>
            </div>
            <StageMap stage={player.stage} picked={picked} onPick={(n) => setPicked(picked === n ? null : n)} />
            {pickedEnemy && (
              <div className="rematch-bar" data-testid="rematch">
                <span className="rematch-icon">{pickedEnemy.icon}</span>
                <span className="rematch-body">
                  <b>
                    再戦 ステージ{pickedEnemy.stage} {pickedEnemy.name}
                  </b>
                  <span className="muted">
                    勝率 {Math.round(pickedRate * 100)}% ・ 勝つと💰{rematchGold(pickedEnemy.stage)}（ステージは進みません）
                  </span>
                </span>
                <button
                  className="pill-btn primary small"
                  disabled={busy || rematchLeft === 0}
                  onClick={async () => {
                    if (style === 'turn') return startTurn('rematch', pickedEnemy.stage)
                    const r = await run(() => api.rematch(pickedEnemy.stage))
                    if (r) {
                      setBattle({ result: r.result, reward: r.reward, mode: 'rematch' })
                      setRematchLeft(r.left)
                      loadMissions()
                    }
                  }}
                  data-testid="rematch-fight"
                >
                  {rematchLeft === 0 ? 'また明日' : `再戦（今日あと${rematchLeft ?? REMATCH_DAILY}回）`}
                </button>
              </div>
            )}
          </section>
          <SparPanel
            busy={busy}
            refresh={arenaTick}
            onSpar={async (p) => {
              setBusy(true)
              try {
                const r = await api.spar(p.id)
                setBattle({ result: r.result, reward: null, mode: 'spar' })
                setArenaTick((n) => n + 1)
              } catch (e) {
                toast(e instanceof HttpError && e.reason ? e.reason : '失敗しました')
              } finally {
                setBusy(false)
              }
            }}
          />
          <section className="panel glass mine">
            <div className="mine-stats">
              {STATS.map((s) => (
                <span key={s.key}>
                  {s.label} <b>{eff[s.key]}</b>
                </span>
              ))}
            </div>
          </section>
        </>
      )}

      {tab === 'loot' && (
        <>
          <section className="panel glass chest-panel">
            <div className="chest-icon">🎁</div>
            <div className="chest-body">
              <div className="chest-title">宝箱</div>
              <div className="muted">N 69.5% ・ R 18% ・ SR 9% ・ SSR 3% ・ UR 0.5%</div>
              <div className="chest-ten">🎰 {TEN_PULL}連は SR以上{TEN_PULL_SR}個確定 ・ {HUNDRED_PULL}連は SSR以上確定</div>
              <div className="chest-pity" data-testid="chest-pity">
                🌈 あと<b>{UR_PITY - (player.urPity ?? 0)}</b>回でUR確定
                <span className="chest-pity-bar">
                  <i style={{ width: `${((player.urPity ?? 0) / UR_PITY) * 100}%` }} />
                </span>
              </div>
              <div className="muted chest-note">{HUNDRED_PULL}連はN・Rを自動で売ります（持ち物の空き{HUNDRED_ROOM}個から）</div>
            </div>
            <div className="chest-btns">
              {CHEST_COUNTS.map((n) => (
                <button
                  key={n}
                  className={`pill-btn ${n === 1 ? 'primary' : n === HUNDRED_PULL ? 'ten hundred' : 'ten'}`}
                  disabled={busy || player.gold < CHEST_COST * n || invMax(player) - player.items.length < (n === HUNDRED_PULL ? HUNDRED_ROOM : n)}
                  data-testid={n === 1 ? 'open-chest' : `open-chest-${n}`}
                  onClick={async () => {
                    const r = await run(() => api.chest(n))
                    if (!r) return
                    if (r.items.length > 1 || r.sold) {
                      setRevealSold(r.sold ?? null)
                      setRevealMany(r.items)
                    } else setReveal(r.item)
                  }}
                >
                  {n > 1 && <small>{n}連</small>}💰{CHEST_COST * n}
                </button>
              ))}
            </div>
          </section>

          <ShopPanel
            player={player}
            busy={busy}
            onBuy={async (id, count = 1) => {
              const r = await run(() => api.buy(id, count))
              if (!r) return
              if (r.items && r.items.length > 1) {
                setRevealSold(null)
                setRevealMany(r.items)
              }
              else if (r.item) setReveal(r.item)
              else toast(id === 'boost' ? 'XP2倍チケットを手に入れました' : id === 'bag' ? '持ち物の枠が増えました' : id === 'seed' ? '🌱 SPのタネでSPが1増えました' : 'みんなに差し入れしました 🍩')
            }}
          />

          <section className="panel glass">
            <div className="panel-head">
              <h2>装備中</h2>
              {player.items.length > 0 && (
                <button className="pill-btn primary small" disabled={busy || optimizing} onClick={autoEquip} data-testid="auto-equip" title="持っている装備から、今のボスに一番勝ちやすい組み合わせを選びます">
                  {optimizing ? '考え中…' : '✨ おまかせ装備'}
                </button>
              )}
            </div>
            <div className="equip-slots">
              {SLOTS.map((s) => {
                const item = player.items.find((i) => i.id === player.equipped[s.key])
                const fav = !!item && isFavWeapon(player.job, item)
                return (
                  <button key={s.key} className={`equip-slot ${item ? `r-${item.rarity}` : 'vacant'}`} onClick={() => item && setOpenItem(item)} data-testid={`slot-${s.key}`}>
                    <span className="slot-part">{s.label}</span>
                    {fav && (
                      <span className="fav-badge" data-testid="fav-weapon" title={`${player.job.name}の得意武器: 攻撃+${Math.round(FAV_WEAPON_ATK * 100)}%`}>
                        得意
                      </span>
                    )}
                    <GearIcon slot={s.key} rarity={item?.rarity} name={item?.name} />
                    <span className="slot-label">{item?.name ?? 'なし'}</span>
                  </button>
                )
              })}
            </div>
            <SetSummary player={player} />
          </section>

          <section className="panel glass">
            <div className="panel-head">
              <h2>持ち物</h2>
              <span className="inv-head">
                <span className="muted">
                  {player.items.length}/{invMax(player)}
                </span>
              </span>
            </div>
            {player.items.length > 1 && (
              <div className="merge-opts" data-testid="merge-opts">
                <button
                  className="pill-btn ghost small"
                  disabled={busy || !mergePlan.length}
                  onClick={() => setMerging(true)}
                  data-testid="merge-all"
                  title={mergePlan.length ? '同じ部位の装備をまとめて合成します' : '今の条件で合成できる装備はありません'}
                >
                  ⚒️ 一括合成{mergePlan.length ? `（${mergePlan.length}）` : ''}
                </button>
                <button
                  className={`sort-btn ${mergeOpts.effects ? 'on' : ''}`}
                  role="switch"
                  aria-checked={mergeOpts.effects}
                  onClick={() => setMergeOpts({ effects: !mergeOpts.effects })}
                  data-testid="merge-opt-effects"
                  title="✦ 特殊効果のある装備も素材にする"
                >
                  ✦付きも素材に
                </button>
                <button
                  className={`sort-btn ${mergeOpts.lowerMax ? 'on' : ''}`}
                  role="switch"
                  aria-checked={mergeOpts.lowerMax}
                  onClick={() => setMergeOpts({ lowerMax: !mergeOpts.lowerMax })}
                  data-testid="merge-opt-lower"
                  title="1つ下のレア度の+10の装備も素材にする（1段階ぶん）"
                >
                  下のレア度の+10も
                </button>
                <label className="merge-rarity">
                  <span className="muted">レア度</span>
                  <select value={mergeOpts.maxRarity} onChange={(e) => setMergeOpts({ maxRarity: e.target.value as MergeOptions['maxRarity'] })} data-testid="merge-opt-rarity">
                    {(['N', 'R', 'SR', 'SSR', 'UR'] as const).map((r) => (
                      <option key={r} value={r}>
                        {r === 'N' ? 'Nだけ' : `N〜${r}`}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {player.items.length > 1 && (
              <div className="sort-row inv-sort" role="radiogroup" aria-label="持ち物の並び順" data-testid="inv-sort">
                {INV_SORTS.map((s) => (
                  <button key={s.key} role="radio" aria-checked={invSort === s.key} className={`sort-btn ${invSort === s.key ? 'on' : ''}`} onClick={() => setInvSort(s.key)} data-testid={`inv-sort-${s.key}`}>
                    {s.label}
                  </button>
                ))}
              </div>
            )}
            {player.items.length === 0 ? (
              <p className="muted">宝箱を開けるか、ボスを倒すと手に入ります</p>
            ) : (
              <div className="inv-grid">
                {items.map((it) => (
                  <ItemCard key={it.id} item={it} equipped={Object.values(player.equipped).includes(it.id)} fav={isFavWeapon(player.job, it)} onClick={() => setOpenItem(it)} />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {tab === 'achieve' && (
        <>
          <CodexPanel player={player} onPlayer={onPlayer} toast={toast} />
          <Achievements player={player} busy={busy} onTitle={(id) => run(() => api.setTitle(id))} />
        </>
      )}

      {tab === 'mission' && (
        <section className="panel glass" data-testid="missions">
          <div className="panel-head">
            <h2>今日のミッション</h2>
            {claimable > 0 ? (
              <button
                className="pill-btn primary small"
                disabled={busy}
                data-testid="claim-all"
                onClick={async () => {
                  const r = await run(() => api.claimAll())
                  if (!r) return
                  setMissions(r.missions)
                  if (r.item) setReveal(r.item)
                  toast(`${r.count}個まとめて受け取りました（💰${r.gold}${r.item ? '・🎁宝箱' : ''}）`)
                }}
              >
                まとめて受け取る（{claimable}）
              </button>
            ) : (
              <span className="muted">毎日 0 時に更新</span>
            )}
          </div>
          <ul className="mission-list">
            {missions.map((m) => (
              <li key={m.id} className={`mission ${m.claimed ? 'claimed' : m.done ? 'ready' : ''}`}>
                <div className="mission-body">
                  <div className="mission-label">{m.label}</div>
                  <div className="mission-bar">
                    <span style={{ transform: `scaleX(${m.value / m.goal})` }} />
                  </div>
                  <div className="muted">
                    {m.value}/{m.goal} ・ {m.chest ? '🎁 宝箱' : `💰${m.gold}`}
                  </div>
                </div>
                <button
                  className="pill-btn primary small"
                  disabled={!m.done || m.claimed || busy}
                  data-testid={`claim-${m.id}`}
                  onClick={async () => {
                    const r = await run(() => api.claim(m.id))
                    if (!r) return
                    setMissions(r.missions)
                    if (r.item) setReveal(r.item)
                    else toast(`💰${r.gold} を受け取りました`)
                  }}
                >
                  {m.claimed ? '受取済' : '受け取る'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'train' && (
        <>
          <PetPanel
            player={player}
            busy={busy}
            onPet={(id) => run(() => api.setPet(id))}
            onRename={async (id, name) => {
              const r = await run(() => api.renamePet(id, name))
              if (r) toast(name.trim() ? `名前を「${name.trim()}」にしました` : 'もとの名前に戻しました')
              return !!r
            }}
            onEvolve={async (id) => {
              const r = await run(() => api.evolvePet(id))
              if (r) onCelebrate?.({ label: 'EVOLUTION', title: `★${r.level} に進化！`, sub: 'ペットの効果が大きくなりました' })
            }}
          />

          <section className="panel glass" data-testid="skins">
            <div className="panel-head">
              <h2>スキン</h2>
              <span className="muted">レベル・ステージで解放、💰で買えるものも</span>
            </div>
            <div className="skin-grid">
              <button className={`skin ${!player.skin ? 'on' : ''}`} disabled={busy || !player.skin} onClick={() => run(() => api.setSkin(null))} data-testid="skin-photo">
                <Avatar name={name} picture={picture} size={44} />
                <span className="skin-name">写真</span>
              </button>
              {SKINS.map((s) => {
                const open = skinUnlocked(s, levelInfo(player.xp).level, player.stage, player.ownedSkins, achievedIds)
                const on = player.skin === s.id
                // 隠しスキン: 取るまで姿も名前も見せない
                if (s.secret && !open) {
                  return (
                    <button key={s.id} className="skin locked secret" disabled data-testid={`skin-${s.id}`} title="隠し実績で解放">
                      <span className="skin-lock">❔</span>
                      <span className="skin-name">？？？</span>
                    </button>
                  )
                }
                // ゴールドで買うスキン: 買う前は値段を出し、押すと買ってそのまま着替える
                if (s.price && !open) {
                  return (
                    <button
                      key={s.id}
                      className="skin shop"
                      disabled={busy || player.gold < s.price}
                      onClick={async () => {
                        if (await run(() => api.buySkin(s.id))) toast(`スキン「${s.name}」を買いました`)
                      }}
                      data-testid={`skin-${s.id}`}
                      title={`💰${s.price}で買う`}
                    >
                      <Avatar name={s.name} skin={s.id} size={44} />
                      <span className="skin-name">💰{s.price}</span>
                    </button>
                  )
                }
                return (
                  <button
                    key={s.id}
                    className={`skin ${on ? 'on' : ''} ${open ? '' : 'locked'}`}
                    disabled={busy || on || !open}
                    onClick={() => run(() => api.setSkin(s.id))}
                    data-testid={`skin-${s.id}`}
                    title={open ? s.name : skinCondition(s)}
                  >
                    {open ? <Avatar name={s.name} skin={s.id} size={44} /> : <span className="skin-lock">🔒</span>}
                    <span className="skin-name">{open ? s.name : skinCondition(s)}</span>
                  </button>
                )
              })}
              {EVENT_SKINS.map((s) => {
                const open = hasEventSkin((player.achievements ?? []).map((a) => a.id), s.event)
                const on = player.skin === s.id
                return (
                  <button key={s.id} className={`skin event ${on ? 'on' : ''} ${open ? '' : 'locked'}`} disabled={busy || on || !open} onClick={() => run(() => api.setSkin(s.id))} data-testid={`skin-${s.id}`}>
                    {open ? <Avatar name={s.name} skin={s.id} size={44} /> : <span className="skin-lock">{s.emoji}</span>}
                    <span className="skin-name">{open ? s.name : `${s.eventName}限定`}</span>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="panel glass" data-testid="jobs">
            <div className="panel-head">
              <h2>冒険職</h2>
              <span className="muted">いつでも変更できます</span>
            </div>
            <div className="job-list">
              {player.jobs.map((j) => {
                const on = j.id === player.job.id
                return (
                  <button
                    key={j.id}
                    className={`job ${on ? 'on' : ''} ${j.tier > 1 ? `t${j.tier}` : ''}`}
                    disabled={busy || on}
                    onClick={() => run(() => api.setJob(j.id))}
                    data-testid={`job-${j.id}`}
                  >
                    <span className="job-icon">{j.icon}</span>
                    <span className="job-body">
                      <span className="job-name">
                        {j.name}
                        {j.tier === 2 && <em>上位職</em>}
                        {j.tier === 3 && <em>複合職</em>}
                        {j.stars && (
                          <span className="job-stars" title={`強さ ☆${j.stars} / 5`} aria-label={`強さ ☆${j.stars} / 5`} data-testid="job-stars" data-stars={j.stars}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <i key={n} className={j.stars! >= n ? 'full' : j.stars! >= n - 0.5 ? 'half' : ''}>★</i>
                            ))}
                          </span>
                        )}
                      </span>
                      <span className="job-desc">{j.desc}</span>
                      {(j.weapons?.length ?? 0) > 0 && (
                        <span className="job-weapons" data-testid="job-weapons">
                          得意武器: {weaponsText(j.weapons)}
                        </span>
                      )}
                      {j.master?.text && (
                        <span className={`job-master s${j.master.stage}`} data-testid="job-master">
                          🎖️ マスター報酬: {j.master.text}
                          <b>{j.master.stage === 2 ? '★★ 獲得' : j.master.stage === 1 ? '★ 半分獲得' : `Lv${MASTER_HALF}で半分`}</b>
                        </span>
                      )}
                      <span className="job-lv">
                        職業Lv {j.max ? 'MAX' : j.level}
                        <span className="job-bar">
                          <span style={{ transform: `scaleX(${j.current / j.next})` }} />
                        </span>
                      </span>
                    </span>
                    {on && <span className="job-on">選択中</span>}
                  </button>
                )
              })}
              {(player.lockedJobs ?? 0) > 0 && (
                <div className="job locked" data-testid="jobs-locked">
                  <span className="job-icon">❔</span>
                  <span className="job-body">
                    <span className="job-name">？？？</span>
                    <span className="job-desc">まだ見つかっていない職業があと {player.lockedJobs} つ</span>
                    <span className="job-hint" data-testid="jobs-hint">💡 ヒント: 他の役職も育ててみよう</span>
                  </span>
                </div>
              )}
            </div>
            {player.masterTotal && masterText(player.masterTotal) && (
              <p className="job-master-total" data-testid="master-total">
                🎖️ マスター報酬の合計（どの職業でも効く）: {masterText(player.masterTotal)}
              </p>
            )}
            <p className="muted job-note">
              今の職業の職業Lvが1上がるごとに攻撃・体力+1%（最大+30%）。得意武器を装備すると攻撃+{Math.round(FAV_WEAPON_ATK * 100)}%。職業Lv{MASTER_HALF}でマスター報酬の半分、Lv30（MAX）で全部が、ほかの職業に変えても残ります
            </p>
          </section>

          <section className="panel glass">
            <div className="panel-head">
              <h2>ステータス</h2>
              <span className="sp-head">
                {(player.bonusSp ?? 0) > 0 && (
                  <span className="muted seed-count" title="SPのタネで増えたSP" data-testid="seed-count">
                    🌱+{player.bonusSp}
                  </span>
                )}
                <span className={`sp-pill ${sp.free > 0 ? 'on' : ''}`} data-testid="sp-free">
                  SP {Math.max(0, sp.free)}
                </span>
              </span>
            </div>
            <ul className="stat-list">
              {STATS.map((s) => (
                <li key={s.key} className="stat-row">
                  <span className="stat-label">{s.label}</span>
                  <span className="stat-value" data-testid={`stat-${s.key}`}>
                    {eff[s.key as StatKey]}
                    <small>{s.unit}</small>
                  </span>
                  <span className="stat-pts">+{player.stats[s.key]}</span>
                  <button
                    className="plus"
                    aria-label={`${s.label}を上げる`}
                    data-testid={`plus-${s.key}`}
                    disabled={busy || sp.free < 1}
                    onClick={() => run(() => api.addStat(s.key))}
                  >
                    +
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel glass">
            <div className="panel-head">
              <h2>スキル</h2>
              {sp.spent > 0 && (
                <button
                  className={`reset-btn ${confirmReset ? 'confirm' : ''}`}
                  data-testid="reset"
                  onClick={() => {
                    if (!confirmReset) return setConfirmReset(true)
                    setConfirmReset(false)
                    run(api.resetBuild)
                  }}
                  onBlur={() => setConfirmReset(false)}
                >
                  {confirmReset ? '本当に振り直す？' : '↺ SPを振り直す'}
                </button>
              )}
            </div>
            {BRANCHES.map((b) => (
              <div key={b.key} className="branch">
                <div className="branch-head">
                  {b.icon} {b.label}
                </div>
                <div className="skill-row">
                  {SKILLS.filter((s) => s.branch === b.key).map((s) => {
                    const owned = player.skills.includes(s.id)
                    const reason = canLearn(player, s.id)
                    const locked = !owned && !!s.requires && !player.skills.includes(s.requires)
                    return (
                      <button
                        key={s.id}
                        className={`skill ${owned ? 'owned' : locked ? 'locked' : reason ? 'short' : 'ready'}`}
                        data-testid={`skill-${s.id}`}
                        disabled={owned || !!reason || busy}
                        onClick={async () => {
                          const r = await run(() => api.learn(s.id))
                          // 知恵 × 攻撃/守護 の組み合わせで隠しスキルが現れたらお祝い
                          const found = r?.revealed?.[0]
                          if (found) onCelebrate?.({ label: 'SECRET SKILL', title: `✦ ${found.name}`, sub: `${found.combo} で隠しスキルが現れた` })
                        }}
                        title={reason ?? ''}
                      >
                        <span className="skill-name">{s.name}</span>
                        <span className="skill-desc">{s.desc}</span>
                        <span className="skill-cost">{owned ? '習得済み' : `${s.cost} SP`}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            {(player.secretSkills.length > 0 || (player.lockedSecrets ?? 0) > 0) && (
              <div className="branch secret" data-testid="secret-skills">
                <div className="branch-head">✦ 隠しスキル</div>
                <div className="skill-row">
                  {player.secretSkills.map((s) => {
                    const short = !s.owned && sp.free < s.cost
                    return (
                      <button
                        key={s.id}
                        className={`skill secret-skill ${s.owned ? 'owned' : short ? 'short' : 'ready'}`}
                        data-testid={`secret-${s.id}`}
                        disabled={s.owned || short || busy}
                        onClick={() => run(() => api.learn(s.id))}
                      >
                        <span className="skill-name">{s.name}</span>
                        <span className="skill-combo">{s.combo}</span>
                        <span className="skill-desc">{s.desc}</span>
                        <span className="skill-cost">{s.owned ? '習得済み' : `${s.cost} SP`}</span>
                      </button>
                    )
                  })}
                  {(player.lockedSecrets ?? 0) > 0 && (
                    <div className="skill secret-skill locked" data-testid="secret-locked">
                      <span className="skill-name">？？？</span>
                      <span className="skill-desc">あと {player.lockedSecrets} つ。決まったスキルの組み合わせで現れます</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      <AnimatePresence>
        {battle && (
          <BattleModal
            result={battle.result}
            reward={battle.reward}
            mode={battle.mode}
            me={me}
            onClose={() => {
              setBattle(null)
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {turnBattle && (
          <TurnBattleModal
            key={turnBattle.id}
            battle={turnBattle}
            me={me}
            toast={toast}
            onPlayer={onPlayer}
            onClose={() => {
              // 途中で閉じたら「続き」から再開できる
              api.turnActive().then((r) => setPending(r.battle), () => {})
              setTurnBattle(null)
              loadMissions()
              setArenaTick((n) => n + 1)
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{reveal && <ChestReveal item={reveal} onClose={() => setReveal(null)} />}</AnimatePresence>
      <AnimatePresence>{revealMany && <ChestRevealMany items={revealMany} sold={revealSold} onClose={() => setRevealMany(null)} />}</AnimatePresence>
      <AnimatePresence>
        {merging && mergePlan.length > 0 && (
          <MergeSheet
            plan={mergePlan}
            opts={mergeOpts}
            busy={busy}
            onClose={() => setMerging(false)}
            onMerge={async () => {
              const r = await run(() => api.mergeAll(mergeOpts))
              if (!r) return
              setMerging(false)
              toast(`${r.merged}個の装備を強化しました（素材 ${r.used}個）`)
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {openItem && (
          <ItemSheet
            item={openItem}
            equipped={Object.values(player.equipped).includes(openItem.id)}
            current={player.items.find((i) => i.id === player.equipped[openItem.slot]) ?? null}
            busy={busy}
            onClose={() => setOpenItem(null)}
            onEquip={async (on) => {
              if (await run(() => api.equip(openItem.id, on))) setOpenItem(null)
            }}
            onSell={async () => {
              if (await run(() => api.sell(openItem.id))) setOpenItem(null)
            }}
            onFavorite={async (on) => {
              const r = await run(() => api.favorite(openItem.id, on))
              const next = r?.player.items.find((i) => i.id === openItem.id)
              if (next) setOpenItem(next)
            }}
            materials={materialsFor(openItem, player.items, Object.values(player.equipped) as string[])}
            job={player.job}
            gold={player.gold}
            stage={player.stage}
            onReforge={async () => {
              const r = await run(() => api.reforge(openItem.id))
              if (!r) return
              const next = r.player.items.find((i) => i.id === openItem.id)
              if (next) setOpenItem(next)
              toast('🔨 打ち直しました')
            }}
            onReroll={async () => {
              const r = await run(() => api.reroll(openItem.id))
              if (!r) return
              const next = r.player.items.find((i) => i.id === openItem.id)
              if (next) setOpenItem(next)
              toast(`✦ ${effectLabel(r.effect, openItem.rarity)} に付け直しました`)
            }}
            onEnhance={async (by, material) => {
              const r = await run(() => api.enhance(openItem.id, by, material))
              if (r) {
                const next = r.player.items.find((i) => i.id === openItem.id)
                if (next) setOpenItem(next)
                toast(next ? `+${next.plus ?? 0} になりました` : '強化しました')
              }
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
