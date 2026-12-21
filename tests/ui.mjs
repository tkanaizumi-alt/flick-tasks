// 画面の通しテスト。ローカルの開発サーバー (npm run dev、.dev.vars に DEV_LOGIN=1) を、パソコンの Edge で実際に操作する
//   npm run test:ui            → http://localhost:5173
//   npm run test:ui -- <URL>   → 別のローカル URL
// 開発用ログインの 3 人目で操作し、作ったタスク・テンプレートは最後に消す。EDGE_PATH で Edge の場所を変えられる
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5173'
const PREFIX = 'UI-AUTO'
const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `  ${JSON.stringify(detail)?.slice(0, 200)}`}`)
}
let page = null
const step = async (name, fn) => {
  try {
    const r = await fn()
    check(name, r !== false, r)
  } catch (e) {
    check(name, false, String(e?.message ?? e).split('\n')[0])
    // SHOT=フォルダ を付けて動かすと、失敗したときの画面を保存する (原因を調べる用)
    if (process.env.SHOT) await page?.screenshot({ path: `${process.env.SHOT}/fail-${results.length}.png` }).catch(() => {})
    // 開いたままのシートを閉じて、次の確認に影響させない
    await page?.keyboard.press('Escape').catch(() => {})
    await page?.waitForTimeout(400)
  }
}

const browser = await chromium.launch({
  headless: process.env.HEADED !== '1',
  ...(process.env.EDGE_PATH ? { executablePath: process.env.EDGE_PATH } : { channel: 'msedge' }),
})

/** 1 つの画面の大きさで一通り操作する */
async function run(label, viewport) {
  console.log(`\n--- ${label} (${viewport.width}×${viewport.height}) ---`)
  const ctx = await browser.newContext({ viewport, locale: 'ja-JP', permissions: ['clipboard-read', 'clipboard-write'] })
  // 本番など開発用ログインが使えない環境では、確認用のセッションを E2E_TOKEN_A で渡す
  if (process.env.E2E_TOKEN_A) await ctx.addCookies([{ name: 'flick_sid', value: process.env.E2E_TOKEN_A, url: base }])
  page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  if (process.env.NET) page.on('response', (r) => r.url().includes(process.env.NET) && console.log('  net', r.request().method(), r.url().replace(base, ''), r.status()))
  await page.goto(process.env.E2E_TOKEN_A ? base : `${base}/auth/dev?as=3`)
  await page.waitForSelector('[data-testid="nav-me"]', { timeout: 20000 })
  // 初めての案内やお祝いが出ていたら閉じる
  const dismiss = async () => {
    // お祝いは「閉じる」で (「冒険へ」を押すと画面が変わってしまう)
    for (const id of ['whats-new-close', 'layout-guide-ok', 'levelup-close', 'xp-guide-close']) {
      const b = page.getByTestId(id)
      if (await b.isVisible().catch(() => false)) await b.click().catch(() => {})
    }
  }
  // 「新しくなったこと」は 2.5 秒後に出る
  await step('新しくなったことが一度だけ出る', async () => {
    // PC では先に「見え方の切り替え」の案内が出る (重ならないよう、それを閉じてから出る)
    for (let i = 0; i < 16 && !(await page.getByTestId('whats-new').isVisible().catch(() => false)); i++) {
      const g = page.getByTestId('layout-guide-ok')
      if (await g.isVisible().catch(() => false)) await g.click().catch(() => {})
      await page.waitForTimeout(500)
    }
    await page.getByTestId('whats-new').waitFor({ timeout: 8000 })
    await page.getByTestId('whats-new-close').click()
    await page.getByTestId('whats-new').waitFor({ state: 'detached' })
    await page.getByTestId('avatar').click()
    await page.getByTestId('menu-whatsnew').click()
    await page.getByTestId('whats-new').waitFor()
    await page.getByTestId('whats-new-close').click()
    await page.getByTestId('whats-new').waitFor({ state: 'detached' })
  })
  await page.waitForTimeout(400)
  await dismiss()
  const title = `${PREFIX} ${label} ${Date.now().toString(36)}`

  await step('タスクを追加', async () => {
    await page.fill('#memo', title)
    // 保存が終わるまで待つ (保存中のカードは開けない)
    const saved = page.waitForResponse((r) => r.url().endsWith('/api/tasks') && r.request().method() === 'POST', { timeout: 15000 })
    await page.press('#memo', 'Enter')
    await saved
    await page.getByTestId('task').filter({ hasText: title }).first().waitFor({ timeout: 10000 })
    await page.waitForTimeout(300)
  })

  await step('入力欄で期日を選び、✨ で追加するとそのまま分解案が出る', async () => {
    await dismiss()
    const t = `${PREFIX} 分解 ${Date.now().toString(36)}`
    await page.locator('#due-btn').click()
    await page.getByTestId('composer-due').waitFor()
    await page.getByTestId('composer-due-opt').nth(1).click() // 明日
    await page.fill('#memo', t)
    await page.locator('#ai-btn').click()
    await page.getByTestId('sheet').waitFor({ timeout: 15000 })
    await page.getByTestId('breakdown-draft').waitFor({ timeout: 40000 })
    const n = await page.getByTestId('draft-input').count()
    const saved = (await (await page.request.get(`${base}/api/tasks`)).json()).tasks.find((x) => x.title === t)
    const tomorrow = new Date(Date.now() + 9 * 3600e3 + 86400e3).toISOString().slice(0, 10)
    await page.keyboard.press('Escape')
    await page.getByTestId('sheet').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
    if (saved) await page.request.delete(`${base}/api/tasks/${saved.id}`)
    return n > 0 && saved?.due === tomorrow ? true : { n, due: saved?.due, tomorrow }
  })

  await step('タスクを開いて完了にする', async () => {
    await page.getByTestId('task').filter({ hasText: title }).first().click()
    await page.getByTestId('sheet').waitFor()
    // 詳細には登録日が出る (いま追加したので「今日」)
    const created = await page.getByTestId('sheet-created').innerText()
    if (!created.includes('登録 今日')) return { created }
    await page.getByTestId('sheet-status-done').click()
    await page.waitForTimeout(800)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    await dismiss()
    await page.getByTestId('sheet').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
    const r = await page.request.get(`${base}/api/tasks`)
    return (await r.json()).tasks.some((t) => t.title === title && t.status === 'done')
  })

  const openMenu = async (item) => {
    await dismiss()
    await page.getByTestId('avatar').click()
    await page.getByTestId(item).click()
  }

  await step('テンプレートを作って追加する', async () => {
    // メモ欄の横のボタンから開く
    // 完了のお祝い (実績など) が重なっていたら閉じてから押し直す (開くまで 3 回まで)
    for (let i = 0; i < 3; i++) {
      await dismiss()
      await page.click('#tpl-btn', { timeout: 5000 }).catch(() => {})
      if (await page.getByTestId('templates').waitFor({ timeout: 5000 }).then(() => true, () => false)) break
      await page.keyboard.press('Escape')
      await page.waitForTimeout(800)
    }
    await page.getByTestId('templates').waitFor()
    await page.fill('[data-testid="template-name"]', `${PREFIX} 月末`)
    await page.fill('[data-testid="template-items"]', `${PREFIX} 請求書\n${PREFIX} 経費精算`)
    await page.getByTestId('template-save').click()
    const card = page.getByTestId('template').filter({ hasText: `${PREFIX} 月末` })
    await card.waitFor()
    await card.getByTestId('template-apply').click()
    await page.getByTestId('task').filter({ hasText: `${PREFIX} 経費精算` }).first().waitFor({ timeout: 10000 })
    return (await page.getByTestId('task').filter({ hasText: `${PREFIX} 請求書` }).count()) >= 1
  })

  await step('履歴で完了タスクを探す', async () => {
    await openMenu('menu-history')
    await page.getByTestId('history').waitFor()
    await page.fill('[data-testid="history-search"]', title.split(' ').at(-1))
    await page.getByTestId('history-item').filter({ hasText: title }).waitFor({ timeout: 8000 })
    await page.keyboard.press('Escape')
    await page.getByTestId('history').waitFor({ state: 'detached' })
  })

  await step('カレンダーの URL を作って止める', async () => {
    await openMenu('menu-calendar')
    await page.getByTestId('calendar').waitFor()
    // シートが下から出てくる動きが終わってから押す (動いている途中だと隣のボタンを押してしまうことがある)
    await page.waitForTimeout(500)
    // 読み込みが終わってから (URL がまだ無ければ作る)
    await page.locator('[data-testid="calendar-make"], [data-testid="calendar-url"]').first().waitFor()
    if (await page.getByTestId('calendar-make').isVisible()) await page.getByTestId('calendar-make').click()
    const url = await page.getByTestId('calendar-url').inputValue({ timeout: 8000 })
    await page.getByTestId('calendar-stop').click()
    await page.getByTestId('calendar-make').waitFor()
    await page.keyboard.press('Escape')
    return url.includes('/cal/') && url.endsWith('.ics')
  })

  await step('カレンダー表示で期限付きのタスクを追加する', async () => {
    await dismiss()
    await page.getByTestId('nav-me').click()
    await page.getByTestId('layout-calendar').click()
    await page.getByTestId('calendar-view').waitFor()
    // 来月の 15 日を選んで、その日が期限のタスクを追加
    await page.getByTestId('cal-next').click()
    const day = await page.locator('[data-testid="cal-cell"]:not(.out)').nth(14).getAttribute('data-date')
    await page.locator(`[data-testid="cal-cell"][data-date="${day}"]`).click()
    const calTitle = `${PREFIX} カレンダー ${Date.now().toString(36)}`
    await page.fill('[data-testid="cal-add-input"]', calTitle)
    await page.getByTestId('cal-add').click()
    await page.getByTestId('cal-item').filter({ hasText: calTitle }).waitFor({ timeout: 10000 })
    await page.waitForTimeout(1500)
    const saved = (await (await page.request.get(`${base}/api/tasks`)).json()).tasks.find((t) => t.title === calTitle)
    // リスト表示に戻す
    await page.getByTestId(viewport.width >= 768 ? 'layout-pc' : 'layout-mobile').click()
    await page.getByTestId('calendar-view').waitFor({ state: 'detached' })
    return saved?.due === day ? true : { day, due: saved?.due }
  })

  await step('今日の振り返りをボタンで開いて、増えた・進んだ・終わったを切り替える', async () => {
    await dismiss()
    await page.getByTestId('nav-me').click()
    // 幅が狭いと上の列の下に出る
    await page.locator('[data-testid="review-open"]:visible, [data-testid="review-open-sm"]:visible').first().click()
    await page.getByTestId('review').waitFor()
    for (const k of ['done', 'progressed', 'added']) {
      await page.getByTestId(`review-${k}`).click()
      if ((await page.getByTestId(`review-${k}`).getAttribute('aria-selected')) !== 'true') return k
    }
    const n = await page.getByTestId('review-count-added').textContent()
    await page.keyboard.press('Escape')
    await page.getByTestId('review').waitFor({ state: 'detached' })
    return /^\d+$/.test(n ?? '') ? true : n
  })

  await step('ダークモードに切り替える', async () => {
    for (let i = 0; i < 3; i++) {
      if ((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark') break
      await dismiss()
      await page.getByTestId('avatar').click()
      await page.getByTestId('menu-theme').click()
      await page.keyboard.press('Escape')
      await page.mouse.click(5, 5)
    }
    const dark = (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark'
    // 元に戻す (自動)
    await page.evaluate(() => localStorage.setItem('flick.theme', JSON.stringify('auto')))
    return dark
  })

  await step('メンバーと腕試し', async () => {
    await dismiss()
    await page.getByTestId('nav-game').click()
    await page.getByTestId('adv-battle').click()
    await page.getByTestId('spar').waitFor()
    await page.getByTestId('spar-fight').first().click()
    await page.getByTestId('battle').waitFor()
    // 短いバトルはスキップのボタンが出る前に終わる
    await page.getByTestId('battle-skip').click({ timeout: 2000 }).catch(() => {})
    await page.getByTestId('spar-note').waitFor()
    const note = await page.getByTestId('spar-note').innerText()
    await page.getByTestId('battle-close').click()
    await page.getByTestId('battle').waitFor({ state: 'detached' })
    return note.includes('練習試合')
  })

  await step('ターン制バトル: わざを使うと演出のあとに次の行動を選べる', async () => {
    // 続きのバトルがあれば終わらせずにそのまま使う。なければステージのボスで始める (回数を 1 使う)
    await page.evaluate(() => localStorage.setItem('flick.battle.style', JSON.stringify('turn')))
    await page.reload()
    await dismiss()
    await page.getByTestId('nav-game').click()
    await page.getByTestId('adv-battle').click()
    const resume = page.getByTestId('turn-resume')
    if (await resume.count()) await resume.click()
    else await page.getByTestId('fight').click()
    await page.getByTestId('turn-battle').waitFor()
    const scene = await page.locator('.scene').count()
    const tech = page.locator('.tb-act.tech').first()
    let used = false
    if ((await tech.count()) && (await tech.isEnabled())) {
      await tech.click()
      // 演出中は押せない → 終わると押せる
      const locked = await page.getByTestId('tb-attack').isDisabled()
      await page.waitForFunction(() => !document.querySelector('[data-testid=tb-attack]')?.hasAttribute('disabled') || !!document.querySelector('[data-testid=battle-result]'), null, { timeout: 8000 })
      used = locked && (await page.getByTestId('tb-log').innerText()).includes('ターン')
    } else used = true
    await page.getByTestId('tb-later').click().catch(() => page.getByTestId('battle-close').click())
    await page.getByTestId('turn-battle').waitFor({ state: 'detached' })
    await page.evaluate(() => localStorage.setItem('flick.battle.style', JSON.stringify('auto')))
    return scene === 1 && used
  })

  await step('時の迷宮: 入って扉の先の敵と戦い、あとで続けられる', async () => {
    await dismiss()
    await page.getByTestId('nav-game').click()
    await page.getByTestId('adv-battle').click()
    await page.getByTestId('labyrinth').waitFor()
    // 今日もう終わっていれば、入口の表示だけ確かめる
    if (await page.locator('[data-testid="lab-cleared"], [data-testid="lab-lost"]').count()) return true
    if (await page.getByTestId('lab-start').count()) await page.getByTestId('lab-start').click()
    else await page.getByTestId('lab-resume').click()
    await page.getByTestId('lab-modal').waitFor()
    // 扉の場面なら挑む
    if (await page.getByTestId('lab-enter').isVisible().catch(() => false)) await page.getByTestId('lab-enter').click()
    const attack = page.getByTestId('tb-attack')
    if (await attack.isVisible().catch(() => false)) {
      await attack.click()
      await page.getByTestId('tb-log').filter({ hasText: 'ターン' }).waitFor({ timeout: 8000 })
    }
    // 閉じても続きから (バトル中・カードを選ぶ画面・宝箱のどこからでも)
    await page.waitForTimeout(2500)
    const later = page.locator('[data-testid="tb-later"], [data-testid="lab-later"]').first()
    if (await later.isVisible().catch(() => false)) await later.click()
    else await page.keyboard.press('Escape')
    await page.getByTestId('lab-modal').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
    return (await page.locator('[data-testid="lab-resume"], [data-testid="lab-cleared"], [data-testid="lab-lost"]').count()) > 0
  })

  await step('地図から過去のボスを選んで再戦', async () => {
    const st = await (await page.request.get(`${base}/api/rematch`)).json()
    const picks = page.getByTestId('rematch-pick')
    if (!(await picks.count())) return true // まだ倒したボスがいない
    await picks.first().click()
    await page.getByTestId('rematch').waitFor()
    if (!st.left) return (await page.getByTestId('rematch-fight').isDisabled())
    await page.getByTestId('rematch-fight').click()
    await page.getByTestId('battle').waitFor()
    await page.getByTestId('battle-skip').click({ timeout: 2000 }).catch(() => {})
    await page.getByTestId('battle-close').click()
    await page.getByTestId('battle').waitFor({ state: 'detached' })
    return (await page.getByTestId('rematch-fight').innerText()).includes(String(st.left - 1)) || st.left - 1 === 0
  })

  await step('季節イベントの限定ボス (開催中だけ)', async () => {
    const ev = await (await page.request.get(`${base}/api/event/boss`)).json()
    const shown = await page.getByTestId('event-boss').isVisible().catch(() => false)
    return ev.event ? shown && (await page.getByTestId('event-gear').innerText()).includes(ev.gear[0].name) : !shown
  })

  await step('おまかせ装備', async () => {
    await dismiss()
    await page.getByTestId('nav-game').click()
    await page.getByTestId('adv-loot').click()
    const btn = page.getByTestId('auto-equip')
    if (!(await btn.count())) return true // 装備をまだ持っていない
    await btn.click()
    const t = page.getByTestId('toast').filter({ hasText: /おまかせで装備しました|今の装備が一番です/ })
    await t.first().waitFor({ timeout: 15000 })
    return true
  })

  await step('冒険のショップ', async () => {
    await dismiss()
    await page.getByTestId('nav-game').click()
    await page.getByTestId('adv-loot').click()
    await page.getByTestId('buy-bag').waitFor()
    return (await page.getByTestId('shop').innerText()).includes('みんなに差し入れ')
  })

  await step('冒険職: 新しい職業・強さの☆・得意武器・マスター報酬が見えて、槍兵に変えられる', async () => {
    await dismiss()
    await page.getByTestId('nav-game').click()
    await page.getByTestId('adv-train').click()
    await page.getByTestId('job-lancer').waitFor()
    const weapons = await page.getByTestId('job-weapons').count()
    const masters = await page.getByTestId('job-master').count()
    const stars = await page.getByTestId('job-stars').count()
    const jobs = await page.locator('[data-testid^="job-"].job').count()
    const before = await page.locator('.job.on').getAttribute('data-testid')
    if (before !== 'job-lancer') {
      await page.getByTestId('job-lancer').click()
      await page.locator('[data-testid="job-lancer"].on').waitFor({ timeout: 10000 })
      if (before) {
        await page.getByTestId(before).click()
        await page.locator(`[data-testid="${before}"].on`).waitFor({ timeout: 10000 })
      }
    }
    return jobs >= 8 && weapons === jobs && masters === jobs && stars === jobs
  })

  await step('装備をお気に入りにすると ♥ が付き、売れなくなる', async () => {
    await dismiss()
    await page.getByTestId('nav-game').click()
    await page.getByTestId('adv-loot').click()
    const item = page.locator('[data-testid="item"]:not(.eq)').first()
    if (!(await item.count())) return true // 装備を持っていない
    await item.click()
    await page.getByTestId('item-sheet').waitFor()
    const toggle = page.getByTestId('favorite-toggle')
    const was = (await toggle.getAttribute('aria-pressed')) === 'true'
    if (!was) {
      await toggle.click()
      await page.locator('[data-testid="favorite-toggle"][aria-pressed="true"]').waitFor({ timeout: 10000 })
    }
    const sellOff = await page.getByTestId('sell').isDisabled()
    const hearts = await page.getByTestId('item-heart').count()
    if (!was) {
      await toggle.click()
      await page.locator('[data-testid="favorite-toggle"][aria-pressed="false"]').waitFor({ timeout: 10000 })
    }
    // シートの外 (上の端) を押して閉じる
    await page.locator('.scrim:visible').last().click({ position: { x: 8, y: 8 } })
    await page.getByTestId('item-sheet').waitFor({ state: 'detached', timeout: 10000 })
    return sellOff && hearts >= 1
  })

  await step('文字の大きさを変える', async () => {
    const before = await page.locator('#memo').boundingBox()
    await page.getByTestId('avatar').click()
    await page.getByTestId('menu-font').click() // 標準 → 大
    await page.keyboard.press('Escape')
    await page.mouse.click(5, 5)
    const zoom = await page.evaluate(() => getComputedStyle(document.documentElement).zoom)
    const after = await page.locator('#memo').boundingBox()
    // 横にはみ出さない
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    await page.evaluate(() => localStorage.setItem('flick.font', JSON.stringify('m')))
    return zoom === '1.12' && after.height > before.height && fits ? true : { zoom, before, after, fits }
  })

  await step('シンプル表示で冒険・XP を隠す', async () => {
    await dismiss()
    await page.getByTestId('nav-me').click()
    await page.getByTestId('avatar').click()
    await page.getByTestId('menu-simple').click()
    await page.mouse.click(5, 5)
    await page.waitForTimeout(400)
    const hidden = (await page.getByTestId('nav-game').count()) === 0 && (await page.locator('.xp-chip:visible').count()) === 0
    await page.getByTestId('avatar').click()
    await page.getByTestId('menu-simple').click() // 戻す
    await page.mouse.click(5, 5)
    await page.getByTestId('nav-game').waitFor()
    return hidden
  })

  // 本物のメンバーに通知が届かないよう、リアクションはローカルだけで試す
  if (!process.env.E2E_TOKEN_A) {
    await step('他の人のタスクにリアクション (付けて取り消す)', async () => {
      await dismiss()
      await page.getByTestId('nav-people').click()
      const rows = page.locator('[data-testid="person"]:not(:has(.me-tag))')
      await rows.first().waitFor({ timeout: 10000 })
      // 自分以外で、タスクのある人
      const n = await rows.count()
      for (let i = 0; i < n; i++) {
        await rows.nth(i).click()
        await page.getByTestId('person-sheet').waitFor()
        await page.waitForTimeout(800)
        if (await page.getByTestId('person-task').count()) break
        await page.keyboard.press('Escape')
        await page.waitForTimeout(400)
      }
      await page.getByTestId('person-task').first().click()
      const btn = page.getByTestId('react-like').first()
      await btn.waitFor()
      const before = await btn.getAttribute('aria-pressed')
      await btn.click()
      await page.waitForTimeout(1200)
      const after = await btn.getAttribute('aria-pressed')
      await btn.click() // 元に戻す
      await page.waitForTimeout(1200)
      const back = await btn.getAttribute('aria-pressed')
      await page.keyboard.press('Escape')
      return before !== after && back === before ? true : { before, after, back }
    })
  }

  await step('最近の動きの文字を押すと、そのタスクだけ (期限・コメント) が開く', async () => {
    await dismiss()
    await page.getByTestId('nav-people').click()
    await page.getByTestId('feed-tab-all').click()
    await page.getByTestId('feed-open').first().waitFor({ timeout: 10000 })
    const me = (await (await page.request.get(`${base}/api/me`)).json()).user?.id
    const feed = (await (await page.request.get(`${base}/api/activity?kind=all`)).json()).activity
    const i = feed.findIndex((a) => a.taskId && a.taskOwner && a.taskOwner !== me)
    if (i < 0) return true // 他の人の動きがまだない
    await page.getByTestId('feed-open').nth(i).click()
    await page.getByTestId('ps-focus').waitFor({ timeout: 8000 })
    await page.waitForTimeout(600)
    const n = await page.getByTestId('person-task').count()
    const gone = await page.getByTestId('ps-focus-gone').count()
    const comments = await page.locator('.ps-comments').count()
    await page.getByTestId('ps-show-all').click()
    await page.getByTestId('ps-focus').waitFor({ state: 'detached' })
    await page.keyboard.press('Escape')
    await page.getByTestId('person-sheet').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
    return (n === 1 && comments === 1) || gone === 1 ? true : { n, gone, comments }
  })

  await step('みんなの画面', async () => {
    await page.getByTestId('nav-people').click()
    await page.waitForTimeout(1200)
    return (await page.locator('main').innerText()).length > 0
  })

  if (viewport.width >= 1000) {
    await step('PC では PC 用の見え方', async () => (await page.evaluate(() => document.body.dataset.layout)) === 'pc')
  } else {
    await step('スマホではスマホ用の見え方', async () => (await page.evaluate(() => document.body.dataset.layout)) === 'mobile')
  }

  check('画面のエラーなし', errors.length === 0, errors)

  // 後片付け
  const { tasks } = await (await page.request.get(`${base}/api/tasks`)).json()
  for (const t of tasks.filter((t) => t.title.startsWith(PREFIX))) await page.request.delete(`${base}/api/tasks/${t.id}`, { headers: { origin: base } })
  const { templates } = await (await page.request.get(`${base}/api/templates`)).json()
  for (const t of templates.filter((t) => t.name.startsWith(PREFIX))) await page.request.delete(`${base}/api/templates/${t.id}`, { headers: { origin: base } })
  await ctx.close()
}

try {
  await run('スマホ', { width: 390, height: 844 })
  await run('PC', { width: 1280, height: 860 })
} finally {
  await browser.close()
}
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 件 合格`)
process.exit(failed.length ? 1 : 0)
