import { type Page, expect, test } from '@playwright/test';

const errors = (page: Page) => {
  const out: string[] = [];
  page.on('pageerror', (e) => out.push(e.message));
  return out;
};

test.beforeEach(async ({ page }) => {
  await page.goto('/?symbol=SIM:DEMO&interval=1D');
  await expect(page.getByText('SIMULATED').first()).toBeVisible({ timeout: 20_000 });
});

test('chart loads simulated data with DeMark-style studies and the required attribution', async ({ page }) => {
  const errs = errors(page);
  await expect(page.locator('[data-testid^="chart-"] canvas').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Charts by TradingView Lightweight Charts™' })).toHaveAttribute('href', 'https://www.tradingview.com/');
  await expect(page.locator('footer')).toContainText('© 2025 TradingView, Inc.');
  await expect(page.locator('footer')).toContainText('1,500 bars');
  await expect(page.getByText('SIM:DEMO · DeMark-style status', { exact: false })).toBeVisible();
  expect(errs).toEqual([]);
});

test('rule inspector explains the hovered bar', async ({ page }) => {
  await page.locator('.dv-tab', { hasText: 'Rule Inspector' }).click();
  await expect(page.getByText('DeMark-style Sequential').first()).toBeVisible();
  await expect(page.getByText(/setup bar/i).first()).toBeVisible();
});

test('screener scans the simulated universe', async ({ page }) => {
  await page.locator('.dv-tab', { hasText: 'Screener' }).click();
  // tick Simulated as the only universe
  await page.getByLabel('Universes', { exact: true }).click();
  const group = page.getByRole('group', { name: 'Universes to scan' });
  await group.getByRole('button', { name: 'Clear' }).click();
  await group.getByRole('checkbox', { name: /^Simulated/ }).check();
  await page.getByRole('button', { name: 'Scan', exact: true }).click();
  await expect(page.getByText('SIM:TREND')).toBeVisible({ timeout: 20_000 });
});

test('screener runs every template at once over several universes', async ({ page }) => {
  await page.locator('.dv-tab', { hasText: 'Screener' }).click();
  await page.getByLabel('Universes', { exact: true }).click();
  const group = page.getByRole('group', { name: 'Universes to scan' });
  await group.getByRole('button', { name: 'Clear' }).click();
  await group.getByRole('checkbox', { name: /^Simulated/ }).check();
  await group.getByRole('checkbox', { name: /^Index ETFs/ }).check();
  await expect(page.getByLabel('Universes', { exact: true })).toContainText('2 universes (9)');
  // keep the scan offline: SIM symbols only
  await group.getByRole('checkbox', { name: /^Index ETFs/ }).uncheck();
  await page.getByRole('button', { name: 'Run all templates' }).click();
  await expect(page.getByText(/Every exhaustion template in one scan/)).toBeVisible();
  await expect(page.getByText(/\d+ symbols · \d+ matched/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel('Screen template')).toHaveValue('__all');
});

test('signal tester runs an event study', async ({ page }) => {
  await page.locator('.dv-tab', { hasText: 'Signal Tester' }).click();
  await page.getByRole('button', { name: 'Run test' }).click();
  await expect(page.getByRole('cell', { name: '20 bars' })).toBeVisible({ timeout: 20_000 });
});

test('MTF matrix and signal tester run on several portfolios at once', async ({ page }) => {
  // two accounts holding simulated symbols (one held in both), so the run stays offline
  await page.evaluate(() => {
    const tx = (id: string, accountId: string, type: string, extra: object) => ({ id, accountId, date: '2024-01-03', type, source: 'sample', ...extra });
    const state = {
      accounts: [
        { id: 'a1', name: 'Brokerage', currency: 'USD', lotMethod: 'FIFO' },
        { id: 'a2', name: 'IRA', currency: 'USD', lotMethod: 'FIFO' },
      ],
      txs: [
        tx('t1', 'a1', 'buy', { symbol: 'SIM:TREND', qty: 1, price: 100, fee: 0 }),
        tx('t2', 'a1', 'buy', { symbol: 'SIM:RANGE', qty: 1, price: 100, fee: 0 }),
        tx('t3', 'a2', 'buy', { symbol: 'SIM:TREND', qty: 1, price: 100, fee: 0 }),
        tx('t4', 'a2', 'buy', { symbol: 'SIM:CHOP', qty: 1, price: 100, fee: 0 }),
      ],
      tags: {},
    };
    localStorage.setItem('meridian.portfolio', JSON.stringify({ state, version: 0 }));
  });
  await page.reload();
  await expect(page.getByText('SIMULATED').first()).toBeVisible({ timeout: 20_000 });

  await page.locator('.dv-tab', { hasText: 'MTF Matrix' }).click();
  await page.getByLabel('Matrix symbols').click();
  const lists = page.getByRole('group', { name: 'Lists to build the matrix from' });
  await lists.getByRole('button', { name: 'Clear' }).click();
  await lists.getByRole('button', { name: 'All portfolios' }).click();
  await expect(page.getByLabel('Matrix symbols')).toContainText('2 universes (3)');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Build matrix' }).click();
  await expect(page.getByRole('row', { name: /SIM:TREND Brokerage, IRA/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('row', { name: /SIM:CHOP IRA/ })).toBeVisible();

  await page.locator('.dv-tab', { hasText: 'Signal Tester' }).click();
  await page.getByLabel('Tester symbols').click();
  const pick = page.getByRole('group', { name: 'Symbols to test' });
  await pick.getByRole('checkbox', { name: /^Active chart symbol/ }).uncheck();
  await pick.getByRole('checkbox', { name: /^Portfolio: IRA/ }).check();
  await expect(page.getByLabel('Tester symbols')).toContainText('Portfolio: IRA (2)');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Run test' }).click();
  await expect(page.getByText(/Data: 2 symbols/)).toBeVisible({ timeout: 30_000 });
});

test('script editor runs a sandboxed study and adds it to the chart', async ({ page }) => {
  await page.locator('.dv-tab', { hasText: 'Script Editor' }).click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByText(/No look-ahead detected/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Add to chart' }).click();
  await expect(page.getByText('MA crossover').first()).toBeVisible();
});

test('analyst returns a briefing (rule-based without an API key)', async ({ page }) => {
  await page.locator('.dv-tab', { hasText: 'AI Analyst' }).click();
  await page.getByRole('button', { name: 'Brief me' }).click();
  await expect(page.getByText(/not investment advice/i).last()).toBeVisible({ timeout: 30_000 });
});

test('analyst holds the last briefing, saves and finds it, and alerts on its key levels', async ({ page }) => {
  const errs = errors(page);
  const tab = (name: string) => page.locator('.dv-tab', { hasText: name }).click();
  await tab('AI Analyst');
  await page.getByRole('textbox', { name: 'Question for the analyst' }).fill('Where is TDST?');
  await page.getByRole('button', { name: 'Brief me' }).click();
  const advice = page.getByText(/not investment advice/i).last();
  await expect(advice).toBeVisible({ timeout: 30_000 });

  // held while the panel is hidden and across a reload, until a new briefing is asked for
  await tab('Journal');
  await tab('AI Analyst');
  await expect(advice).toBeVisible();
  await page.reload();
  await expect(page.getByText('SIMULATED').first()).toBeVisible({ timeout: 20_000 });
  await tab('AI Analyst');
  await expect(advice).toBeVisible();
  await expect(page.getByText('“Where is TDST?”')).toBeVisible();

  // a key level becomes a price alert that follows later briefings
  const levels = page.getByRole('region', { name: 'Key levels' });
  await expect(levels).toBeVisible();
  await levels.getByRole('button', { name: /^Alert when price reaches/ }).first().click();
  await expect(levels.getByRole('button', { name: /Alerting/ }).first()).toBeVisible();

  // save, then find it in the Saved tab and from the command palette
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled();
  await page.getByRole('tab', { name: /Saved \(1\)/ }).click();
  const search = page.getByRole('textbox', { name: 'Search saved briefings' });
  await search.fill('tdst sym:sim:demo');
  await expect(page.getByRole('button', { name: /SIM:DEMO 1D — Where is TDST\?/ })).toBeVisible();
  await search.fill('nothing-like-this');
  await expect(page.getByText('No matches')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Command' }).fill('where is tdst');
  await page.getByRole('option', { name: /Where is TDST\?.*Saved briefing/ }).click();
  await expect(page.getByRole('button', { name: /SIM:DEMO 1D — Where is TDST\?/ })).toHaveAttribute('aria-expanded', 'true');

  await tab('Alerts');
  await expect(page.getByText(/Follows .* from AI briefings/).first()).toBeVisible();
  expect(errs).toEqual([]);
});

test('theme toggles and persists', async ({ page }) => {
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('keyboard: command palette opens and runs a command', async ({ page }) => {
  await expect(page.locator('[data-testid^="chart-"] canvas').first()).toBeVisible();
  const input = page.getByPlaceholder('Type a command…');
  // the global hotkey listener attaches after first render; retry the keystroke until the palette is up
  await expect(async () => {
    if (!(await input.isVisible())) await page.keyboard.press('Control+k');
    await expect(input).toBeFocused({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await input.fill('Interval: 1W');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-testid^="chart-"]').first().locator('..')).toContainText('1W', { timeout: 15_000 });
});

test('the walkthrough opens from the command palette', async ({ page }) => {
  await expect(page.locator('[data-testid^="chart-"] canvas').first()).toBeVisible();
  const input = page.getByPlaceholder('Type a command…');
  await expect(async () => {
    if (!(await input.isVisible())) await page.keyboard.press('Control+k');
    await expect(input).toBeFocused({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await input.fill('Open panel: Guide');
  await page.keyboard.press('Enter');
  await expect(page.locator('.guide').getByText('Strategic playbooks').first()).toBeVisible({ timeout: 10_000 });
});

test('Renko box size: auto by default, fixed size from the chart-type menu', async ({ page }) => {
  const errs = errors(page);
  await page.getByRole('button', { name: 'Chart type' }).click();
  await page.getByRole('menuitem', { name: 'Renko' }).click();
  await page.getByRole('button', { name: 'Chart type' }).click();
  await expect(page.getByRole('menuitem', { name: /Box size/ })).toContainText('auto · ATR 14');
  await page.getByRole('menuitem', { name: /Box size/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Renko box size' });
  await expect(dialog.getByText(/Auto size on this chart:/)).toBeVisible();
  await dialog.getByLabel('Box size').fill('2.5');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await page.getByRole('button', { name: 'Chart type' }).click();
  await expect(page.getByRole('menuitem', { name: /Box size/ })).toContainText('2.500');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid^="chart-"] canvas').first()).toBeVisible();
  expect(errs).toEqual([]);
});

test('Forward Cone: the status panel reads out the outcome range and its track record', async ({ page }) => {
  const errs = errors(page);
  const card = page.getByTestId('cone-card');
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card).toContainText('next 21 bars');
  await expect(card).toContainText(/closed (higher|lower) 21 bars later/);
  await expect(card).toContainText('Four in five');
  await expect(card).toContainText('Track record on this chart');
  await expect(card).toContainText(/On this chart the 80% range held/);
  // the study is on the chart (legend row) as part of the default stack
  await expect(page.locator('[data-testid^="chart-"]').first().locator('..')).toContainText('Cone');
  expect(errs).toEqual([]);
});

test('ratio chart: a typed expression charts one symbol divided by another, with studies', async ({ page }) => {
  const errs = errors(page);
  await page.getByRole('button', { name: 'Symbol search' }).first().click();
  await page.getByLabel('Search symbols').fill('sim:demo / sim:trend');
  await expect(page.getByRole('option', { name: /SIM:DEMO\/SIM:TREND/ })).toBeVisible();
  await page.getByLabel('Search symbols').press('Enter');
  await expect(page.getByText('Expression', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('SIM:DEMO/SIM:TREND · DeMark-style status', { exact: false })).toBeVisible();
  // the crypto reading of a typed pair is offered first
  await page.getByRole('button', { name: 'Symbol search' }).first().click();
  await page.getByLabel('Search symbols').fill('eth/btc');
  await expect(page.getByRole('option').first()).toContainText('BINANCE:ETHBTC');
  expect(errs).toEqual([]);
});

test('Market-Moving News: added from the Studies dialog, it loads /api/news and opens its settings', async ({ page }) => {
  const errs = errors(page);
  const news = page.waitForResponse((r) => r.url().includes('/api/news?') && r.status() === 200);
  await page.getByRole('button', { name: 'Studies' }).click();
  await page.getByRole('dialog').getByLabel('Search studies').fill('news');
  await page.getByRole('dialog').getByText('Market-Moving News').first().click();
  await page.keyboard.press('Escape');
  const body = (await (await news).json()) as { events: { scope: string }[] };
  expect(body.events.some((e) => e.scope === 'market')).toBe(true);
  await page.getByRole('button', { name: 'News controls' }).click();
  await page.getByRole('button', { name: 'News settings' }).click();
  await expect(page.getByRole('dialog').getByLabel(/Only near a price flip/)).toBeChecked();
  await expect(page.getByRole('dialog').getByLabel(/Require a price reaction/)).toBeChecked();
  expect(errs).toEqual([]);
});

test('solo: tapping a study name highlights it, shows labelled controls, and Esc releases it', async ({ page }) => {
  const seq = page.getByRole('button', { name: 'Seq controls' });
  await seq.click();
  await expect(seq).toHaveAttribute('aria-pressed', 'true');
  const row = page.locator('.legend-row[data-solo]');
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('button', { name: 'Hide Seq' })).toContainText('Hide');
  await expect(row.getByRole('button', { name: 'Seq settings' })).toContainText('Settings');
  await expect(row.getByRole('button', { name: 'Remove Seq' })).toContainText('Remove');
  // the other rows fade back
  await expect(page.locator('.legend-row', { has: page.getByRole('button', { name: 'Combo controls' }) })).toHaveClass(/opacity-40/);
  await page.keyboard.press('Escape');
  await expect(seq).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.legend-row[data-solo]')).toHaveCount(0);
});

test('creates a portfolio from a holdings screenshot (reader mocked), with buy dates optional', async ({ page }) => {
  const errs = errors(page);
  let sent: { mediaType?: string; image?: string } = {};
  await page.route('**/api/holdings/extract', async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({
      json: {
        broker: 'Example Broker',
        asOf: '2026-12-01',
        cash: 2500,
        notes: null,
        holdings: [
          { symbol: 'AAPL', name: 'Apple Inc', qty: 25, avgCost: 150.4, costBasis: null, price: 230, marketValue: 5750, buyDate: null },
          { symbol: 'MSFT', name: null, qty: 10, avgCost: null, costBasis: 3800, price: 410, marketValue: 4100, buyDate: '2023-05-02' },
          { symbol: 'VTI', name: null, qty: 40, avgCost: null, costBasis: null, price: 290, marketValue: null, buyDate: null },
        ],
      },
    });
  });
  // a real PNG made by the browser, so the client-side downscaling path runs
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 300;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 600, 300);
    g.fillStyle = '#000';
    g.font = '20px sans-serif';
    g.fillText('AAPL 25 150.40', 20, 60);
    return c.toDataURL('image/png').split(',')[1];
  });

  await page.locator('.dv-tab', { hasText: 'Portfolio' }).click();
  await page.getByRole('tab', { name: 'From screenshot' }).click();
  await page.locator('input[type=file][accept^="image/"]').setInputFiles({ name: 'holdings.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });

  await expect(page.getByRole('textbox', { name: 'Symbol' })).toHaveCount(3);
  expect(sent.mediaType).toBe('image/png');
  expect(sent.image?.length).toBeGreaterThan(100);
  await expect(page.getByLabel('Portfolio name')).toHaveValue('Example Broker portfolio');
  await expect(page.getByLabel('MSFT cost per share')).toHaveValue('380');
  await expect(page.getByLabel('AAPL buy date')).toHaveValue('');
  await page.getByRole('button', { name: 'Remove VTI' }).click();

  await page.getByRole('button', { name: 'Create portfolio (2)' }).click();
  await expect(page.getByText('Created portfolio 2 positions')).toBeVisible();
  await expect(page.getByLabel('Account filter')).toHaveValue(/.+/);
  await expect(page.getByLabel('Account filter').locator('option:checked')).toHaveText('Example Broker portfolio');
  await expect(page.getByRole('cell', { name: 'AAPL', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'MSFT', exact: true }).first()).toBeVisible();
  expect(errs).toEqual([]);
});
