import { test, expect } from '@playwright/test';

// Compare two stable states in the same browser. This keeps OS font rasterization
// and native field rendering out of cross-platform snapshot comparisons.
for (const width of [390, 820, 1440]) {
  test('finance cards return to the original layout and pixels at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 940 });
    await page.emulateMedia({ colorScheme: width === 820 ? 'dark' : 'light', reducedMotion: 'reduce' });
    await page.goto('http://127.0.0.1:48140/pages/finance');
    await expect(page.locator('.metric-value')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    const bounds = await page.locator('.metric-panel').evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
    }));
    expect(bounds.every(b => b.left >= 0 && b.right <= width)).toBe(true);
    for (const [i, card] of bounds.entries()) {
      if (i === 0) continue;
      if (width === 390) expect(card.top).toBeGreaterThan(bounds[i - 1].bottom);
      else {
        expect(card.left).toBeGreaterThan(bounds[i - 1].right);
        expect(card.top).toBe(bounds[0].top);
        expect(card.bottom).toBe(bounds[0].bottom);
      }
    }
    const card = page.getByRole('region', { name: 'Net activity' });
    async function snapshot() {
      // Restore the same viewport origin and keep hover away from the sparkline.
      await page.mouse.move(1, 1);
      await page.evaluate(() => window.scrollTo(0, 0));
      return card.screenshot({ animations: 'disabled', caret: 'hide' });
    }
    const before = await snapshot();
    await page.getByRole('button', { name: 'Filter dashboard by Production' }).click();
    await expect(card.locator('strong')).toHaveText('-87');
    expect((await snapshot()).equals(before)).toBe(false);
    await page.getByRole('button', { name: 'Clear dashboard filters' }).click();
    await expect(card.locator('strong')).toHaveText('235.15');
    expect((await snapshot()).equals(before)).toBe(true);
  });
}

test('forced colors and reduced motion preserve values and keyboard focus', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:48140/pages/finance');
  const category = page.getByRole('button', { name: 'Production', exact: true });
  await expect(page.getByRole('region', { name: 'Net by category' })).toContainText('-87 USD');
  await category.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCSS('animation-name', 'none');
  await page.keyboard.press('Escape');
  await expect(category).toBeFocused();
});
