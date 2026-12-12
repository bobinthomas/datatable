import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

/**
 * End-to-end coverage of the data-safety features the product is sold on:
 * import that keeps codes intact, refresh-and-reconcile over local edits,
 * batch and cell revert from the change log, the hash chain noticing a
 * tampered entry, whole-batch undo, and saved views that survive a reload.
 * Each test starts from an empty browser profile.
 */

const SMOKE = path.resolve('e2e/fixtures/smoke.csv');
const UPDATED = path.resolve('e2e/fixtures/smoke-updated.csv');
const CHURN = path.resolve('e2e/fixtures/smoke-churn.csv');
const CODES = path.resolve('e2e/fixtures/codes.csv');

const NAMES = /^(Alpha|Bravo|Charlie|Delta|Echo)$/;

function cell(page: Page, text: string) {
  return page
    .getByRole('gridcell')
    .filter({ hasText: new RegExp(`^${text}$`) })
    .first();
}

async function openImport(page: Page) {
  await page.getByRole('button', { name: 'Import CSV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import file' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function importFile(page: Page, file: string, heading: string) {
  await page.goto('/');
  const dialog = await openImport(page);
  await dialog.locator('input[type="file"]').setInputFiles(file);
  await expect(dialog.getByText(/data rows/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Create table' }).click();
  await expect(
    page.getByRole('heading', { name: heading, exact: true }),
  ).toBeVisible();
}

async function importSmoke(page: Page) {
  await importFile(page, SMOKE, 'smoke');
  await expect(cell(page, 'Alpha')).toBeVisible();
}

/** Double-clicks a numeric cell, types a value and leaves edit mode. */
async function editNumber(page: Page, from: string, to: string) {
  await cell(page, from).dblclick();
  const editor = page.getByLabel('Edit number');
  await editor.fill(to);
  await editor.press('Enter');
  await expect(cell(page, to)).toBeVisible();
  // Enter reopens the next row's editor; close it before leaving the grid.
  await page.keyboard.press('Escape');
}

async function adjustPrice(page: Page, amount: string) {
  await page.getByRole('button', { name: 'Adjust', exact: true }).click();
  await page.getByLabel('price adjustment type').selectOption('amount');
  await page.getByLabel('price adjustment value').fill(amount);
  await page.getByRole('button', { name: 'Apply to 5 rows' }).click();
  await expect(page.getByText(/Applied to 5 rows/)).toBeVisible();
}

async function openLog(page: Page) {
  await page.getByRole('button', { name: /^Change log/ }).click();
  const log = page.getByRole('dialog', { name: 'Change log' });
  await expect(log).toBeVisible();
  return log;
}

async function refreshWith(page: Page, file: string) {
  const dialog = await openImport(page);
  await dialog.getByRole('button', { name: 'Refresh saved table' }).click();
  await dialog.locator('input[type="file"]').setInputFiles(file);
  await expect(dialog.getByText(/rows updated/)).toBeVisible();
  return dialog;
}

async function nameOrder(page: Page) {
  return page.getByRole('gridcell').filter({ hasText: NAMES }).allTextContents();
}

test.describe('core data-safety flows', () => {
  test('import keeps zero-padded SKUs and barcodes as codes', async ({
    page,
  }) => {
    await page.goto('/');
    const dialog = await openImport(page);
    await dialog.locator('input[type="file"]').setInputFiles(CODES);
    await expect(dialog.getByText(/data rows/)).toBeVisible();
    await expect(
      dialog.getByText(/Kept as codes with leading zeros intact/),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Create table' }).click();
    await expect(
      page.getByRole('heading', { name: 'codes', exact: true }),
    ).toBeVisible();

    for (const text of ['00123', '04567', '00089', '0012345678905', '0099887766554']) {
      await expect(cell(page, text)).toBeVisible();
    }
    await expect(cell(page, '123')).toHaveCount(0);

    // The codes survive a reload from IndexedDB, not just the first render.
    await page.reload();
    await expect(cell(page, '00123')).toBeVisible();
  });

  test('refresh adds new rows, updates changed ones and keeps missing ones', async ({
    page,
  }) => {
    await importSmoke(page);
    const dialog = await refreshWith(page, CHURN);
    await expect(
      dialog.getByText(/1 existing rows not in the file \(kept\)/),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Update table' }).click();

    await expect(cell(page, '150')).toBeVisible(); // Alpha's new price
    await expect(cell(page, 'Foxtrot')).toBeVisible(); // added
    await expect(cell(page, 'Echo')).toBeVisible(); // not in file, kept
    await expect(cell(page, '101')).toHaveCount(0);
  });

  test('refresh keeps my edits by default, even after a reload', async ({
    page,
  }) => {
    await importSmoke(page);
    await editNumber(page, '303', '400'); // the file also changes this one
    await editNumber(page, '404', '444'); // the file leaves this one alone

    // The edit provenance is stored, so the conflict is still seen later.
    await page.reload();
    await expect(cell(page, '400')).toBeVisible();

    const dialog = await refreshWith(page, UPDATED);
    await expect(
      dialog.getByText('1 edited cell also changed in this file'),
    ).toBeVisible();
    await expect(dialog.getByText(/Keeping 1/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Update table' }).click();

    await expect(cell(page, '400')).toBeVisible();
    await expect(cell(page, '444')).toBeVisible();
    await expect(cell(page, '350')).toHaveCount(0);
  });

  test('undo takes back a whole bulk adjustment in one step', async ({
    page,
  }) => {
    await importSmoke(page);
    await adjustPrice(page, '10');
    await expect(cell(page, '111')).toBeVisible();

    await page.keyboard.press('Control+z');
    for (const text of ['101', '202', '303', '404', '999']) {
      await expect(cell(page, text)).toBeVisible();
    }
    await expect(cell(page, '111')).toHaveCount(0);
  });

  test('reverts a batch from the change log, warning about newer edits', async ({
    page,
  }) => {
    await importSmoke(page);
    await adjustPrice(page, '10');
    await editNumber(page, '111', '150'); // touched again after the batch

    const log = await openLog(page);
    await log
      .getByRole('row', { name: /^Global adjustment: price \+10 · 5 changes/ })
      .getByRole('button', { name: 'Revert batch' })
      .click();
    await expect(log.getByText(/Revert 5 cells from “/)).toBeVisible();
    await expect(log.getByText(/1 cell was changed again since/)).toBeVisible();
    await log.getByRole('button', { name: 'Revert 5 cells' }).click();
    await expect(log.getByText(/Reverted 5 cells/)).toBeVisible();
    await log.getByRole('button', { name: 'Close change log' }).click();

    for (const text of ['101', '202', '303', '404', '999']) {
      await expect(cell(page, text)).toBeVisible();
    }
    await expect(cell(page, '150')).toHaveCount(0);

    // The reversal is itself on the record, not a silent rewrite.
    const reopened = await openLog(page);
    await expect(
      reopened.getByRole('row', {
        name: /^Revert: Global adjustment: price \+10 · 5 changes/,
      }),
    ).toBeVisible();
    await expect(reopened.getByText(/chain verified/)).toBeVisible();
  });

  test('reverts a single cell from the change log', async ({ page }) => {
    await importSmoke(page);
    await editNumber(page, '202', '222');
    await editNumber(page, '303', '333');

    const log = await openLog(page);
    await log
      .getByRole('button', { name: /^Revert price on .*(SKU-2|Bravo)/ })
      .first()
      .click();
    await log.getByRole('button', { name: 'Revert 1 cell' }).click();
    await expect(log.getByText(/Reverted 1 cell/)).toBeVisible();
    await log.getByRole('button', { name: 'Close change log' }).click();

    await expect(cell(page, '202')).toBeVisible();
    await expect(cell(page, '333')).toBeVisible(); // the other edit stays
  });

  test('the hash chain flags a log entry edited in storage', async ({
    page,
  }) => {
    await importSmoke(page);
    await editNumber(page, '101', '111');
    await editNumber(page, '202', '222');

    let log = await openLog(page);
    await expect(log.getByText(/Append-only · chain verified/)).toBeVisible();
    await log.getByRole('button', { name: 'Close change log' }).click();

    // Rewrite one recorded value the way someone with devtools could.
    const tampered = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) =>
        k.startsWith('variant-pricing-table.audit.v1:'),
      );
      if (!key) return false;
      const stored = JSON.parse(localStorage.getItem(key)!);
      const entry = stored.entries.find(
        (e: { next: unknown }) => String(e.next) === '111',
      );
      if (!entry) return false;
      entry.next = 105;
      localStorage.setItem(key, JSON.stringify(stored));
      return true;
    });
    expect(tampered).toBe(true);

    await page.reload();
    await expect(cell(page, '222')).toBeVisible();
    log = await openLog(page);
    await expect(log.getByText(/Append-only · chain broken/)).toBeVisible();
    await expect(
      log.getByText(/This log no longer matches its hash chain/),
    ).toBeVisible();
  });

  test('sorts, searches and restores a saved view after a reload', async ({
    page,
  }) => {
    await importSmoke(page);

    await page.getByRole('button', { name: /^Sort by name/ }).click();
    await page.getByRole('button', { name: /^Sort by name/ }).click();
    await expect(
      page.getByRole('columnheader').filter({ hasText: 'name' }).first(),
    ).toHaveAttribute('aria-sort', 'descending');
    expect(await nameOrder(page)).toEqual([
      'Echo',
      'Delta',
      'Charlie',
      'Bravo',
      'Alpha',
    ]);

    await page.getByRole('button', { name: /^Saved views/ }).click();
    const views = page.getByRole('dialog', { name: 'Saved views' });
    await views.getByLabel('New view name').fill('Names Z-A');
    await views.getByRole('button', { name: 'Save current' }).click();
    await page.getByRole('button', { name: 'Close saved views' }).click();

    // Change the live state: search narrows to one row, sort goes back up.
    await page.getByLabel('Global search').fill('Charlie');
    await expect(cell(page, 'Alpha')).toHaveCount(0);
    await expect(cell(page, 'Charlie')).toBeVisible();
    await page.getByLabel('Clear search').click();
    await page.getByRole('button', { name: /^Sort by name/ }).click();

    await page.reload();
    await expect(cell(page, 'Alpha')).toBeVisible();
    // Unsorted now, so only the saved view can bring the Z-A order back.
    await expect(
      page.getByRole('columnheader').filter({ hasText: 'name' }).first(),
    ).toHaveAttribute('aria-sort', 'none');
    await page.getByRole('button', { name: /^Saved views/ }).click();
    await page
      .getByRole('dialog', { name: 'Saved views' })
      .getByRole('button', { name: /^Names Z-A/ })
      .click();
    await expect.poll(() => nameOrder(page)).toEqual([
      'Echo',
      'Delta',
      'Charlie',
      'Bravo',
      'Alpha',
    ]);
  });
});
