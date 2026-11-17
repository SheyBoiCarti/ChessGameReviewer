import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  installOpeningScopeWorkspaceFixtures,
  installTranspositionWorkspaceFixtures,
  installWorkspaceFixtures,
  loadFixtureGames,
} from './helpers/workspaceFixtures';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
});

async function openTab(page: Page, name: string) {
  if (await page.getByRole('button', { name: 'Open menu', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  }
  await page.getByRole('button', { name, exact: true }).click();
}

test('B1/T37: a transposed candidate keeps the actual route via row and board input', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await installTranspositionWorkspaceFixtures(page);
  await page.goto('/?engine=unavailable');
  await loadFixtureGames(page);
  await expect(page.getByRole('button', { name: /^Preview .*opponent-two/i })).toBeVisible();
  await openTab(page, 'Openings');
  // Both transposition routes belong to the player's White repertoire.
  await expect(page.getByRole('radio', { name: /^White/ })).toBeChecked();
  await expect(page.getByRole('button', { name: /^Play d4,/ })).toBeVisible();
  const history = page.getByLabel('Opening move history');
  for (const move of ['Nf3', 'd5', 'd4', 'Nf6', 'e3']) {
    await page.getByRole('button', { name: `Play ${move},`, exact: false }).click();
  }
  // The visited notation is the actual clicked sequence, never a stored arrival.
  await expect(history).toContainText('Nf3 d5 d4 Nf6 e3');
  await expect(page.getByRole('button', { name: /^Play e6,/ })).toBeVisible();

  // Back one move follows the actual route; the shared position keeps e3.
  await page.getByRole('button', { name: 'Previous move', exact: true }).click();
  await expect(history).toContainText('Nf3 d5 d4 Nf6');
  await expect(history).not.toContainText('e3');
  await expect(page.getByRole('button', { name: /^Play e3,/ })).toBeVisible();

  // Board input reproduces the same exact route from the root.
  await page.getByRole('button', { name: 'Starting position', exact: true }).click();
  for (const [from, to] of [
    ['g1', 'f3'],
    ['d7', 'd5'],
    ['d2', 'd4'],
    ['g8', 'f6'],
    ['e2', 'e3'],
  ]) {
    await page.locator(`[data-square="${from}"]`).click();
    await page.locator(`[data-square="${to}"]`).click();
  }
  await expect(history).toContainText('Nf3 d5 d4 Nf6 e3');
  expect(errors).toEqual([]);
});

test('B11/T38: an unobserved board novelty clears candidates until Return', async ({ page }) => {
  await installWorkspaceFixtures(page);
  await page.goto('/');
  await loadFixtureGames(page);
  await expect(page.getByRole('button', { name: /^Preview .*opponent-two/i })).toBeVisible();
  await openTab(page, 'Openings');
  await expect(page.getByRole('button', { name: /^Play Nf3,/ })).toBeVisible();
  await page.locator('[data-square="a2"]').click();
  await page.locator('[data-square="a3"]').click();

  // Neither root candidates nor root statistics leak into the unknown position.
  await expect(page.getByRole('button', { name: /^Play (?!engine choice)/ })).toHaveCount(0);
  await expect(page.getByText(/no observed games reach this position/i)).toBeVisible();
  await expect(page.locator('.unobserved-move-notice')).toContainText(
    /beyond your imported opening tree after a3/i
  );

  // Return atomically restores the last observed entry and its statistics.
  await page.getByRole('button', { name: /return to observed opening tree/i }).click();
  await expect(page.getByRole('button', { name: /^Play Nf3,/ })).toBeVisible();
  await expect(page.getByLabel('Opening move history')).toContainText('Start');
});

test('B2/B7: cancel retains games with neutral feedback; an empty import clears the graph and count', async ({
  page,
}) => {
  await installWorkspaceFixtures(page);
  await page.goto('/');
  await loadFixtureGames(page);
  await expect(page.getByRole('button', { name: /^Preview .*opponent-two/i })).toBeVisible();
  await page.getByRole('button', { name: 'Import games', exact: true }).click();
  await page.getByLabel('Username').fill('fixture-slow');
  await page.getByRole('button', { name: 'Game filters' }).click();
  await page.getByLabel('From date').fill('2024-02-01');
  await page.getByLabel('To date').fill('2024-02-29');
  await page.route('**/fixture-slow/games/archives', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({
      json: { archives: ['https://api.chess.com/pub/player/fixture-user/games/2024/02'] },
    });
  });
  await page.getByRole('button', { name: 'Find games', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel loading' }).click();
  await expect(page.getByText('Import cancelled.', { exact: false })).toBeVisible();
  await expect(page.getByText('Games could not be loaded', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /close import games/i }).click();
  await expect(page.getByRole('button', { name: /^Preview .*opponent-two/i })).toBeVisible();
  await page.getByRole('button', { name: 'Import games', exact: true }).click();
  await page.getByLabel('Username').fill('fixture-user');
  await page.getByRole('button', { name: 'Game filters' }).click();
  await page.getByLabel('From date').fill('2024-01-01');
  await page.getByLabel('To date').fill('2024-01-31');
  for (const speed of ['Bullet', 'Blitz', 'Rapid'])
    await page.getByRole('checkbox', { name: speed, exact: true }).uncheck();
  await page.getByRole('button', { name: 'Find games', exact: true }).click();
  await expect(
    page
      .getByRole('dialog', { name: 'Import games' })
      .getByRole('heading', { name: 'No games found', exact: true })
  ).toBeVisible();
  await page.getByRole('button', { name: /close import games/i }).click();
  await expect(page.getByText('2 games loaded', { exact: true })).toHaveCount(0);
  await openTab(page, 'Openings');
  await expect(page.getByRole('table', { name: 'Opening candidates' })).toHaveCount(0);
});

test('B3/B5: real Stockfish partial and completed reviews survive selection and reload', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Let Stockfish evaluate enough positions for one annotation, then hold the
  // next request until Cancel. Browser speed must not decide whether the review
  // finishes before Playwright can click the button. Resume runs without a gate.
  await page.addInitScript(() => {
    const postMessage = Worker.prototype.postMessage;
    let evaluations = 0;
    Worker.prototype.postMessage = function (message: unknown) {
      const request = message as {
        protocolVersion?: number;
        type?: string;
        limit?: { depth?: number };
      } | null;
      if (request?.protocolVersion === 1) {
        if (
          request.type === 'EVALUATE' &&
          request.limit?.depth !== undefined &&
          ++evaluations === 3
        ) {
          document.documentElement.dataset.reviewEvaluationHeld = 'true';
          window.addEventListener(
            'release-review-evaluation',
            () => {
              postMessage.call(this, message);
            },
            { once: true }
          );
          return;
        }
      }
      Reflect.apply(postMessage, this, arguments);
    };
  });
  await installWorkspaceFixtures(page);
  await page.goto('/?engine=single');
  await loadFixtureGames(page);
  await expect(page.getByRole('button', { name: /^Preview .*opponent-two/i })).toBeVisible();
  await openTab(page, 'Review');
  await page.locator('.analysis-settings-disclosure > summary').click();
  await page.getByLabel('Analysis strength').selectOption('quick');
  await page.getByRole('button', { name: /Run review/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Review progress' })).toHaveAttribute(
    'aria-valuenow',
    /^[1-7]$/,
    { timeout: 30_000 }
  );
  await expect(page.locator('html')).toHaveAttribute('data-review-evaluation-held', 'true');
  await page.getByRole('button', { name: 'Cancel analysis', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('release-review-evaluation')));
  await expect(page.getByRole('button', { name: 'Resume analysis' })).toBeVisible();
  // Cancel updates the button immediately; the summary appears only after the
  // partial result has been saved and delivered to the workspace.
  await expect(
    page
      .locator('.analysis-coverage-notice')
      .filter({ hasText: /Coverage: [1-7] of 8 eligible plies/ })
  ).toBeVisible();
  await page.locator('.review-summary > summary').click();
  await expect(
    page
      .getByRole('region', { name: 'Game Review Summary', exact: true })
      .getByText(/Coverage: [1-7] of 8 eligible plies/)
  ).toBeVisible();
  await openTab(page, 'Games');
  await page.getByRole('button', { name: /^Preview .*opponent-one/i }).click();
  await page.getByRole('button', { name: /^Preview .*opponent-two/i }).click();
  await openTab(page, 'Review');
  await expect(page.getByRole('button', { name: 'Resume analysis' })).toBeVisible();
  await page.locator('.review-summary > summary').click();
  await expect(
    page
      .getByRole('region', { name: 'Game Review Summary', exact: true })
      .getByText(/Coverage: [1-8] of 8 eligible plies/)
  ).toBeVisible();
  await page.getByRole('button', { name: 'Resume analysis' }).click();
  await expect(page.getByText('Review complete', { exact: true })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Last position', exact: true }).click();
  await openTab(page, 'Insights');
  const evaluated = await page.locator('.profile-tactics-moves-meta').innerText();
  expect(Number.parseInt(evaluated, 10)).toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator('.profile-tactics-moves-meta')).toHaveText(evaluated);
  await openTab(page, 'Games');
  await expect(page.getByRole('button', { name: /^Preview .*opponent-two/i })).toContainText(
    'Reviewed'
  );
  await openTab(page, 'Review');
  await expect(page.getByText('Review complete', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel('Position 8 of 8')).toBeVisible();
  await page.locator('.review-summary > summary').click();
  await expect(page.getByRole('heading', { name: 'Game Review Summary' })).toBeVisible();
  await openTab(page, 'Insights');
  await expect(page.locator('.profile-tactics-moves-meta')).toHaveText(evaluated);
  await openTab(page, 'Settings');
  await page.getByRole('button', { name: /delete fixture-user data/i }).click();
  await page.getByRole('button', { name: 'Delete local data', exact: true }).click();
  await expect(page.getByText('No stored usernames were found.')).toBeVisible();
  const reviewCount = await page.evaluate(async () => {
    const [database] = await indexedDB.databases();
    return new Promise<number>((resolve, reject) => {
      const request = indexedDB.open(database!.name!);
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction('meta').objectStore('meta').getAllKeys();
        read.onsuccess = () => {
          db.close();
          resolve(read.result.filter((key) => String(key).startsWith('review:')).length);
        };
        read.onerror = () => reject(read.error);
      };
    });
  });
  expect(reviewCount).toBe(0);
  await page.reload();
  await expect(page.getByText('No stored usernames were found.')).toBeVisible();
  await openTab(page, 'Games');
  await expect(page.getByLabel('Username')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Preview .*opponent-two/i })).toHaveCount(0);
});

test('B4/B6/B8/B9: mobile Insights fits, passes contrast and landmarks, and reports refresh failure', async ({
  page,
  context,
}) => {
  await installWorkspaceFixtures(page);
  await page.goto('/');
  await loadFixtureGames(page);
  await expect(page.getByRole('button', { name: /^Preview .*opponent-two/i })).toBeVisible();
  await openTab(page, 'Settings');
  await page.getByLabel('Theme').selectOption('dark');
  await openTab(page, 'Insights');
  await expect(page.getByRole('heading', { name: 'Fixture User' })).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
  const accessibility = await new AxeBuilder({ page })
    .withRules([
      'color-contrast',
      'landmark-banner-is-top-level',
      'landmark-main-is-top-level',
      'landmark-no-duplicate-main',
      'landmark-unique',
    ])
    .analyze();
  expect(accessibility.violations).toEqual([]);
  await page.getByRole('radio', { name: 'Black', exact: true }).click();
  await expect(page.getByRole('tab', { name: /As Black/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  // Remove API fixtures before going offline so real fetch failures reach the UI.
  await page.unroute('https://api.chess.com/pub/player/fixture-user');
  await page.unroute('https://api.chess.com/pub/player/fixture-user/stats');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Refresh profile data', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Profile refresh failed' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Fixture User' })).toBeVisible();
  await context.setOffline(false);
});

test('B10: loading and reloading emits no analytics CSP failures', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  await expect(page.getByLabel('Username')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Username')).toBeVisible();
  await expect(page.locator('script[src*="va.vercel-scripts.com"]')).toHaveCount(0);
  expect(
    errors.filter((message) =>
      /content security policy|script.debug.js|Failed to load.*Vercel/i.test(message)
    )
  ).toEqual([]);
});

test('T57: source game to review and back preserves move history, scope, and review state', async ({
  page,
}) => {
  await installOpeningScopeWorkspaceFixtures(page);
  await page.goto('/?engine=unavailable');
  await page.getByLabel('Username').fill('audit-player');
  await page.getByRole('button', { name: 'Game filters' }).click();
  await page.getByRole('radio', { name: 'Custom' }).click();
  await page.getByLabel('From date').fill('2024-01-01');
  await page.getByLabel('To date').fill('2024-01-31');
  await page.getByRole('button', { name: 'Find games' }).click();
  await expect(page.getByText('20 games loaded', { exact: false })).toBeVisible();

  await openTab(page, 'Openings');
  await expect(page.getByRole('table', { name: 'Opening candidates' })).toBeVisible();

  await page.getByRole('button', { name: 'Play e4, 7 games', exact: true }).click();
  const line = await page.getByLabel('Opening move history').textContent();
  expect(line).toContain('e4');

  await page.getByText(/Matching games/i).click();
  await page
    .getByRole('button', { name: /review source game/i })
    .first()
    .click();

  await expect(page.getByRole('button', { name: 'Back to openings', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to openings', exact: true }).click();
  await expect(page.getByLabel('Opening move history')).toHaveText(line!);
});
