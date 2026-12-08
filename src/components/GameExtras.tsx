import { useEffect, useState } from 'react'
import { mondayOf, EVENT_BOSS_TRIES, BAG_MAX_BUYS, BAG_STEP, BOOST_COUNT, EVENT_GOAL, EVENT_XP, PETS, PET_EVOLVE_GOLD, PET_MAX_LEVEL, PET_MAP, PET_NAME_MAX, SHOP, petEffect, petName, petProgress, petStars, petUnlocked, shopPrice, type ShopId } from '../../shared/extras'
import { ACHIEVEMENT_MAP, type AchievementStats } from '../../shared/achievements'
import { jstToday, winRate, type Item, type PlayerState } from '../../shared/game'
import { api, HttpError, type EventBossState, type EventState, type Mvp, type RaidState, type SparPerson } from '../api'
import { Avatar } from './Dock'

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`

/** 今週のレイドボス: 全員の今週の XP がダメージになる */
export function RaidPanel({ onReward, toast, refresh }: { onReward: (r: { gold: number; item: Item | null; seed?: boolean; player: PlayerState }) => void; toast: (t: string) => void; refresh: number }) {
  const [s, setS] = useState<RaidState | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api.raid().then(setS, () => {})
  }, [refresh])
  if (!s) return null
  const left = Math.max(0, s.boss.hp - s.damage)
  const claim = async () => {
    setBusy(true)
    try {
      const r = await api.claimRaid()
      onReward(r)
      setS({ ...s, claimed: true })
    } catch (e) {
      toast(e instanceof HttpError && e.reason ? e.reason : '受け取れませんでした')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel glass raid" data-testid="raid">
      <div className="panel-head">
        <h2>週のレイドボス</h2>
        <span className="muted">〜{md(s.until)}・みんなのXPがダメージに</span>
      </div>
      <div className="raid-body">
        <div className={`raid-icon ${s.defeated ? 'down' : ''}`}>{s.boss.icon}</div>
        <div className="raid-main">
          <div className="raid-name">{s.boss.name}</div>
          <div className="raid-bar">
            <span style={{ transform: `scaleX(${left / s.boss.hp})` }} />
          </div>
          <div className="muted">
            {s.defeated ? '撃破！' : `HP ${left} / ${s.boss.hp}`} ・ あなた {s.mine} ダメージ
          </div>
        </div>
      </div>
      <ul className="raid-rank">
        {s.ranking
          .filter((p) => p.damage > 0)
          .slice(0, 6)
          .map((p, i) => (
            <li key={p.id}>
              <span className="raid-no">{i + 1}</span>
              <Avatar name={p.name} picture={p.picture} skin={p.skin} size={22} />
              <span className="raid-who">{p.name}</span>
              <b>{p.damage}</b>
            </li>
          ))}
      </ul>
      {s.defeated && (
        <button className="pill-btn primary raid-claim" disabled={busy || s.claimed || s.mine <= 0} onClick={claim} data-testid="raid-claim">
          {s.claimed ? '受け取り済み' : s.mine <= 0 ? '今週ダメージを与えた人だけ受け取れます' : '🎁 報酬を受け取る'}
        </button>
      )}
    </section>
  )
}

/** 開催中の季節イベント */
export function EventBanner({ refresh }: { refresh: number }) {
  const [ev, setEv] = useState<EventState | null>(null)
  useEffect(() => {
    api.event().then((r) => setEv(r.event), () => {})
  }, [refresh])
  if (!ev) return null
  return (
    <section className="panel glass event-banner" data-testid="event">
      <div className="event-icon">{ev.icon}</div>
      <div className="event-body">
        <div className="event-name">
          {ev.name}開催中 <span className="muted">〜{md(ev.end)}</span>
        </div>
        <div className="muted">
          タスクのXP+{Math.round(EVENT_XP * 100)}% ・ {EVENT_GOAL}件完了で限定スキン「{ev.skin.emoji} {ev.skin.name}」
        </div>
        <div className="mission-bar">
          <span style={{ transform: `scaleX(${Math.min(1, ev.done / EVENT_GOAL)})` }} />
        </div>
        <div className="muted">{ev.got ? '限定スキンを手に入れました（育成 → スキン）' : `${Math.min(ev.done, EVENT_GOAL)} / ${EVENT_GOAL}`}</div>
      </div>
    </section>
  )
}

/** ショップ */
export function ShopPanel({ player, busy, onBuy }: { player: PlayerState; busy: boolean; onBuy: (id: ShopId) => void }) {
  return (
    <section className="panel glass" data-testid="shop">
      <div className="panel-head">
        <h2>ショップ</h2>
        {(player.boostLeft ?? 0) > 0 && <span className="muted">🎫 XP2倍 残り{player.boostLeft}回</span>}
      </div>
      <ul className="shop-list">
        {SHOP.map((s) => {
          const price = shopPrice(s.id, player.invExtra)
          const bagFull = s.id === 'bag' && (player.invExtra ?? 0) >= BAG_STEP * BAG_MAX_BUYS
          const treated = s.id === 'treat' && player.treated
          const seeded = s.id === 'seed' && player.seedWeek === mondayOf(jstToday())
          const desc =
            s.id === 'boost' ? `次の${BOOST_COUNT}回の完了でXPが2倍` : s.id === 'bag' ? `持てる装備が${BAG_STEP}個増える（今 +${player.invExtra ?? 0} / 最大 +${BAG_STEP * BAG_MAX_BUYS}）` : s.desc
          return (
            <li key={s.id} className="shop-item">
              <span className="shop-icon">{s.icon}</span>
              <span className="shop-body">
                <b>{s.name}</b>
                <span className="muted">{desc}</span>
              </span>
              <button className="pill-btn primary small" disabled={busy || bagFull || treated || seeded || player.gold < price} onClick={() => onBuy(s.id)} data-testid={`buy-${s.id}`}>
                {bagFull ? '最大' : treated ? '今日は済み' : seeded ? '今週は済み' : `💰${price}`}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** ペット (実績の数や働き方で仲間になる) */
export function PetPanel({ player, busy, onPet, onEvolve, onRename }: { player: PlayerState; busy: boolean; onPet: (id: string | null) => void; onEvolve: (id: string) => void; onRename: (id: string, name: string) => Promise<boolean> }) {
  const count = (player.achievements ?? []).filter((a) => ACHIEVEMENT_MAP[a.id]).length
  // 働き方で仲間になるペットの条件 (大以上の完了数など) は集計から
  const [stats, setStats] = useState<AchievementStats | null>(null)
  useEffect(() => {
    api.player().then((r) => setStats(r.stats ?? null), () => {})
  }, [player.xp])
  return (
    <section className="panel glass" data-testid="pets">
      <div className="panel-head">
        <h2>ペット</h2>
        <span className="muted">実績の数や働き方で仲間になります（実績 {count}個）</span>
      </div>
      <div className="pet-grid">
        {PETS.map((p) => {
          const open = petUnlocked(p, count, stats)
          const on = player.pet === p.id
          const lv = player.petLevels?.[p.id] ?? 1
          return (
            <button key={p.id} className={`pet ${on ? 'on' : ''} ${open ? '' : 'locked'}`} disabled={busy || !open} onClick={() => onPet(on ? null : p.id)} data-testid={`pet-${p.id}`}>
              <span className="pet-emoji">{open ? p.emoji : '🔒'}</span>
              <span className="pet-name">
                {open || on ? petName(player, p) : p.name}
                {open && <span className={`pet-stars s${lv}`}>{petStars(lv)}</span>}
              </span>
              <span className="pet-need">{open ? '' : `${p.need.label}（${petProgress(p, count, stats)}/${p.need.goal}）`}</span>
              <span className="pet-fx">{petEffect(p, lv)}</span>
              {on && <span className="pet-on">連れている</span>}
            </button>
          )
        })}
      </div>
      <PetEvolve player={player} busy={busy} onEvolve={onEvolve} onRename={onRename} />
    </section>
  )
}

/** 連れているペットの進化 (★+1。★が上がるほど効果が大きくなる) */
function PetEvolve({ player, busy, onEvolve, onRename }: { player: PlayerState; busy: boolean; onEvolve: (id: string) => void; onRename: (id: string, name: string) => Promise<boolean> }) {
  const pet = player.pet ? PET_MAP[player.pet] : null
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  if (!pet) return <p className="muted pet-evo-note">連れているペットは💰で進化できます（★3まで。★2で効果1.5倍、★3で2倍）</p>
  const lv = player.petLevels?.[pet.id] ?? 1
  const max = lv >= PET_MAX_LEVEL
  const price = PET_EVOLVE_GOLD[lv]
  return (
    <div className="pet-evo" data-testid="pet-evolve">
      <span className="pet-evo-emoji">{pet.emoji}</span>
      <span className="pet-evo-body">
        {editing ? (
          <form
            className="pet-rename"
            onSubmit={async (e) => {
              e.preventDefault()
              if (await onRename(pet.id, draft)) setEditing(false)
            }}
          >
            <input
              value={draft}
              maxLength={PET_NAME_MAX}
              autoFocus
              placeholder={pet.name}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="ペットの名前"
              data-testid="pet-name-input"
            />
            <button className="pill-btn primary small" disabled={busy} data-testid="pet-name-save">
              決定
            </button>
            <button type="button" className="pill-btn ghost small" onClick={() => setEditing(false)}>
              やめる
            </button>
          </form>
        ) : (
          <b>
            {petName(player, pet)} {petStars(lv)}
            <button
              className="pet-rename-btn"
              onClick={() => {
                setDraft(petName(player, pet))
                setEditing(true)
              }}
              aria-label="名前を変える"
              title={`名前を変える（${PET_NAME_MAX}文字まで。空にするともとの名前「${pet.name}」）`}
              data-testid="pet-rename"
            >
              ✏️
            </button>
          </b>
        )}
        <span className="muted">{max ? `最大まで進化しました（${petEffect(pet, lv)}）` : `進化すると ${petEffect(pet, lv)} → ${petEffect(pet, lv + 1)}`}</span>
      </span>
      {!max && (
        <button className="pill-btn primary small" disabled={busy || player.gold < price} onClick={() => onEvolve(pet.id)} data-testid="pet-evolve-btn">
          💰{price}で進化
        </button>
      )}
    </div>
  )
}

/** 先週の MVP */
export function MvpPanel() {
  const [m, setM] = useState<Mvp | null>(null)
  useEffect(() => {
    api.mvp().then(setM, () => {})
  }, [])
  if (!m || (!m.done && !m.xp && !m.helps)) return null
  const rows: { label: string; icon: string; unit: string; v: Mvp['done'] }[] = [
    { label: 'いちばん完了', icon: '🏆', unit: '件', v: m.done },
    { label: 'いちばん成長', icon: '⭐', unit: 'XP', v: m.xp },
    { label: 'いちばん手伝った', icon: '🤝', unit: '回', v: m.helps },
  ]
  return (
    <section className="panel glass mvp" data-testid="mvp">
      <div className="panel-head">
        <h2>先週のMVP</h2>
        <span className="muted">
          {md(m.week)}〜{md(m.until)}
        </span>
      </div>
      <ul>
        {rows
          .filter((r) => r.v)
          .map((r) => (
            <li key={r.label}>
              <span className="mvp-icon">{r.icon}</span>
              <span className="mvp-label">{r.label}</span>
              <span className="mvp-who">
                {r.v!.winners.map((w) => (
                  <span key={w.id} className="mvp-person">
                    <Avatar name={w.name} picture={w.picture} skin={w.skin} size={22} />
                    {w.name}
                  </span>
                ))}
              </span>
              <b>
                {r.v!.value}
                {r.unit}
              </b>
            </li>
          ))}
      </ul>
    </section>
  )
}

/** 季節イベントの限定ボス (開催中だけ。1 日 3 回まで、勝つと限定装備) */
export function EventBossPanel({ player, busy, refresh, onFight }: { player: PlayerState; busy: boolean; refresh: number; onFight: () => Promise<void> }) {
  const [s, setS] = useState<EventBossState | null>(null)
  useEffect(() => {
    api.eventBoss().then(setS, () => {})
  }, [refresh])
  if (!s?.event || !s.boss) return null
  const rate = winRate(player, s.boss)
  return (
    <section className="panel glass event-boss" data-testid="event-boss">
      <div className="panel-head">
        <h2>
          {s.event.icon} {s.event.name}の限定ボス
        </h2>
        <span className="muted">〜{md(s.event.end)}・1日{EVENT_BOSS_TRIES}回まで</span>
      </div>
      <div className="eb-body">
        <div className={`boss-icon ${s.won ? 'down' : ''}`}>{s.boss.icon}</div>
        <div className="boss-body">
          <div className="boss-name">{s.boss.name}</div>
          <div className="boss-stats">
            HP {s.boss.hp} ・ 攻撃 {s.boss.atk}
          </div>
          <div className="rate">
            <div className="rate-bar">
              <span style={{ width: `${Math.round(rate * 100)}%` }} className={rate >= 0.6 ? 'good' : rate >= 0.3 ? 'mid' : 'bad'} />
            </div>
            <span className="rate-text">勝率 {Math.round(rate * 100)}%</span>
          </div>
        </div>
        <button className="pill-btn primary" disabled={busy || !s.left} onClick={onFight} data-testid="event-boss-fight">
          {s.won ? '今日は撃破済み' : s.left ? `挑戦（あと${s.left}回）` : 'また明日'}
        </button>
      </div>
      <div className="eb-gear" data-testid="event-gear">
        <span className="muted">倒すと限定装備（SR以上）：</span>
        {s.gear?.map((g) => (
          <span key={g.slot} className={`eb-chip ${g.owned ? 'owned' : ''}`}>
            {g.owned ? '✓ ' : ''}
            {g.name}
          </span>
        ))}
      </div>
    </section>
  )
}

/** メンバーと腕試し (練習試合。勝っても負けても何も増減しない) */
export function SparPanel({ busy, refresh, onSpar }: { busy: boolean; refresh: number; onSpar: (p: SparPerson) => Promise<void> }) {
  const [s, setS] = useState<{ left: number; people: SparPerson[] } | null>(null)
  useEffect(() => {
    api.sparList().then(setS, () => {})
  }, [refresh])
  if (!s || !s.people.length) return null
  return (
    <section className="panel glass spar" data-testid="spar">
      <div className="panel-head">
        <h2>メンバーと腕試し</h2>
        <span className="muted">練習試合・今日あと{s.left}回</span>
      </div>
      <p className="muted spar-note">相手のキャラ（装備・職業・ステータス・スキル）と1対1で戦います。レベルではなく、振ったステータスと装備で強さが決まります。勝っても負けてもXP・ゴールドは変わりません。</p>
      <ul className="spar-list">
        {s.people.map((p) => (
          <li key={p.id}>
            <Avatar name={p.name} picture={p.picture} skin={p.skin} size={32} />
            <span className="spar-who">
              <b>{p.name}</b>
              <span className="muted">
                {p.jobIcon}
                {p.job} Lv{p.level} ・ 攻撃{p.power.atk} 体力{p.power.hp}
                {p.wins + p.losses > 0 ? ` ・ ${p.wins}勝${p.losses}敗` : ''}
              </span>
            </span>
            <span className={`spar-rate ${p.rate >= 0.6 ? 'good' : p.rate >= 0.3 ? 'mid' : 'bad'}`} title="勝率の目安">
              勝率{Math.round(p.rate * 100)}%
            </span>
            <button className="pill-btn ghost small" disabled={busy || !s.left} onClick={() => onSpar(p)} data-testid="spar-fight">
              挑む
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
