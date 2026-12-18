import { test, expect } from '@playwright/test'

test('chart, settlement, demo order and portfolio', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.location().url + ' ' + msg.text())
  })
  await page.goto('/')
  await expect(page.getByTitle('Демосчёт')).toHaveText('1 ETH', { timeout: 30000 })
  await page.screenshot({ path: '.tmp/desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '.tmp/mobile.png', fullPage: true })
  await expect.poll(() => page.evaluate(() => document.body.scrollWidth)).toBe(390)
  await page.getByRole('link', { name: 'Открыть рынки' }).click()
  await expect(page).toHaveURL(/markets$/, { timeout: 30000 })
  await expect(page.locator('.instrument')).toHaveCount(3)
  await page.setViewportSize({ width: 768, height: 940 })
  await expect
    .poll(() => page.locator('.overview').evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBe(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByLabel('Рынок для распределения').selectOption('BTCUSDT')
  await expect(page.locator('.sentiment .poolFoot')).toContainText('ETH')
  await expect(page.locator('.sentiment .sides b').last()).toContainText('%')
  await page.locator('.instrument').nth(1).click()
  await expect(page).toHaveURL(/trade\/BTCUSDT/, { timeout: 30000 })
  await page.getByTitle('Свечи').click()
  await page.getByText('1 мин', { exact: true }).click()
  await expect.poll(() => page.locator('.plot rect').count()).toBeGreaterThan(5)
  await page.locator('.tradeHistory').first().click()
  await expect(page.locator('.calculation')).toContainText('Комиссия', { timeout: 15000 })
  await page.getByLabel('Воспроизвести').click()
  await page.getByLabel('Пауза').click()
  await page.getByTitle('В начало').click()
  await expect(page.getByLabel('Момент раунда')).toHaveValue('0')
  await page.getByLabel('Момент раунда').press('ArrowRight')
  await expect(page.getByLabel('Момент раунда')).toHaveValue('1')
  await page.getByText('В терминал').click()
  if ((await page.locator('.count').textContent())?.startsWith('00:0')) {
    await expect(page.locator('.count')).toHaveText(/00:5|01:00/, { timeout: 12000 })
  }
  await page.getByLabel('Сумма прогноза').fill('0,0001')
  await expect(page.locator('form .primary')).toBeDisabled()
  await page.getByRole('button', { name: '0.1', exact: true }).click()
  await page.locator('.choices .DOWN').click()
  await page.getByText('Прогноз на падение').click()
  await expect(page.getByText('Прогноз принят')).toBeVisible()
  await page.reload()
  await expect(page.getByTitle('Демосчёт')).toHaveText('0.9 ETH')
  await page.locator('nav').getByText('Портфель').click()
  await expect(page.locator('.personal')).toContainText('BTC')
  await expect(page.locator('.personal')).toContainText('Падение')
  await expect(page.locator('.inPlay')).toContainText('BTC')
  await page.locator('nav').getByText('Раунды').click()
  await page.getByRole('link', { name: 'SOL', exact: true }).click()
  await expect(page.locator('a.archiveRow').first()).toContainText('SOL')
  await page.getByRole('link', { name: 'Рост', exact: true }).click()
  await expect(page.locator('a.archiveRow').first()).toContainText('Рост')
  expect(errors).toEqual([])
})

test('landing, animation controls and language persistence', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTitle('Демосчёт')).toHaveText('1 ETH')
  await expect(page.locator('.ribbons canvas')).toHaveCount(2)
  await page.locator('.ticker button').filter({ hasText: 'SOL/USDT' }).click()
  await expect(page.locator('.flowHead a')).toHaveAttribute('href', '/trade/SOLUSDT')
  await expect(page.locator('.preview')).toHaveAttribute('href', /\/rounds\/SOLUSDT\//)
  await expect(page.locator('.sides b').first()).toContainText('%')
  await page.getByTitle('Остановить анимацию').click()
  await page.getByTitle('Запустить анимацию').click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('.freeze')).toBeHidden()
  await page.getByRole('button', { name: 'EN', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('.ticker [aria-pressed="true"]')).toContainText('SOL/USDT')
  await expect(page.locator('.sides')).toContainText('Down')
  await page.reload()
  await expect(page.getByText('Which way will it go?')).toBeVisible()
  await page.getByText('Explore markets').click()
  await expect(page.locator('.instrument')).toHaveCount(3)
  await page.locator('.instrument').first().click()
  await page.locator('#stake').fill('0.031')
  await page.getByRole('button', { name: 'RU', exact: true }).click()
  await expect(page.getByLabel('Сумма прогноза')).toHaveValue('0.031')
  await page.getByRole('button', { name: 'EN', exact: true }).click()
  await page.locator('.tradeHistory').first().click()
  await page.getByLabel('Time in round').fill('20')
  await page.getByRole('button', { name: 'RU', exact: true }).click()
  await expect(page.getByLabel('Момент раунда')).toHaveValue('20')
})

test('two participants follow the same round through claim', async ({ browser }) => {
  test.setTimeout(165000)
  const pages = await Promise.all([browser.newPage(), browser.newPage()])
  try {
    await Promise.all(
      pages.map(async (p) => {
        await p.goto('http://localhost:3000/trade/ETHUSDT')
        await expect(p.getByTitle('Демосчёт')).toHaveText('1 ETH', { timeout: 15000 })
      }),
    )
    if ((await pages[0].locator('.count').textContent())?.startsWith('00:0')) {
      await expect(pages[0].locator('.count')).toHaveText(/00:5|01:00/, { timeout: 12000 })
    }
    await Promise.all(
      pages.map(async (p, i) => {
        if (i) await p.locator('.choices .DOWN').click()
        await p.locator('form .primary').click()
        await expect(p.getByText('Прогноз принят')).toBeVisible()
        await p.locator('nav').getByText('Портфель').click()
        await expect(p.locator('.personal')).toContainText('В игре', { timeout: 70000 })
        await expect(p.locator('.personal')).toContainText(/Проигрыш|К получению/, { timeout: 75000 })
      }),
    )
    const winner = (await pages[0].locator('.claim').isVisible()) ? pages[0] : pages[1]
    const loser = pages.find((p) => p !== winner)!
    await expect(winner.locator('.roundResult')).toContainText('Прогноз верный')
    await expect(loser.locator('.roundResult')).toContainText('Прогноз не сбылся')
    await expect(winner.locator('.wallet')).toHaveText('0.95 ETH')
    await expect(loser.locator('.wallet')).toHaveText('0.95 ETH')
    await winner.locator('.claim').click()
    await expect(winner.locator('.roundResult')).toContainText('Выплата получена')
    await expect(winner.locator('.wallet')).not.toHaveText('0.95 ETH')
    await expect(winner.locator('.personal')).toContainText('Получено')
    await expect(winner.locator('.claim')).toHaveCount(0)
  } finally {
    await Promise.all(pages.map((p) => p.close()))
  }
})

test('pool distribution follows live round changes and empty pools', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  // Replay only incoming market events. Keep the real Socket.IO handshake and subscription.
  let sendPool: (id: number, up: string, down: string) => void = () => {
    throw Error('No market snapshot')
  }
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    const server = ws.connectToServer()
    let captured = false
    server.onMessage((message) => {
      if (typeof message !== 'string' || !message.startsWith('42')) {
        ws.send(message)
        return
      }
      const [event, snapshot] = JSON.parse(message.slice(2)) as [
        string,
        import('../shared/market').Snapshot,
      ]
      if (captured || event !== 'snapshot' || snapshot.symbol !== 'ETHUSDT' || !snapshot.active) return
      captured = true
      sendPool = (id, up, down) => {
        const now = Date.now()
        const active = {
          ...snapshot.active,
          id,
          up,
          down,
          start: now,
          lock: now + 60000,
          close: now + 120000,
        }
        ws.send('42' + JSON.stringify(['snapshot', { ...snapshot, now, active }]))
      }
      sendPool(100, '0', '0')
    })
  })
  await page.goto('/')
  const sides = page.locator('.sides b')
  await expect(page.locator('.flowHead')).toContainText('#100')
  await expect(sides).toHaveText(['···', '···'])
  await expect(page.locator('.freeze')).toHaveCount(0)
  sendPool(100, '1', '0')
  await expect(sides).toHaveText(['100.0%', '0.0%'])
  sendPool(100, '1', '3')
  await expect(sides).toHaveText(['25.0%', '75.0%'])
  sendPool(101, '0', '2')
  await expect(page.locator('.flowHead')).toContainText('#101')
  await expect(sides).toHaveText(['0.0%', '100.0%'])
  await expect(page.locator('.poolFoot')).toContainText('2 ETH')
  expect(errors).toEqual([])
})

test('market selection follows keyboard focus on both layouts and honors reduced motion', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.ticker button')).toHaveCount(3, { timeout: 30000 })
  await expect(page.locator('header .status')).toHaveCount(0)
  await expect(page.locator('header')).not.toContainText(/Демо|Demo/i)
  const ticker = page.locator('.ticker')
  const markerError = () =>
    ticker.evaluate((container) => {
      const button = container.querySelector('[aria-pressed=true]')!
      const actual = new DOMMatrixReadOnly(getComputedStyle(container, '::before').transform)
      const row = container.getBoundingClientRect(),
        active = button.getBoundingClientRect()
      return Math.max(
        Math.abs(active.left - row.left - actual.m41),
        Math.abs(active.top - row.top - actual.m42),
      )
    })
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    for (const pair of ['BTC', 'SOL', 'ETH']) {
      const button = ticker.getByRole('button', { name: new RegExp(pair + '/USDT') })
      await button.press('Enter')
      await expect(button).toBeFocused()
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.flowHead a')).toContainText(pair)
    }
    await expect.poll(markerError).toBeLessThan(1)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('.ticker button').last().press('Space')
  await expect(page.locator('.flowHead a')).toContainText('SOL')
  await expect.poll(markerError).toBeLessThan(1)
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0)
  await page.locator('.wallet').press('Enter')
  await expect(page.locator('.accountDialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.wallet')).toBeFocused()
})
test('chart settings persist, keyboard zoom stays bounded and can be interrupted', async ({ page }) => {
  await page.goto('/trade/BTCUSDT')
  await page.getByTitle('Свечи').click()
  await page.getByRole('button', { name: '15 мин', exact: true }).click()
  await page.getByRole('button', { name: '1 мин', exact: true }).click()
  await page.reload()
  await expect(page.getByTitle('Свечи')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.plot svg')).toHaveAttribute('aria-label', /1 мин/)
  await page.locator('.pairs a').first().click()
  await expect(page.locator('.plot svg')).toHaveAttribute('aria-label', /ETH.*1 мин/)
  await page.locator('.plot svg').press('-')
  await expect(page.locator('.plot svg')).toHaveAttribute('aria-label', /2 мин/)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('.plot svg').press('=')
  await expect(page.getByTitle('Увеличить масштаб')).toBeDisabled()
  await page.evaluate(() => localStorage.setItem('predictx.chart', '{"minutes":0,"candles":"invalid"}'))
  await page.reload()
  await expect(page.getByTitle('Линия')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.plot svg')).toHaveAttribute('aria-label', /5 мин/)
})

test('calendar uses local close dates and excludes refunds and pending positions', async ({
  browser,
}) => {
  const page = await browser.newPage({
    timezoneId: 'Europe/Minsk',
    viewport: { width: 390, height: 844 },
  })
  try {
    await page.clock.setFixedTime(new Date('2024-03-12T12:00:00Z'))
    const position = (id: number, close: string, price: number | null) => ({
      amount: '0.1',
      side: 'UP',
      claimed: false,
      round: {
        id,
        symbol: 'ETHUSDT',
        up: '1',
        down: '1',
        start: Date.parse(close) - 120000,
        lock: Date.parse(close) - 60000,
        close: Date.parse(close),
        lockPrice: 100,
        closePrice: price,
        status: price === null ? 'LOCKED' : price === 100 ? 'CANCELLED' : 'RESOLVED',
      },
    })
    const positions = [
      position(1, '2024-02-29T20:59:00Z', 101),
      position(2, '2024-02-29T21:01:00Z', 99),
      position(3, '2024-03-05T17:00:00Z', 100),
      position(4, '2024-03-11T17:00:00Z', 105),
      position(5, '2024-03-12T12:00:30Z', null),
    ]
    await page.route('**/api/v1/user/positions', (route) =>
      route.fulfill({ json: { positions, balance: '0.5' } }),
    )
    await page.goto('http://localhost:3000/portfolio')
    await expect(page.locator('.personal')).toHaveCount(5)
    await expect(page.locator('.results')).toHaveCount(0)
    await expect(page.locator('.dial strong')).toHaveText('50%')
    await expect(page.locator('.record dd')).toHaveText(['1', '1', '1', '-0.006 ETH'])
    await expect(page.locator('.days button:enabled')).toHaveCount(3)
    await page.locator('.days .loss').click()
    await expect(page.locator('.personal')).toHaveCount(1)
    await expect(page.locator('.personal')).toContainText('#2')
    await expect(page.locator('.dial strong')).toHaveText('0%')
    await page.locator('.days .flat').click()
    await expect(page.locator('.dial strong')).toHaveText('···')
    await page.getByLabel('Предыдущий месяц').click()
    await expect(page.locator('.days button')).toHaveCount(29)
    await expect(page.locator('.days .gain')).toHaveText('29')
    await expect(page.locator('.dial strong')).toHaveText('100%')
    await page.locator('button[lang=en]').click()
    await expect(page.locator('.monthPicker')).toContainText('February 2024')
    await page.getByLabel('Next month').click()
    await expect(page.getByLabel('Next month')).toBeDisabled()
    await expect(page.locator('.dial strong')).toHaveText('50%')
    await expect(page.locator('.personal')).toHaveCount(5)
    await expect(page.locator('.results')).toHaveCount(0)
  } finally {
    await page.close()
  }
})
