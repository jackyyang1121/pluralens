import { expect, test, type Page } from '@playwright/test'

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
async function send(page: Page, text: string, ask = false) {
  await page.getByLabel('內文').fill(text)
  await click(page, '預覽')
  await expect(page.locator('.preview')).toContainText(text)
  await click(page, ask ? '匿名提問' : '匿名寄出')
  await expect(page.locator('.compose')).toHaveCount(0)
}

test('three devices exchange letters, with public read-only access for a third reader', async ({
  browser,
  baseURL,
}) => {
  const [a, b, c] = await Promise.all(
    [390, 1200, 360].map((width) =>
      browser.newPage({
        viewport: { width, height: 850 },
        locale: 'zh-TW',
        baseURL,
      }),
    ),
  )
  const errors: string[] = []
  for (const p of [a, b, c]) {
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url() + ':' + r.status())
    })
  }
  const title = '當你離開家鄉，最想念什麼？'
  const answer = '我最想念車站那家早餐店的叔叔，和他每次都會多放一片的番茄。'
  const note = '你最近回去過嗎？'
  try {
    await b.goto('/')
    await click(b, '偏好與隱私')
    await click(b, '生活')
    await b.locator('input[type=checkbox]').nth(1).check()
    await click(b, '儲存設定')
    await expect(b.locator('dialog')).toHaveCount(0)
    await a.goto('/ask')
    await a.getByLabel('你的問題').fill(title)
    await a.reload()
    await expect(a.getByLabel('你的問題')).toHaveValue(title)
    await send(a, '上個月搬到一座新的城市，連倒垃圾的聲音都很想念。', true)
    await expect(a.locator('h1')).toHaveText(title)
    await click(a, '分享')
    const url = await a.getByLabel('分享連結').inputValue()
    await click(a, '關閉')
    expect(url).toContain('?via=share')
    await c.goto(url)
    await expect(c.locator('h1')).toHaveText(title)
    await click(c, '收藏')
    await expect(c.locator('.save')).toHaveAttribute('aria-pressed', 'true')
    await b.getByRole('link', { name: '收件匣' }).click()
    await b.locator('.notice').filter({ hasText: title }).getByRole('button').first().click()
    await click(b, '愛心 0')
    await expect(b.locator('.heart')).toContainText('1')
    await click(b, '寫回信')
    await b.getByLabel('匿名署名').fill('同鄉')
    await send(b, answer)
    await expect(b.locator('.replyPaper')).toContainText(answer)
    await a.getByRole('link', { name: '收件匣' }).click()
    await a.locator('.notice').filter({ hasText: '收到一封回信' }).click()
    await expect(a.locator('.replyPaper')).toContainText(answer)
    await click(a, '謝謝這封信')
    await click(a, '看見沒想過的觀點')
    await expect(a.locator('.replyPaper')).toContainText('已感謝')
    await click(a, '追問這個人')
    await send(a, note)
    await expect(a.locator('.note')).toContainText(note)
    await b.getByRole('link', { name: '收件匣' }).click()
    await b.locator('.notice').filter({ hasText: '對話有新回覆' }).click()
    await click(b, '回覆追問')
    await send(b, '剛好上週回去，他還記得。')
    await click(a, '分享後續')
    await send(a, '我買了下個月回家的車票。')
    await c.getByRole('link', { name: '收件匣' }).click()
    await c.locator('.notice').filter({ hasText: '分享了後續' }).click()
    await expect(c.locator('.book .note')).toHaveCount(2)
    await expect(c.locator('.book .continue')).toHaveCount(0)
    await expect(c.locator('.question .note')).toContainText('車票')
    await c.getByRole('link', { name: '世界' }).click()
    await click(c, '等待回信')
    await expect(c.locator('.card').first()).toBeVisible()
    await expect(c.locator('.grid')).not.toContainText(title)
    await click(c, '搜尋')
    await c.locator('input[type=search]').fill('最想念')
    await c.locator('dialog .primary').click()
    await expect(c.locator('.grid')).toContainText(title)
    await click(c, '我的收藏')
    await expect(c.locator('.grid')).toContainText(title)
    expect(errors).toEqual([])
  } finally {
    for (const p of [a, b, c]) {
      await p
        .evaluate(async () => {
          const token = localStorage.getItem('pluralens:v1:identity')
          if (token)
            await fetch('/api/me', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } })
        })
        .catch(() => {})
      await p.close()
    }
  }
})

test('production shell is installable, opens offline and does not cache the inbox', async ({
  page,
  context,
  baseURL,
}) => {
  test.skip(!baseURL?.endsWith(':18177'))
  await page.goto('/ask')
  await page.getByLabel('你的問題').fill('離線時還能寫信嗎？')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  const manifest = await page.evaluate(async () => await (await fetch('/manifest.webmanifest')).json())
  expect(manifest.icons).toHaveLength(2)
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByLabel('你的問題')).toHaveValue('離線時還能寫信嗎？')
  await expect(page.locator('.offline')).toBeVisible()
  const cached = await page.evaluate(async () =>
    Promise.all(
      (await caches.keys()).map(async (key) => (await (await caches.open(key)).keys()).map((r) => r.url)),
    ),
  )
  expect(cached.flat().some((url) => url.includes('/api/'))).toBeFalsy()
  await context.setOffline(false)
  await expect(page.locator('.offline')).toHaveCount(0)
  await expect(page.getByLabel('你的問題')).toHaveValue('離線時還能寫信嗎？')
  await page.evaluate(async () => {
    const token = localStorage.getItem('pluralens:v1:identity')
    if (token) await fetch('/api/me', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } })
  })
})
