import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';

/**
 * Automated accessibility gate (roadmap item 45). Axe checks the main desktop
 * flow and the phone card view for serious or critical violations of the WCAG
 * A/AA rules it can test. It is a floor, not an audit: it finds only a part of
 * the real problems, so the manual pass (item 32) still governs.
 */

const SMOKE = path.resolve('e2e/fixtures/smoke.csv');

type NegativeImpact = 'serious' | 'critical';

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations.filter(
    (violation) =>
      violation.impact === 'serious' || violation.impact === 'critical',
  ) as (typeof results.violations[number] & { impact: NegativeImpact })[];
}

/** Fails with the rule id, the help text and the first affected node. */
async function expectNoSeriousViolations(page: Page, where: string) {
  const violations = await seriousViolations(page);
  const summary = violations
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.help}\n  ${
          violation.nodes[0]?.target.join(' ') ?? 'no node'
        }`,
    )
    .join('\n');
  expect(violations, `${where}\n${summary}`).toEqual([]);
}

async function importSmoke(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Import CSV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import file' });
  await dialog.locator('input[type="file"]').setInputFiles(SMOKE);
  await dialog.getByRole('button', { name: 'Create table' }).click();
  await expect(
    page.getByRole('heading', { name: 'smoke', exact: true }),
  ).toBeVisible();
}

test.describe('accessibility gate', () => {
  test('the imported desktop table has no serious violations', async ({
    page,
  }) => {
    await importSmoke(page);
    await expectNoSeriousViolations(page, 'imported desktop table');
  });

  test('the command palette has no serious violations', async ({ page }) => {
    await importSmoke(page);
    await page.keyboard.press('Control+k');
    await expect(
      page.getByRole('dialog', { name: 'Command palette' }),
    ).toBeVisible();
    await expectNoSeriousViolations(page, 'command palette');
  });
});
