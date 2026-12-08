/**
 * 時の迷宮 (ローグライクのミニゲーム)。冒険の「バトル」タブの入口パネルと、迷宮の中の画面。
 * 流れ: 扉が開いて敵が現れる → ターン制バトル → 強化カードを 1 枚選ぶ → 次の階 … 5 階ごとのボスを倒すと時の宝箱。力尽きるまで登る
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, m as motion } from 'motion/react'
import type { PlayerState } from '../../shared/game'
import { BOON_MAP, BOON_RARITY_LABEL, LAB_BOSS_EVERY, LAB_TASK_CAP, LAB_TASK_HP, isBossFloor, type LabInfo, type LabRunView } from '../../shared/labyrinth'
import type { TbState, TurnAction } from '../../shared/turn'
import { api, HttpError } from '../api'
import { ItemCard } from './Loot'
import { HpBar } from './BattleScene'
import { Confetti, TurnBattleView } from './TurnBattle'
import '../labyrinth.css'

type Me = { name: string; picture?: string; skin?: string | null }
const errText = (e: unknown, fallback = '通信できませんでした。もう一度お試しください') => (e instanceof HttpError && e.reason ? e.reason : fallback)
const pct = (v: number) => `${Math.round(v * 100)}%`

/** 冒険の「バトル」タブに出す入口 */
export function LabyrinthPanel({ me, onPlayer, toast }: { me: Me; onPlayer: (p: PlayerState) => void; toast: (t: string) => void }) {
  const [info, setInfo] = useState<LabInfo | null>(null)
  const [open, setOpen] = useState<LabRunView | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => api.labyrinth().then(setInfo, () => {})
  useEffect(() => {
    load()
  }, [])
  if (!info) return null
  const run = info.run
  const start = async () => {
    setBusy(true)
    try {
      setOpen((await api.labStart()).run)
    } catch (e) {
      toast(errText(e))
      load()
    } finally {
      setBusy(false)
    }
  }
  const next = Math.min(LAB_TASK_CAP, info.tasksToday + 1)
  return (
    <section className="panel glass lab-panel" data-testid="labyrinth">
      <div className="lab-panel-bg" aria-hidden="true" />
      <div className="panel-head">
        <h2>⏳ 時の迷宮</h2>
        <span className="muted">毎日1回・どこまで登れるか</span>
      </div>
      <p className="lab-lead">勝つたびに強化カードを1枚。{LAB_BOSS_EVERY}階ごとのボスを倒すと、迷宮でしか出ない「時の装備」が手に入ります。上の階ほど敵は強くなります。</p>
      <div className="lab-best" data-testid="lab-best">
        🏆 自己ベスト <b>{info.best ? `${info.best}階` : 'まだなし'}</b>
      </div>
      <div className="lab-tasks" data-testid="lab-tasks">
        <span>
          今日の完了 <b>{info.tasksToday}件</b> → 体力 <b>+{pct(info.hpBonus)}</b>
        </span>
        <div className="lab-tasks-bar">
          <span style={{ transform: `scaleX(${Math.min(1, info.tasksToday / LAB_TASK_CAP)})` }} />
        </div>
        {!run && info.tasksToday < LAB_TASK_CAP && <small className="muted">あと1件で +{pct(next * LAB_TASK_HP)}（入った時点の件数で決まります）</small>}
      </div>
      {!run ? (
        <button className="pill-btn primary lab-go" disabled={busy} onClick={start} data-testid="lab-start">
          ⚔️ 迷宮に入る
        </button>
      ) : run.status === 'cleared' ? (
        <div className="lab-done win" data-testid="lab-cleared">
          ✨ 今日は3階まで踏破しました。また明日
        </div>
      ) : run.status === 'lost' ? (
        <div className="lab-done" data-testid="lab-lost">
          ⌛ 今日は{run.floor - 1}階まで突破（{run.floor}階で力尽きた）。また明日
        </div>
      ) : (
        <button className="pill-btn primary lab-go" onClick={() => setOpen(run)} data-testid="lab-resume">
          ▶ 続きから（{run.floor}階）
        </button>
      )}
      {info.today.length > 0 && (
        <ul className="lab-today" aria-label="今日の挑戦">
          {info.today.map((o) => (
            <li key={o.id} className={o.status === 'cleared' ? 'win' : o.status === 'lost' ? 'lose' : ''}>
              {o.me ? 'あなた' : o.name}：{o.status === 'cleared' ? '3階を踏破' : o.status === 'lost' ? `${o.floor - 1}階まで` : `${o.floor}階を探索中`}
            </li>
          ))}
        </ul>
      )}
      {info.ranking.length > 0 && (
        <div className="lab-ranking" data-testid="lab-ranking">
          <div className="muted">みんなの最高記録</div>
          <ol>
            {info.ranking.slice(0, 6).map((r, i) => (
              <li key={r.id} className={r.me ? 'me' : ''}>
                <span className="lab-rank">{['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`}</span>
                <span className="lab-rank-name">{r.me ? 'あなた' : r.name}</span>
                <b>{r.best}階</b>
              </li>
            ))}
          </ol>
        </div>
      )}
      {/* パネルの外 (body) に出す。パネルのすりガラスの中だと、画面いっぱいに広がれないため */}
      {createPortal(
        <AnimatePresence>
          {open && (
            <LabyrinthModal
            run={open}
            me={me}
            onPlayer={onPlayer}
            toast={toast}
              onClose={() => {
                setOpen(null)
                load()
              }}
            />
          )}
        </AnimatePresence>,
        document.body,
      )}
    </section>
  )
}

type Phase = 'intro' | 'battle' | 'choose' | 'chest' | 'end'
const phaseOf = (r: LabRunView): Phase =>
  r.status === 'battle' ? (r.battle && r.battle.turns.length > 0 ? 'battle' : 'intro') : r.status === 'choose' ? 'choose' : r.status === 'chest' ? 'chest' : 'end'

/** 迷宮の中 */
function LabyrinthModal({ run: first, me, onClose, onPlayer, toast }: { run: LabRunView; me: Me; onClose: () => void; onPlayer: (p: PlayerState) => void; toast: (t: string) => void }) {
  const [run, setRun] = useState(first)
  const [phase, setPhase] = useState<Phase>(phaseOf(first))
  // バトルの画面は、勝ち負けが決まったあとも最後の演出が終わるまで同じ状態を見せる
  const [battle, setBattle] = useState<TbState | null>(first.battle)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const runRef = useRef(run)
  runRef.current = run

  const onAct = async (a: TurnAction) => {
    try {
      const r = await api.labAct(a)
      setRun(r.run)
      if (r.run.battle) setBattle(r.run.battle)
      if (r.player) onPlayer(r.player)
      return true
    } catch (e) {
      toast(errText(e))
      return false
    }
  }
  // 最後のターンの演出が終わったら、少し余韻をおいて次の場面へ
  const onFinished = () => {
    setTimeout(() => setPhase(phaseOf(runRef.current)), 1300)
  }
  const pick = async (choice: string) => {
    if (busy) return
    setBusy(true)
    setPicked(choice)
    try {
      const r = await api.labPick(choice)
      if (r.player) onPlayer(r.player)
      // 選んだカードが光る演出を見せてから次へ
      setTimeout(
        () => {
          setRun(r.run)
          setBattle(r.run.battle)
          setPicked(null)
          setPhase(phaseOf(r.run))
          setBusy(false)
        },
        choice.length > 1 ? 700 : 900,
      )
    } catch (e) {
      toast(errText(e))
      setPicked(null)
      setBusy(false)
    }
  }
  const boss = isBossFloor(run.floor)
  const title = `${run.floor}階${boss ? ' BOSS' : ''} ${run.enemy.name}`

  return (
    <>
      <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div
        className="battle big glass lab-modal"
        role="dialog"
        aria-label="時の迷宮"
        data-testid="lab-modal"
        initial={{ opacity: 0, y: 30, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20 }}
        transition={{ duration: 0.2 }}
      >
        {phase === 'battle' && battle ? (
          <TurnBattleView
            key={`b${run.floor}`}
            state={battle}
            title={title}
            theme="time"
            me={me}
            onAct={onAct}
            onFinished={onFinished}
            later={onClose}
            result={
              <motion.div className="lab-after" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
                {battle.win ? <b className="win">勝利！ 次へ進みます…</b> : <b className="lose">力尽きた…</b>}
              </motion.div>
            }
          />
        ) : (
          <>
            <LabHeader run={run} />
            <AnimatePresence mode="wait">
              {phase === 'intro' && <Gate key={`g${run.floor}`} run={run} onEnter={() => setPhase('battle')} onLater={onClose} />}
              {phase === 'choose' && <Choose key={`c${run.floor}`} run={run} picked={picked} onPick={pick} />}
              {phase === 'chest' && <Chest key="chest" run={run} picked={picked} onPick={pick} />}
              {phase === 'end' && <End key="end" run={run} onClose={onClose} />}
            </AnimatePresence>
          </>
        )}
      </motion.div>
    </>
  )
}

/** 上の帯: 今の階・次のボスまで・自己ベスト・取った強化カード・手に入れた💰 */
function LabHeader({ run }: { run: LabRunView }) {
  const toBoss = LAB_BOSS_EVERY - ((run.floor - 1) % LAB_BOSS_EVERY) - 1
  // 次のボスまでの階 (5 つの点)
  const inBlock = (run.floor - 1) % LAB_BOSS_EVERY
  return (
    <div className="lab-head">
      <div className="lab-floor-now" data-testid="lab-floor">
        <span className="lab-floor-num">{run.floor}</span>
        <span className="lab-floor-unit">階</span>
        {run.best > 0 && <span className={`lab-floor-best ${run.floor - 1 >= run.best ? 'new' : ''}`}>自己ベスト {Math.max(run.best, run.floor - 1)}階</span>}
      </div>
      <div className="lab-path" aria-label={toBoss ? `ボスまであと${toBoss}階` : 'ボスの階'}>
        {Array.from({ length: LAB_BOSS_EVERY }, (_, i) => {
          const f = run.floor - inBlock + i
          const state = i < inBlock ? 'done' : i === inBlock ? 'here' : ''
          return (
            <span key={f} className={`lab-node ${state} ${isBossFloor(f) ? 'boss' : ''}`}>
              {isBossFloor(f) ? '👑' : f}
            </span>
          )
        })}
      </div>
      <div className="lab-boons" data-testid="lab-boons">
        {run.boons.length ? (
          run.boons.map((id, i) => (
            <span key={i} className={`lab-boon r-${BOON_MAP[id]?.rarity}`} title={`${BOON_MAP[id]?.name}: ${BOON_MAP[id]?.desc}`}>
              {BOON_MAP[id]?.icon}
            </span>
          ))
        ) : (
          <span className="muted">強化カードはまだありません</span>
        )}
        <span className="lab-gold">💰{run.gold}</span>
      </div>
    </div>
  )
}

/** 階の入口: 扉が開いて敵が現れる */
function Gate({ run, onEnter, onLater }: { run: LabRunView; onEnter: () => void; onLater: () => void }) {
  const boss = isBossFloor(run.floor)
  return (
    <motion.div className="lab-gate-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.97 }} data-testid="lab-gate">
      <div className={`lab-gate ${boss ? 'boss' : ''}`}>
        <div className="lab-gate-light" aria-hidden="true" />
        <div className="lab-foe">
          <span className="lab-foe-icon">{run.enemy.icon}</span>
        </div>
        <div className="lab-door l" aria-hidden="true" />
        <div className="lab-door r" aria-hidden="true" />
        <div className="lab-floor-tag">{boss ? `${run.floor}階 BOSS` : `${run.floor}階`}</div>
      </div>
      <div className="lab-foe-name">{run.enemy.name}</div>
      <div className="lab-foe-trait">{run.trait}</div>
      <div className="lab-foe-stats muted">
        体力 {run.enemy.hp} ・ 攻撃 {run.enemy.atk}
      </div>
      <HpBar label="自分" value={run.hp} max={run.maxHp} kind="me" />
      <div className="lab-carry muted">
        🧪 回復薬 ×{run.potions}
        {run.floor === 1 && run.tasks > 0 ? ` ・ 今日のタスク${run.tasks}件で体力アップ中` : ''}
        {run.floor > 1 ? ' ・ 体力は前の階から持ち越し' : ''}
      </div>
      <button className="pill-btn primary lab-go" onClick={onEnter} data-testid="lab-enter">
        ⚔️ 挑む
      </button>
      <button className="skip" onClick={onLater}>
        あとで続ける
      </button>
    </motion.div>
  )
}

/** 強化カードを 3 枚から 1 枚 */
function Choose({ run, picked, onPick }: { run: LabRunView; picked: string | null; onPick: (id: string) => void }) {
  return (
    <motion.div className="lab-choose" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} data-testid="lab-choose">
      <div className="lab-title">🎴 強化カードを1枚えらぼう</div>
      <HpBar label="自分" value={run.hp} max={run.maxHp} kind="me" />
      <div className="lab-cards">
        {run.offers.map((id, i) => {
          const b = BOON_MAP[id]
          return (
            <motion.button
              key={id}
              className={`lab-card r-${b.rarity} ${picked === id ? 'picked' : picked ? 'faded' : ''}`}
              initial={{ rotateY: 90, opacity: 0, y: 20 }}
              animate={{ rotateY: 0, opacity: 1, y: 0 }}
              transition={{ delay: 0.15 + i * 0.14, type: 'spring', stiffness: 220, damping: 18 }}
              disabled={!!picked}
              onClick={() => onPick(id)}
              data-testid="lab-card"
            >
              <span className="lab-card-rarity">{BOON_RARITY_LABEL[b.rarity]}</span>
              <span className="lab-card-icon">{b.icon}</span>
              <b className="lab-card-name">{b.name}</b>
              <span className="lab-card-desc">{b.desc}</span>
              {b.stack && <small className="lab-card-stack">重ねがけOK</small>}
            </motion.button>
          )
        })}
      </div>
    </motion.div>
  )
}

/** 踏破の宝箱: 時の装備を 3 つから 1 つ */
function Chest({ run, picked, onPick }: { run: LabRunView; picked: string | null; onPick: (c: string) => void }) {
  return (
    <motion.div className="lab-chest" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} data-testid="lab-chest">
      <Confetti />
      <div className="lab-title">🏆 {run.floor}階のボスを撃破！ 時の宝箱から1つえらぼう</div>
      <div className="lab-chests">
        {run.chest.map((it, i) => (
          <motion.div
            key={i}
            className={`lab-box ${picked === String(i) ? 'picked' : picked ? 'faded' : ''}`}
            initial={{ scale: 0.6, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            transition={{ delay: 0.2 + i * 0.18, type: 'spring', stiffness: 260, damping: 16 }}
          >
            <span className="lab-box-lid" aria-hidden="true">
              🎁
            </span>
            <div className="lab-box-item">
              <ItemCard item={{ ...it, id: `chest${i}` }} />
            </div>
            <button className="pill-btn small primary" disabled={!!picked} onClick={() => onPick(String(i))} data-testid="lab-take">
              これにする
            </button>
          </motion.div>
        ))}
      </div>
      <button className="skip" disabled={!!picked} onClick={() => onPick('gold')} data-testid="lab-take-gold">
        持ち物がいっぱいなら💰で受け取る（えらぶと{run.floor + 1}階へ）
      </button>
    </motion.div>
  )
}

/** 結果 (力尽きたとき) */
function End({ run, onClose }: { run: LabRunView; onClose: () => void }) {
  const reached = run.status === 'cleared' ? 3 : run.floor - 1
  const record = reached > 0 && reached >= run.best
  const items = run.reward?.items ?? (run.reward?.item ? [run.reward.item] : [])
  return (
    <motion.div className="lab-end" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} data-testid="lab-end">
      {record && <Confetti />}
      <div className={`lab-end-title ${record ? 'win' : 'lose'}`}>
        {record ? '🏆' : '⌛'} <span className="grad">{reached}階まで突破{record ? '！ 自己ベスト' : ''}</span>
      </div>
      {!record && <p className="result-sub">自己ベストは {run.best}階</p>}
      <div className="result-rewards">
        <span>💰 +{run.gold + (run.reward?.gold ?? 0)}</span>
        {items.map((it) => (
          <div key={it.id} className="result-item">
            <ItemCard item={it} />
          </div>
        ))}
      </div>
      {run.boons.length > 0 && (
        <div className="lab-end-boons">
          {run.boons.map((id, i) => (
            <span key={i} className={`lab-boon r-${BOON_MAP[id]?.rarity}`}>
              {BOON_MAP[id]?.icon} {BOON_MAP[id]?.name}
            </span>
          ))}
        </div>
      )}
      <p className="result-sub">💡 タスクを完了してから入ると、始めの体力が増えます（1件ごとに+{pct(LAB_TASK_HP)}）。キャラを育てるほど上の階まで行けます</p>
      <button className="pill-btn primary" onClick={onClose} data-testid="lab-close">
        閉じる
      </button>
    </motion.div>
  )
}
