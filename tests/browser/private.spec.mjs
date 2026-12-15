import { blockTarget } from '../helpers/block-target.mjs';
import { test as base, expect } from '@playwright/test';
import { packWorkspace, withWorkspace } from '../../scripts/ci/pages/workspace.mjs';
import { layoutOf } from '../../src/server/navigation.mjs';
import { privateWorkspace } from '../helpers/private-workspace.mjs';

const test = base.extend({
  directory: [undefined, { option: true }],
  weightLog: [false, { option: true }],
  workspace: async ({ page, baseURL, directory, weightLog }, use) => {
    const workspace = weightLog
      ? await withWorkspace(await packWorkspace('tests/fixtures/read-only'),
          root => privateWorkspace(baseURL, root), { weightLog })
      : await privateWorkspace(baseURL, directory);
    // Route every request, including navigation and the built assets, to a
    // fresh Node instance. No external account or saved browser state is used.
    await page.route('**/*', async route => {
      const req = route.request();
      const response = await workspace.request(req.url(), {
        method: req.method(), headers: req.headers(), body: req.postData(),
      });
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: response.body ? Buffer.from(await response.arrayBuffer()) : undefined,
      });
    });
    await use(workspace);
  },
});

test.use({ baseURL: 'https://atlas.test', locale: 'en-US' });

async function signIn(page, email = 'owner@example.invalid', password = 'fixture-only') {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('sign-in and the workspace show the same Atlas mark as the favicon', async ({ page, workspace }) => {
  await page.goto('/');
  const favicon = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(favicon).toMatch(/^\/assets\/atlas-[\w-]+\.svg$/);
  const response = await workspace.request(favicon);
  expect(response.headers.get('content-type')).toContain('image/svg+xml');

  const loginMark = page.locator('.login-panel .brand img');
  await expect(loginMark).toHaveAttribute('src', favicon);
  await expect(loginMark).toHaveJSProperty('naturalWidth', 40);
  await signIn(page);
  const homeMark = page.getByRole('link', { name: 'Atlas home' }).locator('img');
  await expect(homeMark).toHaveAttribute('src', favicon);
  await expect(homeMark).toHaveAttribute('alt', '');
  await expect(homeMark).toHaveJSProperty('naturalWidth', 40);
});

test('protected views reject invalid sessions and the login form rejects a non-owner', async ({ page, workspace }) => {
  for (const path of ['/api/manifest', '/api/views/weights/rows', '/api/modules/database-map']) {
    for (const [token, status] of [['', 401], ['expired', 401], ['guest', 403]]) {
      const headers = token ? { Authorization: 'Bearer ' + token } : {};
      expect((await workspace.request(path, { headers })).status).toBe(status);
    }
  }
  await page.goto('/pages/weight');
  await signIn(page, 'owner@example.invalid', 'incorrect');
  await expect(page.getByRole('alert')).toContainText('Sign-in failed');
  await signIn(page, 'guest@example.invalid');
  await expect(page.getByRole('alert')).toContainText('does not own');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in to Atlas' })).toBeVisible();
  expect(workspace.state.reads).toHaveLength(0);
});

test('read-only Weight charts the full history, switches ranges and pages through records', async ({ page, workspace }) => {
  await page.goto('/pages/weight');
  await signIn(page);
  const chart = page.getByRole('img', { name: /^Weight over time/ });
  const history = page.getByRole('table', { name: 'Weight' });
  await expect(chart).toHaveAccessibleName('Weight over time from Aug 1, 2025 to Dec 11, 2026');
  await expect(page.locator('.chart-summary strong')).toHaveText('162.25');
  expect(workspace.state.reads).toContainEqual({ offset: 100, limit: 100 });
  for (const [range, start] of [['30D', 'Nov 12, 2026'], ['90D', 'Sep 13, 2026'], ['All', 'Aug 1, 2025']]) {
    await page.getByRole('button', { name: range, exact: true }).click();
    await expect(chart).toHaveAccessibleName('Weight over time from ' + start + ' to Dec 11, 2026');
  }
  await expect(history.locator('tbody tr')).toHaveCount(25);
  await page.getByRole('button', { name: 'Next page of Weight' }).click();
  await expect(page.getByText('Rows 26–50', { exact: true })).toBeVisible();
  await expect(history.getByRole('cell', { name: '2026-11-17', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Previous page of Weight' }).click();
  await expect(history.getByRole('cell', { name: 'December 11, 2026', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Save|Edit|Delete) record$/ })).toHaveCount(0);
  const write = await workspace.request('/api/sources/weights/rows', {
    method: 'POST', headers: { Authorization: 'Bearer ' + workspace.verified, 'Content-Type': 'application/json' },
    body: JSON.stringify({ record: { Date: '2026-12-12', Weight: 150 } }),
  });
  expect(write.status).toBe(403);
});

test('owner survives reload, sees the schema snapshot and signs out', async ({ page, workspace }) => {
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('table', { name: 'Weight' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('img', { name: /^Weight over time/ })).toBeVisible();
  await page.getByRole('link', { name: 'Database Map' }).click();
  await expect(page.getByText(/Schema snapshot/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'public.Weight' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(workspace.state.logouts).toBe(1);
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('parallel chart and table reads share a token refresh, then clear expired access', async ({ page, workspace }) => {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await page.goto('/pages/weight');
  await signIn(page);
  const history = page.getByRole('table', { name: 'Weight' });
  const chart = page.getByRole('img', { name: /^Weight over time/ });
  await expect(history).toBeVisible();
  await expect(chart).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-12T12:11:00Z'));
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
  await refresh.click();
  await expect.poll(() => workspace.state.refreshes).toBe(1);
  await expect(history).toBeVisible();
  await expect(chart).toBeVisible();
  expect(workspace.state.refreshes).toBe(1);
  workspace.state.expired = true;
  await refresh.click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(history).toHaveCount(0);
  await expect(chart).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

const operatorProfiles = process.env.ATLAS_TEST_CONFIG_DIR
  ? [process.env.ATLAS_TEST_CONFIG_DIR]
  : [undefined, ...['studio', 'finance', 'fitness', 'projects', 'crm', 'media', 'habits', 'operations', 'knowledge']
      .map(name => 'examples/' + name)];

for (const directory of operatorProfiles) test.describe('configured workspace · ' +
    (process.env.ATLAS_TEST_CONFIG_DIR ? 'operator' : directory || 'read only'), () => {
  test.use({ directory });

  test('all configured pages and sections render with synthetic data', async ({ page, workspace }) => {
    await page.goto('/');
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    for (const screen of workspace.config.pages) {
      await test.step(screen.id, async () => {
        await page.goto('/pages/' + screen.id);
        await expect(page.getByRole('heading', { level: 1, name: screen.title, exact: true })).toBeVisible();
        for (const block of screen.blocks) {
          if (layoutOf(screen) === 'capture') {
            await page.getByRole('button', { name: block.title, exact: true }).click();
          } else if (layoutOf(screen) !== 'dashboard') {
            await page.getByRole('combobox', { name: /section/i }).selectOption(block.id);
          }
          const panel = page.locator('section').filter({
            has: page.getByRole('heading', { level: 2, name: block.title, exact: true }),
          });
          const target = blockTarget(block);
          await expect(panel.locator(target).first()).toBeVisible();
        }
        await expect(page.getByRole('alert')).toHaveCount(0);
      });
    }
  });
});

for (const enroll of [true, false]) {
  test(enroll ? 'first owner pairs an authenticator' : 'returning owner completes MFA', async ({page, workspace}) => {
    workspace.state.mfa = true;
    workspace.state.enroll = enroll;
    const manifests = [];
    page.on('response', response => {
      if (new URL(response.url()).pathname === '/api/manifest') manifests.push(response.status());
    });
    await page.goto('/');
    await signIn(page);
    const input = page.getByLabel('Authenticator code');
    await expect(input).toBeVisible();
    await expect(page.getByText('synthetic-setup-marker')).toHaveCount(enroll ? 1 : 0);
    expect(workspace.state.reads).toHaveLength(0);
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
    await input.fill('000000');
    await page.getByRole('button',{name:'Verify code'}).click();
    await expect(page.getByRole('alert')).toContainText('Code not accepted');
    expect(workspace.state.reads).toHaveLength(0);
    if (enroll) await page.getByRole('checkbox',{name:/Sign out other sessions/}).check();
    await input.fill('123456');
    await page.getByRole('button',{name:'Verify code'}).click();
    await expect(page.getByRole('table',{name:'Weight'})).toBeVisible();
    expect(manifests).toEqual([403, 200]);
    expect(workspace.state.logoutScopes).toEqual(enroll ? ['others'] : []);
    expect(await page.evaluate(() => JSON.stringify(sessionStorage).includes('synthetic-setup-marker'))).toBe(false);
  });
}

test('MFA session choices are locked during verification and editable on retry', async ({page, workspace}) => {
  workspace.state.mfa = true;
  const release = Promise.withResolvers();
  const verification = '**/factors/*/verify';
  await page.route(verification, async route => {
    await release.promise;
    await route.fallback();
  }, { times: 1 });
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await page.goto('/');
  await signIn(page);
  const trust = page.getByRole('checkbox', { name: /Stay signed in to this tab/ });
  const others = page.getByRole('checkbox', { name: /Sign out other sessions/ });
  const code = page.getByLabel('Authenticator code');
  const verify = page.getByRole('button', { name: 'Verify code' });
  await expect(trust).not.toBeChecked();
  await trust.check();
  await code.fill('000000');
  try {
    await Promise.all([page.waitForRequest(verification), verify.click()]);
    await expect(trust).toBeDisabled();
    await expect(others).toBeDisabled();
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  } finally {
    release.resolve();
  }
  await expect(page.getByRole('alert')).toContainText('Code not accepted');
  await expect(trust).toBeEnabled();
  await expect(others).toBeEnabled();
  await trust.uncheck();
  await code.fill('123456');
  await verify.click();
  await expect(page.getByRole('table', { name: 'Weight' })).toBeVisible();
  expect(workspace.state.logoutScopes).toEqual([]);
  await page.clock.setFixedTime(new Date('2026-12-12T12:31:00Z'));
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(workspace.state.refreshes).toBe(0);
});

test('cancelled verification revokes only the provisional session', async ({page, workspace}) => {
  workspace.state.mfa = true;
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button',{name:'Cancel'}).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect.poll(() => workspace.state.logoutScopes).toEqual(['local']);
  expect(workspace.state.reads).toHaveLength(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('idle workspace signs out on return', async ({page, workspace}) => {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('table',{name:'Weight'})).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-12T12:31:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  await expect.poll(() => workspace.state.logoutScopes).toEqual(['local']);
});

test('a trusted tab retains its verified session for a day without extending it on refresh', async ({page, workspace}) => {
  workspace.state.mfa = true;
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await page.goto('/');
  await signIn(page);
  const trust = page.getByRole('checkbox', { name: /Stay signed in to this tab/ });
  await expect(trust).toHaveAccessibleDescription(/browser restart.*sign out/i);
  await expect(page.getByText(/browser restart/i)).toBeVisible();
  await trust.check();
  await page.getByLabel('Authenticator code').fill('123456');
  await page.getByRole('button',{name:'Verify code'}).click();
  await expect(page.getByRole('table',{name:'Weight'})).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-13T11:00:00Z'));
  await page.reload();
  await expect(page.getByRole('table',{name:'Weight'})).toBeVisible();
  await expect.poll(() => workspace.state.refreshes).toBeGreaterThan(0);
  await page.clock.setFixedTime(new Date('2026-12-13T12:01:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

async function openWorkspace(page) {
  await page.goto('/pages/weight');
  await signIn(page);
  await expect(page.getByRole('table', { name: 'Weight' })).toBeVisible();
}
async function logout(page) {
  await page.getByRole('button',{name:'Sign out', exact:true}).click();
  await expect(page.getByLabel('Email',{exact:true})).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  expect(await page.evaluate(()=>sessionStorage.length)).toBe(0);
}
for (const status of [401, 503]) {
  test('logout clears local state and displays warning on HTTP ' + status, async ({page, workspace}) => {
    await page.route('**/auth/v1/logout*', route => route.fulfill({status, json:{}}));
    await openWorkspace(page);
    await logout(page);
    await expect(page.getByText(/could not confirm session revocation/i)).toBeVisible();
  });
}
test('saved view omits private search and filter text after logout',async ({page,workspace})=>{
  await openWorkspace(page);
  await page.getByRole('searchbox',{name:'Search Weight on this page'}).fill('synthetic-query-297');
  await page.getByRole('button',{name:'Filter',exact:true}).click();
  await page.getByLabel('Filter value',{exact:true}).fill('synthetic-filter-457');
  await page.getByRole('button',{name:'Views',exact:true}).click();
  await page.getByLabel('View name',{exact:true}).fill('synthetic-view-896');
  await page.getByRole('button',{name:'Save view',exact:true}).click();
  await expect(page.getByRole('button',{name:'synthetic-view-896',exact:true})).toBeVisible();
  await logout(page);
  const state = await page.evaluate(()=>['synthetic-query-297','synthetic-filter-457','synthetic-view-896'].map(item=>JSON.stringify(localStorage).includes(item)));

  expect(state).toEqual([false,false,false]);
});
test('rejected valid login leaves no cached tokens and requests local-scope logout',async ({page,workspace})=>{
  let called=0;
  await page.route('**/auth/v1/logout*',route=>{called++;return route.fulfill({status:204})});
  await page.goto('/pages/weight');
  await signIn(page,'guest@example.invalid');
  await expect(page.getByRole('alert')).toContainText('does not own');
  expect(await page.evaluate(()=>sessionStorage.length)).toBe(0);
  expect(workspace.state.reads).toHaveLength(0);
  await expect.poll(() => called).toBe(1);
});

test('upgrade removes legacy private views without erasing unrelated preferences', async ({page, workspace}) => {
  await page.goto('/');
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.evaluate(() => {
    localStorage.setItem('atlas.ui.v1:supabase:example:weight:table:weights:Date,Weight:views', 'legacy-marker');
    localStorage.setItem('atlas.ui.v1:demo:example:weight:table:weights:Date,Weight:views', 'demo-marker');
    localStorage.setItem('unrelated', 'other-marker');
  });
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
  const retained = await page.evaluate(() => Object.values(localStorage));
  expect(retained).not.toContain('legacy-marker');
  expect(retained).toEqual(expect.arrayContaining(['demo-marker', 'other-marker']));
});

test('returning to a revoked workspace clears its data', async ({page, workspace}) => {
  await openWorkspace(page);
  workspace.state.expired = true;
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('a late refresh cannot restore the previous login', async ({page, workspace}) => {
  const release = Promise.withResolvers();
  const started = Promise.withResolvers();
  await page.route('**/auth/v1/token?grant_type=refresh_token', async route => {
    started.resolve();
    await release.promise;
    await route.fallback();
  });
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await openWorkspace(page);
  await page.clock.setFixedTime(new Date('2026-12-12T12:11:00Z'));
  await page.getByRole('button', {name:'Refresh', exact:true}).click();
  await started.promise;
  await logout(page);
  release.resolve();
  await expect.poll(() => workspace.state.logoutScopes).toEqual(['local','local']);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  await expect(page.getByRole('table')).toHaveCount(0);
});

test.describe('private weight logging', () => {
  test.use({ weightLog: true });
  test('sign-out discards the in-memory capture draft', async ({ page, workspace }) => {
    await openWorkspace(page);
    const input = page.getByRole('spinbutton', { name: 'Weight', exact: true });
    await input.fill('164.375');
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(input).toHaveValue('164.375');
    await logout(page);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('164.375');
    await signIn(page);
    await expect(input).toHaveValue('');
  });
  test('the verified owner saves a decimal once, refreshes history and cannot overwrite it', async ({ page, workspace }) => {
    // It is still December 12 in the workspace.
    await page.clock.setFixedTime(new Date('2026-12-13T02:00:00Z'));
    await page.setViewportSize({ width: 390, height: 844 });
    await openWorkspace(page);
    const input = page.getByRole('spinbutton', { name: 'Weight', exact: true });
    const save = page.getByRole('button', { name: 'Save weight' });
    const latest = page.locator('.chart-summary strong');
    const reading = page.getByRole('cell', { name: '151.25', exact: true });
    await expect(page.getByRole('heading', { name: 'Log weight (lb)' })).toBeVisible();
    await expect(page.getByLabel('Date', { exact: true })).toHaveValue('2026-12-12');
    await expect(save).toBeInViewport();
    await input.fill('0');
    await save.click();
    await expect(page.getByRole('alert')).toContainText('greater than zero');
    await input.fill('151.25');
    await save.click();
    await expect(page.getByText('Weight saved for Dec 12, 2026.')).toBeVisible();
    await expect(input).toHaveValue('');
    await expect(latest).toHaveText('151.25lb');
    await expect(reading).toHaveCount(1);
    await input.fill('155');
    await save.click();
    await expect(page.getByRole('alert')).toContainText('already logged');
    await expect(input).toHaveValue('155');
    await page.reload();
    await expect(latest).toHaveText('151.25lb');
    await expect(reading).toHaveCount(1);
    await expect(page.locator('tbody tr')).toHaveCount(2);
    for (const [token, status] of [[workspace.single, 403], ['guest', 403], ['expired', 401]]) {
      const denied = await workspace.request('/api/sources/weights/rows', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ record: { Date: '2026-12-14', Weight: 150 } }),
      });
      expect(denied.status).toBe(status);
    }
  });
});

test('private command text and recent destinations disappear on logout', async ({ page, workspace }) => {
  await openWorkspace(page);
  await page.keyboard.press('Control+/');
  const input = page.getByRole('combobox', { name: 'Find pages and commands' });
  await input.fill('database map');
  await input.press('Enter');
  await expect(page).toHaveURL(/modules\/database-map$/);
  await page.keyboard.press('Control+/');
  await expect(page.getByRole('option', { name: /Weight Recent/ })).toBeVisible();
  await input.fill('private-command-544');
  await input.press('Escape');
  await logout(page);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('private-command-544');
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Commands' })).toBeVisible();
  await page.keyboard.press('Control+/');
  await expect(input).toHaveValue('');
  await expect(page.getByRole('option', { name: /Weight Recent/ })).toHaveCount(0);
});
