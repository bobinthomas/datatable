import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';

/**
 * Phone pass (roadmap item 30): iPhone viewport and touch, one project.
 *
 * The toolbar's horizontal scroller became a bottom action sheet, the dialogs
 * became sheets, and pagination targets grew to 44 px. What this cannot check
 * is a real device: no soft keyboard, no rubber-band scrolling, and (by
 * default) no WebKit engine — the same file runs in WebKit when it is
 * installed, which is the closest thing to iOS Safari available here.
 */

const SMOKE = path.resolve('e2e/fixtures/smoke.csv');

async function size(page: Page) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('This test needs a fixed viewport.');
  return viewport;
}

async function openSheet(page: Page) {
  await page.getByRole('button', { name: 'Actions' }).click();
  await expect(
    page.getByRole('heading', { name: 'Table actions' }),
  ).toBeVisible();
}

async function expectNoSeriousViolations(page: Page, where: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const violations = results.violations.filter(
    (violation) =>
      violation.impact === 'serious' || violation.impact === 'critical',
  );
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

test.describe('phone layout', () => {
  test('the card view and action sheet have no serious violations', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Actions' })).toBeVisible();
    await expectNoSeriousViolations(page, 'phone card view');

    await openSheet(page);
    await expectNoSeriousViolations(page, 'phone action sheet');
  });

  test('the toolbar is a bottom sheet with 44 px targets', async ({ page }) => {
    const { width, height } = await size(page);
    await page.goto('/');

    // Closed: one Actions button where the desktop row would be, and no
    // scrolling strip of controls.
    await expect(page.getByRole('button', { name: 'Actions' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Adjust', exact: true }))
      .toBeHidden();
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // Open: bottom-anchored, full width, carrying the whole action row.
    await openSheet(page);
    const sheet = await page.locator('div.fixed.bottom-0').boundingBox();
    expect(sheet).not.toBeNull();
    expect(sheet!.y).toBeGreaterThan(height / 3);
    expect(sheet!.y + sheet!.height).toBeGreaterThan(height - 2);
    expect(sheet!.width).toBeGreaterThan(width - 2);

    const adjust = await page
      .getByRole('button', { name: 'Adjust', exact: true })
      .boundingBox();
    expect(adjust!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('button', { name: 'Import CSV' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^Columns/ }),
    ).toBeVisible();

    // Escape closes the sheet, and the controls go with it.
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('heading', { name: 'Table actions' }),
    ).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Adjust', exact: true }))
      .toBeHidden();

    // The Columns panel is a sheet too: full width, anchored low.
    await openSheet(page);
    await page.getByRole('button', { name: /^Columns/ }).click();
    const settings = page.getByRole('dialog', { name: 'Column settings' });
    await expect(settings).toBeVisible();
    // The panel is anchored to the table shell, not the viewport, so it is full
    // width of that shell rather than exactly the screen width.
    const panel = await settings.boundingBox();
    expect(panel!.width).toBeGreaterThan(width * 0.9);
    // Anchored to the bottom of the table shell, not floating in the middle.
    expect(panel!.y).toBeGreaterThan(80);
    expect(panel!.y + panel!.height).toBeGreaterThan(height * 0.85);
    await page.getByRole('button', { name: 'Close column settings' }).click();
  });

  test('import uses sheet dialogs, then the card list', async ({ page }) => {
    const { width, height } = await size(page);
    await page.goto('/');

    await openSheet(page);
    await page.getByRole('button', { name: 'Import CSV' }).click();
    const dialog = page.getByRole('dialog', { name: 'Import file' });
    await expect(dialog).toBeVisible();

    // A sheet, not a centred panel: full width and flush with the bottom edge.
    const box = await dialog.boundingBox();
    expect(box!.width).toBeGreaterThan(width - 2);
    expect(box!.y + box!.height).toBeGreaterThan(height - 2);

    await dialog.locator('input[type="file"]').setInputFiles(SMOKE);
    await expect(dialog.getByText(/data rows/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Create table' }).click();
    await expect(
      page.getByText('5 rows · 4 columns imported from CSV'),
    ).toBeVisible();

    // Opening the new table replaced the grid; close the sheet if it is still
    // there, then check what the phone body renders.
    const closeSheet = page.getByRole('button', {
      name: 'Close table actions',
    });
    if ((await closeSheet.count()) > 0) await closeSheet.last().click();
    await expect(
      page.getByRole('heading', { name: 'Table actions' }),
    ).toHaveCount(0);

    // Under 480 px the body is cards, not a grid.
    await expect(page.getByRole('list')).toBeVisible();
    await expect(page.getByRole('grid')).toHaveCount(0);

    // Pagination controls meet the 44 px touch target.
    const next = await page.getByRole('button', { name: 'Next page' })
      .boundingBox();
    expect(next!.height).toBeGreaterThanOrEqual(44);

    // The table's scroller contains its own overscroll instead of the page.
    // Playwright's WebKit build reports no support for the property, so this
    // asserts the value only where the engine can honour it.
    const overscroll = await page
      .locator('.dt-scroll')
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          supported: CSS.supports('overscroll-behavior', 'contain'),
          value: style.overscrollBehaviorY || style.overscrollBehavior,
        };
      });
    if (overscroll.supported) {
      expect(overscroll.value).toBe('contain');
    } else {
      test
        .info()
        .annotations.push({
          type: 'overscroll-behavior',
          description:
            'This engine does not support it; Chromium covers the value.',
        });
    }
  });

  test('grouped cards count rows once and offer no group checkbox', async ({
    page,
  }) => {
    await page.goto('/');
    await openSheet(page);
    await page.getByLabel('Group rows by').selectOption({ index: 1 });
    await page.keyboard.press('Escape');

    const cards = page.locator('[data-mobile-card]');
    const cardCount = await cards.count();
    const groupCards = cards.filter({
      has: page.locator('span:text-is("Group")'),
    });
    const groupCount = await groupCards.count();
    expect(groupCount).toBeGreaterThan(0);

    // A group card is a heading, not a row: no checkbox, and only data cards
    // are selectable.
    await expect(groupCards.first().getByRole('checkbox')).toHaveCount(0);
    await expect(page.getByRole('checkbox')).toHaveCount(
      cardCount - groupCount,
    );

    // The totals and the pager agree with the cards and with each other.
    const totals = page.locator('section[aria-label^="Totals for"]');
    const label = (await totals.getAttribute('aria-label')) ?? '';
    const rows = Number(label.match(/Totals for (\d+) filtered/)?.[1]);
    expect(cardCount - groupCount).toBe(rows);
    await expect(
      page.getByRole('navigation', { name: 'Table pagination' }),
    ).toContainText(`of ${rows} · page 1 of`);
  });
});
