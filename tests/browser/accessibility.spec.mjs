import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const axe = require.resolve('axe-core/axe.min.js');

async function scan(page) {
  await expect(page.getByText('Loading records…', { exact: true })).toHaveCount(0);
  const failures = await page.evaluate(async () => {
    const result = await window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return result.violations.flatMap(rule => rule.nodes.map(node => ({
      rule: rule.id, target: node.target, message: node.failureSummary,
    })));
  });
  expect(failures).toEqual([]);
}

for (const width of [390, 1440]) {
  test('WCAG checks for charts, dialogs, grids and dated records at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: width === 390 ? 'dark' : 'light' });
    await page.addInitScript({ path: axe });
    await page.goto('http://127.0.0.1:48140/pages/logs');
    await expect(page.locator('.month-grid')).toBeVisible();
    await scan(page);
    await page.goto('http://127.0.0.1:48140/pages/finance');
    await expect(page.locator('.scatter-point').first()).toBeVisible();
    await scan(page);
    await page.keyboard.press('Control+/');
    await expect(page.getByRole('dialog', { name: 'Commands' })).toBeVisible();
    await scan(page);
    await page.keyboard.press('Escape');
    await page.goto('http://127.0.0.1:48139/pages/weight');
    await expect(page.getByRole('table', { name: 'Measurement history' })).toBeVisible();
    const column = page.locator('.column-handle').first();
    if (await column.isVisible()) {
      const box = await column.boundingBox();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
    }
    await scan(page);
  });
}

for (const [platform, shortcut] of [['Linux x86_64', 'Ctrl /'], ['MacIntel', '⌘ /']]) {
  test('Commands includes the visible shortcut and stays named when collapsed on ' + platform, async ({ page }) => {
    await page.addInitScript(value => Object.defineProperty(navigator, 'platform', { value }), platform);
    await page.addInitScript({ path: axe });
    await page.goto('http://127.0.0.1:48140/pages/logs');
    await expect(page.locator('.month-grid')).toBeVisible();
    const trigger = page.locator('.command-open');
    await expect(trigger).toHaveAccessibleName('Commands ' + shortcut);
    await scan(page);
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(trigger).toHaveAccessibleName('Commands');
    await trigger.click();
    await expect(page.getByRole('dialog', { name: 'Commands' })).toBeVisible();
  });
}
