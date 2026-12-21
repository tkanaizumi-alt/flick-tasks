import { useEffect, useState } from 'react'
import { m as motion } from 'motion/react'
import { effectLabel, FAV_WEAPON_ATK, isFavWeapon, RARITY_ORDER, WEAPON_KINDS, weaponKind, weaponsText, RARITY_SELL, REROLL_GOLD, SET_NEED, SLOTS, setEffectLabel, setOf, type Item, type JobDef } from '../../shared/game'
import { PLUS_MAX, enhanceGold, enhanceTo, higherRarity, lowerRarity, type MergeOptions, type MergeStep, REFORGE_GOLD, reforgeStats } from '../../shared/extras'
import { GearIcon } from './GearIcon'
import type { ChestSold } from '../api'

const slotLabel = (i: Pick<Item, 'slot' | 'name'>) => {
  const label = SLOTS.find((s) => s.key === i.slot)?.label ?? ''
  return i.slot === 'weapon' ? `${label}・${WEAPON_KINDS[weaponKind(i.name)].label}` : label
}
const statText = (i: Pick<Item, 'atk' | 'hp' | 'crit' | 'heal'>) =>
  [i.atk && `攻撃+${i.atk}`, i.hp && `体力+${i.hp}`, i.crit && `会心+${i.crit}%`, i.heal && `回復+${i.heal}`].filter(Boolean).join(' ')

export function ItemCard({ item, equipped, fav, onClick }: { item: Item; equipped?: boolean; fav?: boolean; onClick?: () => void }) {
  return (
    <button className={`item-card r-${item.rarity} ${equipped ? 'eq' : ''}`} onClick={onClick} data-testid="item" aria-label={`${item.rarity} ${item.name}`}>
      <span className="item-rarity">{item.rarity}</span>
      <GearIcon slot={item.slot} rarity={item.rarity} name={item.name} />
      <span className="item-name">
        {item.name}
        {item.plus ? <b className="item-plus">+{item.plus}</b> : null}
      </span>
      {item.effect && <span className="item-fx">✦</span>}
      {item.favorite && (
        <span className="item-heart" title="お気に入り (合成の素材にしない・売れない)" data-testid="item-heart">
          ♥
        </span>
      )}
      {equipped && <span className="item-eq">E</span>}
      {fav && (
        <span className="item-fav" title="今の職業の得意武器">
          ◎
        </span>
      )}
    </button>
  )
}

/** 宝箱を開ける演出: 揺れる → 開く → レア度の光とともに中身 */
export function ChestReveal({ item, onClose }: { item: Item; onClose: () => void }) {
  const [open, setOpen] = useState(false)
  const rare = item.rarity === 'UR' || item.rarity === 'SSR' || item.rarity === 'SR'
  const top = item.rarity === 'UR' || item.rarity === 'SSR'
  useEffect(() => {
    const t = setTimeout(() => setOpen(true), item.rarity === 'UR' ? 2000 : item.rarity === 'SSR' ? 1400 : item.rarity === 'SR' ? 1000 : 700)
    return () => clearTimeout(t)
  }, [item.rarity])
  // レアは開いた瞬間に振動 (SSR は長め)
  useEffect(() => {
    if (open && rare) navigator.vibrate?.(item.rarity === 'UR' ? [40, 40, 40, 40, 40, 40, 200] : item.rarity === 'SSR' ? [30, 40, 30, 40, 120] : [20, 40, 20])
  }, [open, rare, item.rarity])
  return (
    <>
      <motion.div className="scrim" onClick={open ? onClose : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div className="reveal" data-testid="chest-reveal" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
        {!open ? (
          <div className={`chest-shake ${rare ? 'rare' : ''} ${top ? 'ssr' : ''} ${item.rarity === 'UR' ? 'ur' : ''}`} onClick={() => setOpen(true)}>
            🎁
          </div>
        ) : (
          <div className={`reveal-card glass r-${item.rarity} ${rare ? 'rare' : ''}`} data-testid="reveal-card">
            {rare && (
              <>
                <div className={`rare-flash f-${item.rarity}`} aria-hidden="true" />
                <div className="rare-stamp" aria-hidden="true">
                  {item.rarity === 'UR' ? 'UR!!!' : item.rarity === 'SSR' ? 'SSR!!' : 'SR!'}
                </div>
                <div className="confetti burst" aria-hidden="true">
                  {Array.from({ length: item.rarity === 'UR' ? 40 : item.rarity === 'SSR' ? 28 : 14 }, (_, i) => (
                    <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.05}s` }} />
                  ))}
                </div>
              </>
            )}
            <div className="rays" aria-hidden="true" />
            <div className="reveal-rarity">{item.rarity}</div>
            <div className="reveal-icon">
              <GearIcon slot={item.slot} rarity={item.rarity} name={item.name} size={64} />
            </div>
            <div className="reveal-name">{item.name}</div>
            <div className="reveal-slot">{slotLabel(item)}</div>
            <div className="reveal-stats">{statText(item)}</div>
            {item.effect && <div className="reveal-fx">✦ {effectLabel(item.effect, item.rarity)}</div>}
            <button className="pill-btn primary" onClick={onClose} data-testid="reveal-close">
              OK
            </button>
          </div>
        )}
      </motion.div>
    </>
  )
}

/** まとめて開けた宝箱: 一番いいものの光で揺れる → 開くと中身を一覧 (いい順) */
export function ChestRevealMany({ items, sold, onClose }: { items: Item[]; sold?: ChestSold | null; onClose: () => void }) {
  const sorted = [...items].sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity))
  // 100 連で全部売った (持ち物に入ったものが無い) ときは、売ったものの一番いいレア度で演出する
  const soldBest = RARITY_ORDER.find((r) => (sold?.counts[r] ?? 0) > 0) ?? 'N'
  const best = sorted[0] ?? { rarity: soldBest }
  const rare = best.rarity === 'UR' || best.rarity === 'SSR' || best.rarity === 'SR'
  const top = best.rarity === 'UR' || best.rarity === 'SSR'
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setOpen(true), best.rarity === 'UR' ? 2000 : best.rarity === 'SSR' ? 1400 : best.rarity === 'SR' ? 1000 : 700)
    return () => clearTimeout(t)
  }, [best.rarity])
  useEffect(() => {
    if (open && rare) navigator.vibrate?.(best.rarity === 'UR' ? [40, 40, 40, 40, 40, 40, 200] : best.rarity === 'SSR' ? [30, 40, 30, 40, 120] : [20, 40, 20])
  }, [open, rare, best.rarity])
  // レア度ごとの数 (UR 1・SSR 2 … のように)
  const counts = RARITY_ORDER.map((r) => [r, items.filter((i) => i.rarity === r).length + (sold?.counts[r] ?? 0)] as const).filter(([, n]) => n > 0)
  const total = items.length + Object.values(sold?.counts ?? {}).reduce((a, n) => a + (n ?? 0), 0)
  return (
    <>
      <motion.div className="scrim" onClick={open ? onClose : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div className="reveal" data-testid="chest-reveal" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
        {!open ? (
          <div className={`chest-shake ${rare ? 'rare' : ''} ${top ? 'ssr' : ''} ${best.rarity === 'UR' ? 'ur' : ''}`} onClick={() => setOpen(true)}>
            🎁<span className="chest-count">×{total}</span>
          </div>
        ) : (
          <div className={`reveal-card multi glass r-${best.rarity} ${rare ? 'rare' : ''}`} data-testid="reveal-card">
            {rare && (
              <>
                <div className={`rare-flash f-${best.rarity}`} aria-hidden="true" />
                <div className="confetti burst" aria-hidden="true">
                  {Array.from({ length: best.rarity === 'UR' ? 40 : best.rarity === 'SSR' ? 28 : 14 }, (_, i) => (
                    <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.05}s` }} />
                  ))}
                </div>
              </>
            )}
            <div className="rays" aria-hidden="true" />
            <div className="reveal-rarity">{total}個 手に入れました</div>
            <div className="multi-counts">
              {counts.map(([r, n]) => (
                <span key={r} className={`multi-count r-${r}`}>
                  {r} ×{n}
                </span>
              ))}
            </div>
            {sold && (
              <div className="multi-sold" data-testid="reveal-sold">
                💰 {RARITY_ORDER.filter((r) => sold.counts[r]).map((r) => `${r}×${sold.counts[r]}`).join('・')} は自動で売りました（+{sold.gold}）
              </div>
            )}
            <ul className="multi-grid" data-testid="reveal-items">
              {sorted.map((i, k) => (
                <motion.li key={i.id} className={`multi-item r-${i.rarity}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(k * 0.05, 1.2) }} title={`${i.name}（${slotLabel(i)}）${statText(i)}`}>
                  <span className="multi-rarity">{i.rarity}</span>
                  <GearIcon slot={i.slot} rarity={i.rarity} name={i.name} size={30} />
                  <span className="multi-name">{i.name}</span>
                  {i.effect && <span className="item-fx">✦</span>}
                </motion.li>
              ))}
            </ul>
            <button className="pill-btn primary" onClick={onClose} data-testid="reveal-close">
              OK
            </button>
          </div>
        )}
      </motion.div>
    </>
  )
}

/** 一括合成の確認: どの装備が何段階上がり、どれが素材として消えるか */
export function MergeSheet({ plan, opts, busy, onClose, onMerge }: { plan: MergeStep<Item>[]; opts: MergeOptions; busy: boolean; onClose: () => void; onMerge: () => void }) {
  const used = plan.reduce((a, s) => a + s.materials.length, 0)
  return (
    <>
      <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div
        className="sheet glass merge-sheet"
        data-testid="merge-sheet"
        initial={{ y: '105%' }}
        animate={{ y: 0 }}
        exit={{ y: '105%' }}
        transition={{ type: 'spring', stiffness: 420, damping: 40 }}
      >
        <div className="grab-zone">
          <div className="grabber" />
        </div>
        <h3 className="merge-title">⚒️ 一括合成</h3>
        <p className="muted merge-note">
          同じ部位の装備をまとめて合成します（{opts.maxRarity === 'N' ? 'N だけ' : `N〜${opts.maxRarity}`}）。{plan.length}個が強くなり、素材の{used}個はなくなります。装備中と♥お気に入りの装備は素材にしません。
          {opts.effects ? <b className="merge-warn"> ✦ 付きの装備も素材になります。</b> : ' ✦ 付きの装備は素材にしません。'}
          {opts.lowerMax && ' 1つ下のレア度の+10も素材にします（1段階ぶん）。'}
        </p>
        <ul className="merge-list" data-testid="merge-plan">
          {plan.map((s) => (
            <li key={s.target.id} className={`merge-row r-${s.target.rarity}`}>
              <GearIcon slot={s.target.slot} rarity={s.target.rarity} name={s.target.name} size={26} />
              <span className="merge-body">
                <span className="merge-name">
                  <span className="item-rarity inline">{s.target.rarity}</span> {s.target.name}
                </span>
                <span className="muted merge-mats">
                  素材 {s.materials.length}個（{s.materials.map((m) => `${m.rarity !== s.target.rarity ? `${m.rarity} ` : ''}${m.effect ? '✦' : ''}${m.name}${m.plus ? `+${m.plus}` : ''}`).join('・')}）
                </span>
              </span>
              <span className="merge-to">
                +{s.from} → <b>+{s.to}</b>
              </span>
            </li>
          ))}
        </ul>
        <div className="sheet-actions">
          <button className="pill-btn primary grow" disabled={busy} onClick={onMerge} data-testid="merge-run">
            {used}個を素材にして合成する
          </button>
          <button className="pill-btn ghost" disabled={busy} onClick={onClose}>
            やめる
          </button>
        </div>
      </motion.div>
    </>
  )
}

interface SheetProps {
  item: Item
  equipped: boolean
  current: Item | null
  busy: boolean
  onClose: () => void
  onEquip: (on: boolean) => void
  onSell: () => void
  /** お気に入りを付ける / 外す */
  onFavorite: (on: boolean) => void
  /** 強化の素材に使える装備 (同じ部位で、同じレア度か 1 つ下のレア度の +10。装備していないもの) */
  materials: Item[]
  /** 持っているゴールド (ゴールドで強化できるか) */
  gold: number
  onEnhance: (by: 'item' | 'gold', material?: string) => void
  /** ✦ 特殊効果の付け直し */
  onReroll: () => void
  /** 打ち直し (今のステージの強さに上げ直す) */
  stage: number
  onReforge: () => void
  /** 今の職業 (得意武器の表示) */
  job?: Pick<JobDef, 'name' | 'weapons'>
}

const STAT_NAME = { atk: '攻撃', hp: '体力', crit: '会心', heal: '回復' } as const

/** アイテムの詳細と 装備 / 外す / 売る */
export function ItemSheet({ item, equipped, current, busy, onClose, onEquip, onSell, onFavorite, materials, gold, onEnhance, onReroll, stage, onReforge, job }: SheetProps) {
  const reforged = reforgeStats(item, stage)
  const gains = (['atk', 'hp', 'crit', 'heal'] as const).filter((k) => reforged[k] > item[k])
  const reforgeCost = REFORGE_GOLD[item.rarity]
  const series = setOf(item.name)
  const rerollCost = REROLL_GOLD[item.rarity]
  const maxed = (item.plus ?? 0) >= PLUS_MAX
  const lower = lowerRarity(item.rarity)
  const higher = higherRarity(item.rarity)
  const need = `同じ部位の${item.rarity}${lower ? `か、${lower}の+${PLUS_MAX}` : ''}`
  const cost = enhanceGold(item.rarity, item.plus ?? 0)
  const diff = (k: 'atk' | 'hp' | 'crit' | 'heal') => item[k] - (current && current.id !== item.id ? current[k] : 0)
  return (
    <>
      <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div
        className="sheet glass item-sheet"
        data-testid="item-sheet"
        initial={{ y: '105%' }}
        animate={{ y: 0 }}
        exit={{ y: '105%' }}
        transition={{ type: 'spring', stiffness: 420, damping: 40 }}
      >
        <div className="grab-zone">
          <div className="grabber" />
        </div>
        <div className={`is-head r-${item.rarity}`}>
          <span className="is-icon">
            <GearIcon slot={item.slot} rarity={item.rarity} name={item.name} size={40} />
          </span>
          <div className="is-title">
            <div className="is-name">
              <span className="item-rarity inline">{item.rarity}</span> {item.name}
              {item.plus ? <b className="item-plus">+{item.plus}</b> : null}
            </div>
            <div className="muted">{slotLabel(item)}</div>
            {job && item.slot === 'weapon' && (
              <div className={`is-fav ${isFavWeapon(job, item) ? 'on' : ''}`} data-testid="item-fav">
                {isFavWeapon(job, item)
                  ? `◎ ${job.name}の得意武器（攻撃+${Math.round(FAV_WEAPON_ATK * 100)}%）`
                  : `${job.name}の得意武器は ${weaponsText(job.weapons) || 'なし'}`}
              </div>
            )}
          </div>
          <button
            className={`fav-toggle ${item.favorite ? 'on' : ''}`}
            disabled={busy}
            onClick={() => onFavorite(!item.favorite)}
            aria-pressed={!!item.favorite}
            title={item.favorite ? 'お気に入りを外す' : 'お気に入りにする (合成の素材にしない・売れない)'}
            data-testid="favorite-toggle"
          >
            <span>{item.favorite ? '♥' : '♡'}</span>
            <small>お気に入り</small>
          </button>
        </div>
        {item.favorite && <div className="is-favnote">♥ お気に入りは合成の素材にならず、売れません</div>}
        <ul className="is-stats">
          {(['atk', 'hp', 'crit', 'heal'] as const)
            .filter((k) => item[k] || (current && current[k]))
            .map((k) => {
              const d = diff(k)
              return (
                <li key={k}>
                  <span>{STAT_NAME[k]}</span>
                  <b>+{item[k]}</b>
                  {!equipped && current && d !== 0 && <em className={d > 0 ? 'up' : 'down'}>{d > 0 ? `▲${d}` : `▼${-d}`}</em>}
                </li>
              )
            })}
        </ul>
        {item.effect && (
          <div className="is-fx-row">
            <p className="is-fx">✦ {effectLabel(item.effect, item.rarity)}</p>
            <button className="pill-btn ghost small" disabled={busy || gold < rerollCost} onClick={onReroll} data-testid="reroll" title="今と違う効果にランダムで付け直します">
              🔄 💰{rerollCost}で付け直す
            </button>
          </div>
        )}
        {gains.length > 0 && (
          <div className="is-fx-row reforge-row" data-testid="reforge-row">
            <p className="is-fx">
              🔨 打ち直すと今のステージの強さに（{gains.map((k) => `${STAT_NAME[k]} ${item[k]}→${reforged[k]}`).join('・')}）
            </p>
            <button className="pill-btn ghost small" disabled={busy || gold < reforgeCost} onClick={onReforge} data-testid="reforge" title="レア度・強化段階・✦効果はそのままで、元の強さだけ上げ直します">
              🔨 💰{reforgeCost}で打ち直す
            </button>
          </div>
        )}
        {series && (
          <p className="is-set" data-testid="item-set">
            🧩 {series.name}（{SET_NEED}部位そろえると {setEffectLabel(series)}）
          </p>
        )}
        <div className="enhance-head">
          <b>⚒️ 強化</b>
          <span className="muted">
            {maxed
              ? higher
                ? `+${PLUS_MAX}が最大です。同じ部位の${higher}を強化する素材に使えます`
                : `+${PLUS_MAX}が最大です`
              : materials.length
                ? `素材にする装備を選んでください（${need}）。1段階ごとに全ステータス+3%。同じレア度の素材は強化段階を引き継ぎます`
                : `${need}の装備がもう1つあると強化できます`}
          </span>
        </div>
        {!maxed && materials.length > 0 && (
          <ul className="mat-list" data-testid="enhance-materials">
            {materials.map((m) => (
              <li key={m.id}>
                <button className={`mat r-${m.rarity}`} disabled={busy} onClick={() => onEnhance('item', m.id)} data-testid="enhance-material">
                  <GearIcon slot={m.slot} rarity={m.rarity} name={m.name} size={22} />
                  <span className="mat-name">
                    <span className="item-rarity inline">{m.rarity}</span> {m.name}
                    {m.plus ? <b className="item-plus">+{m.plus}</b> : null}
                  </span>
                  <span className="mat-to">
                    → <b>+{enhanceTo(item, m)}</b>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!maxed && (
          <div className="enhance-row">
            <button className="pill-btn ghost small" disabled={busy || gold < cost} onClick={() => onEnhance('gold')} data-testid="enhance-gold">
              💰{cost}で強化
            </button>
            <span className="muted">装備を使わずにゴールドで +{(item.plus ?? 0) + 1}（持っている 💰{gold}）</span>
          </div>
        )}
        <div className="sheet-actions">
          <button className="pill-btn primary grow" disabled={busy} onClick={() => onEquip(!equipped)} data-testid="equip-toggle">
            {equipped ? '外す' : `${slotLabel(item)}に装備`}
          </button>
          <button className="pill-btn ghost" disabled={busy || equipped || !!item.favorite} onClick={onSell} data-testid="sell">
            売る 💰{RARITY_SELL[item.rarity]}
          </button>
        </div>
      </motion.div>
    </>
  )
}
