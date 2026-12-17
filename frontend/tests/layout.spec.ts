import { expect, test } from '@playwright/test'

test('responsive world, translated deep link, and composer', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.locator('.hero')).toBeVisible({ timeout: 20000 })
  for (const [width, height] of [
    [1440, 960],
    [1280, 850],
    [768, 1024],
    [390, 844],
    [320, 755],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: '../.local/world-' + width + '.png', animations: 'disabled' })
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const heart = page.locator('.hero .heart')
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  await page.locator('.hero h1 a').click()
  await expect(page.locator('.question')).toBeVisible()
  await page.screenshot({ path: '../.local/story.png', fullPage: true, animations: 'disabled' })
  await page.locator('.question .translate').click()
  await expect(page.locator('.question h1')).toHaveAttribute('lang', 'ja')
  await page.getByRole('button', { name: '下一封回信' }).click()
  await expect(page.locator('.pageBtns')).toContainText('2 /')
  await page.getByRole('link', { name: '提問' }).click()
  await page.screenshot({ path: '../.local/ask.png', fullPage: true })
  expect(errors).toEqual([])
})

test('language, optional matching preferences and bookmarks persist', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.locator('.card .save').first().click()
  await expect(page.locator('.card .save').first()).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.avatar').click()
  await page.locator('.settings select').first().selectOption('en')
  await page.locator('.settings input').first().check()
  await page.locator('.settings .primary').click()
  await expect(page.locator('.hero h1')).toContainText('If I stop asking')
  await expect(page.getByRole('link', { name: 'Ask', exact: true })).toBeVisible()
  await page.screenshot({ path: '../.local/en.png' })
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375)
  await page.reload()
  await page.getByRole('button', { name: 'Saved', exact: true }).click()
  await expect(page.locator('.grid .card')).toHaveCount(1)
  await page.locator('.avatar').click()
  await expect(page.locator('.settings input').first()).toBeChecked()
  await page.locator('.settings select').first().selectOption('ja')
  await page.locator('.settings .primary').click()
  await page.locator('.brand').first().click()
  await expect(page.locator('.hero h1')).toContainText('私から')
  await page.screenshot({ path: '../.local/ja.png' })
})

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    const token = localStorage.getItem('pluralens:v1:identity')
    if (token) await fetch('/api/me', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } })
  })
})
