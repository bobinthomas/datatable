import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Smoke coverage for the paths where a real UI regression has escaped the unit
 * suite: import, inline edit → undo, paste, fill-down, refresh and the
 * adjustments bar. Every test starts from an empty browser profile, so the
 * app's IndexedDB/localStorage state cannot leak between tests.
 */

const SMOKE = path.resolve('e2e/fixtures/smoke.csv');
const UPDATED = path.resolve('e2e/fixtures/smoke-updated.csv');
const ERP = path.resolve('e2e/fixtures/erp.csv');

/** A grid cell by its exact rendered text; every fixture value is unique. */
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

/** Loads the five-row fixture and waits for its table to be the open one. */
async function importSmoke(page: Page, file = SMOKE) {
  await page.goto('/');
  const dialog = await openImport(page);
  await dialog.locator('input[type="file"]').setInputFiles(file);
  await expect(dialog.getByText(/data rows/)).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Create table' }),
  ).toBeEnabled();
  await dialog.getByRole('button', { name: 'Create table' }).click();
  await expect(
    page.getByRole('heading', { name: 'smoke', exact: true }),
  ).toBeVisible();
  await expect(cell(page, 'Alpha')).toBeVisible();
}

test.describe('variant pricing table', () => {
  test('imports a CSV into an editable table', async ({ page }) => {
    await importSmoke(page);

    await expect(
      page.getByText('5 rows · 4 columns imported from CSV'),
    ).toBeVisible();
    await expect(page.getByText('Saved locally')).toBeVisible();
    for (const text of ['SKU-1', 'Alpha', '101', 'Echo', '999']) {
      await expect(cell(page, text)).toBeVisible();
    }
  });

  test('reads comma-decimal ERP numbers and reports the guesses', async ({
    page,
  }) => {
    await page.goto('/');
    const dialog = await openImport(page);
    await dialog.locator('input[type="file"]').setInputFiles(ERP);
    await expect(dialog.getByText(/data rows/)).toBeVisible();

    await expect(
      dialog.getByText('9 values needed a tolerant number read'),
    ).toBeVisible();
    await expect(
      dialog.getByText('Price uses comma decimals (1.234 reads as 1234)'),
    ).toBeVisible();
    await expect(
      dialog.getByText('1 value could not be read in Price'),
    ).toBeVisible();
    // The preview marks the cells the tolerant read changed.
    await expect(dialog.locator('td.bg-amber-100').first()).toBeVisible();

    await dialog.getByRole('button', { name: 'Create table' }).click();
    await expect(
      page.getByRole('heading', { name: 'erp', exact: true }),
    ).toBeVisible();
  });

  test('edits a cell and undoes the edit', async ({ page }) => {
    await importSmoke(page);

    await cell(page, 'Alpha').dblclick();
    const editor = page.getByLabel('Edit text');
    await editor.fill('Alpha X');
    await editor.press('Enter');
    await expect(cell(page, 'Alpha X')).toBeVisible();

    // Enter commits and reopens the next cell's editor, and the undo hotkey
    // deliberately ignores keystrokes inside inputs; close it first.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await expect(cell(page, 'Alpha')).toBeVisible();
    await expect(cell(page, 'Alpha X')).toHaveCount(0);
  });

  test('undoes an edit after a reload', async ({ page }) => {
    await importSmoke(page);

    await cell(page, 'Alpha').dblclick();
    const editor = page.getByLabel('Edit text');
    await editor.fill('Alpha Lost');
    await editor.press('Enter');
    await expect(cell(page, 'Alpha Lost')).toBeVisible();
    await page.keyboard.press('Escape');

    // The table reopens on reload; its edit and the step that made it both stay.
    await page.reload();
    await expect(cell(page, 'Alpha Lost')).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(cell(page, 'Alpha')).toBeVisible();
    await expect(cell(page, 'Alpha Lost')).toHaveCount(0);
  });

  test('pastes a tab-separated block from the clipboard', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await importSmoke(page);

    await page.evaluate(() => navigator.clipboard.writeText('111\t4'));
    await cell(page, '101').click();
    await page.keyboard.press('Control+v');

    // The pasted price and quantity land on the clicked row, and nothing else.
    await expect(cell(page, '111')).toBeVisible();
    await expect(cell(page, '4')).toBeVisible();
    await expect(cell(page, '101')).toHaveCount(0);
  });

  test('fills a numeric series down with the fill handle', async ({ page }) => {
    await importSmoke(page);

    await cell(page, '101').click();
    await cell(page, '404').click({ modifiers: ['Shift'] });

    const handle = page.locator('[data-fill-handle]');
    await expect(handle).toBeVisible();
    const from = await handle.boundingBox();
    const to = await cell(page, '999').boundingBox();
    expect(from).not.toBeNull();
    expect(to).not.toBeNull();
    if (!from || !to) return;

    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
      steps: 8,
    });
    await page.mouse.up();

    // 101, 202, 303, 404 continues its 101 step into the fifth row.
    await expect(cell(page, '505')).toBeVisible();
    await expect(cell(page, '999')).toHaveCount(0);
    await expect(page.getByText('Filled 1 downward cell.')).toBeVisible();
  });

  test('refreshes a saved table from a newer file', async ({ page }) => {
    await importSmoke(page);

    const dialog = await openImport(page);
    await dialog.getByRole('button', { name: 'Refresh saved table' }).click();
    await dialog.locator('input[type="file"]').setInputFiles(UPDATED);
    await expect(dialog.getByText(/rows updated/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Update table' }).click();

    await expect(cell(page, '350')).toBeVisible();
    await expect(cell(page, '303')).toHaveCount(0);
  });

  test('applies an amount adjustment across every row', async ({ page }) => {
    await importSmoke(page);

    await page.getByRole('button', { name: 'Adjust', exact: true }).click();
    await expect(page.getByText('Global adjustments')).toBeVisible();

    await page.getByLabel('price adjustment type').selectOption('amount');
    await page.getByLabel('price adjustment value').fill('10');
    await page.getByRole('button', { name: 'Apply to 5 rows' }).click();

    for (const text of ['111', '212', '313', '414', '1009']) {
      await expect(cell(page, text)).toBeVisible();
    }
    await expect(page.getByText(/Applied to 5 rows/)).toBeVisible();
  });

  test('previews a what-if scenario before writing it', async ({ page }) => {
    await importSmoke(page);

    await page.getByRole('button', { name: 'Adjust', exact: true }).click();
    await page.getByLabel('price adjustment type').selectOption('amount');
    await page.getByLabel('price adjustment value').fill('-1');

    await page.getByRole('button', { name: 'What if' }).click();
    const preview = page.getByRole('dialog', { name: 'What if' });
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('Nothing is written until you apply');

    // Discard leaves every cell as it was.
    await preview.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(preview).toBeHidden();
    await expect(cell(page, '101')).toBeVisible();

    // Applying the same scenario writes one named batch.
    await page.getByRole('button', { name: 'What if' }).click();
    await page
      .getByRole('dialog', { name: 'What if' })
      .getByRole('button', { name: /^Apply to/ })
      .click();
    await expect(cell(page, '100')).toBeVisible();
    await expect(page.getByText(/Applied What if: price -1/)).toBeVisible();
  });

  test('saves a scenario and loads it again', async ({ page }) => {
    await importSmoke(page);
    await page.getByRole('button', { name: 'Adjust', exact: true }).click();
    await page.getByLabel('price adjustment type').selectOption('pct');
    await page.getByLabel('price adjustment value').fill('-8');
    await page.getByRole('button', { name: 'What if' }).click();
    const preview = page.getByRole('dialog', { name: 'What if' });
    await expect(preview).toBeVisible();

    page.once('dialog', (dialog) => void dialog.accept('Weekend cut'));
    await preview.getByRole('button', { name: 'Save scenario' }).click();
    await expect(page.getByText('Saved scenario “Weekend cut”.')).toBeVisible();
    await preview.getByRole('button', { name: 'Discard', exact: true }).click();

    // A reload proves the preset is stored with the table, not in memory only.
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'smoke', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Adjust', exact: true }).click();
    await page
      .getByLabel('Saved scenarios')
      .selectOption({ label: 'Weekend cut' });
    const reopened = page.getByRole('dialog', { name: 'What if' });
    await expect(reopened).toBeVisible();
    await expect(reopened.getByLabel('Scenario name')).toHaveValue(
      'Weekend cut',
    );
    await expect(reopened).toContainText('would change');
    await reopened.getByRole('button', { name: 'Discard', exact: true }).click();
  });

  test('writes a row note and a batch note', async ({ page }) => {
    await importSmoke(page);

    // A row note: select one row, open it from the selection bar, save it.
    await page.getByRole('checkbox', { name: 'Select row' }).first().click();
    await page.getByRole('button', { name: 'Note', exact: true }).click();
    const rowNote = page.getByRole('dialog', { name: 'Row note' });
    await rowNote.getByLabel('Row note text').fill('Matches the competitor pack');
    await rowNote.getByRole('button', { name: 'Save note' }).click();
    await expect(page.getByText('Row note saved.')).toBeVisible();
    await expect(
      page.getByRole('img', { name: /Row note: Matches the competitor pack/ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Edit note' }).click();
    await expect(rowNote.getByLabel('Row note text')).toHaveValue(
      'Matches the competitor pack',
    );
    await rowNote.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Clear selection' }).click();

    // A batch note: apply one adjustment, then explain it in the change log.
    await page.getByRole('button', { name: 'Adjust', exact: true }).click();
    await page.getByLabel('price adjustment type').selectOption('amount');
    await page.getByLabel('price adjustment value').fill('1');
    await page.getByRole('button', { name: 'Apply to 5 rows' }).click();

    await page.getByRole('button', { name: /^Change log/ }).click();
    const log = page.getByRole('dialog', { name: 'Change log' });
    await log
      .getByRole('button', { name: /^Add note for “Global adjustment/ })
      .click();
    await log.getByLabel('Decision note').fill('Vendor raised cost');
    await log.getByRole('button', { name: 'Save note' }).click();
    await expect(log.getByText('Vendor raised cost')).toBeVisible();

    // The note is searchable with the entries it explains.
    await log.getByLabel('Search change log').fill('raised');
    await expect(log.getByText(/Global adjustment/).first()).toBeVisible();
    await expect(log.getByText('No changes match these filters.')).toBeHidden();
    await log.getByLabel('Search change log').fill('no such reason');
    await expect(log.getByText('No changes match these filters.')).toBeVisible();
  });

  test('summarises the changes after a baseline', async ({ page }) => {
    await importSmoke(page);

    // No baseline yet: the log offers one, and setting it clears the summary.
    await page.getByRole('button', { name: /^Change log/ }).click();
    const log = page.getByRole('dialog', { name: 'Change log' });
    await log.getByRole('button', { name: 'Set baseline' }).click();
    await expect(log.getByText('No changes since this baseline.')).toBeVisible();
    await log.getByRole('button', { name: 'Close change log' }).click();

    await cell(page, '101').dblclick();
    await page.getByLabel('Edit number').fill('111');
    await page.getByLabel('Edit number').press('Enter');
    await expect(cell(page, '111')).toBeVisible();

    // One cell, one row, one column, and the delta itself — not a total.
    await page.getByRole('button', { name: /^Change log/ }).click();
    await expect(
      log.getByText(/1 cell on 1 row in 1 column/),
    ).toBeVisible();
    await expect(log.getByText(/price \+10/)).toBeVisible();
  });

  test('pastes a block that carries its own header row', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await importSmoke(page);

    await page.evaluate(async () => {
      await navigator.clipboard.writeText('sku\tprice\nSKU-1\t999');
    });
    await cell(page, '101').click();
    await page.keyboard.press('Control+v');
    await expect(page.getByText(/using the header row/)).toBeVisible();
    await expect(cell(page, '999')).toBeVisible();
  });

  test('copies the selected range with a real Ctrl+C', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await importSmoke(page);

    await cell(page, '101').click();
    await cell(page, '5').click({ modifiers: ['Shift'] });
    await expect(page.locator('.dt-range')).toHaveCount(4);

    await page.keyboard.press('Control+c');
    await expect(
      page.getByText('Copied 2 rows × 2 columns as TSV.'),
    ).toBeVisible();
    // Raw stored values: tabs between cells, a newline between rows.
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      '101\t3\n202\t5',
    );
  });

  test('reviews a refresh conflict per cell', async ({ page }) => {
    await importSmoke(page);

    // One local edit on a cell the newer file also changes.
    await cell(page, '303').dblclick();
    const editor = page.getByLabel('Edit number');
    await editor.fill('400');
    await editor.press('Enter');
    await expect(cell(page, '400')).toBeVisible();
    // Enter reopened the next row's editor; close it before leaving the grid.
    await page.keyboard.press('Escape');

    const dialog = await openImport(page);
    await dialog.getByRole('button', { name: 'Refresh saved table' }).click();
    await dialog.locator('input[type="file"]').setInputFiles(UPDATED);

    await expect(
      dialog.getByText('1 edited cell also changed in this file'),
    ).toBeVisible();
    await expect(dialog.getByText(/Keeping 1/)).toBeVisible();

    // Send only this cell to the file; the default stays “keep mine”.
    await dialog.getByRole('button', { name: 'File', exact: true }).click();
    await expect(dialog.getByText(/Keeping 0/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Update table' }).click();

    await expect(cell(page, '350')).toBeVisible();
    await expect(cell(page, '400')).toHaveCount(0);
    await expect(page.getByText(/replaced 1 of your edits/)).toBeVisible();
  });

  test('locks a protected column and rejects a blank required field', async ({
    page,
  }) => {
    await importSmoke(page);

    await page.getByRole('button', { name: /^Columns/ }).click();
    const settings = page.getByRole('dialog', { name: 'Column settings' });
    await expect(settings).toBeVisible();
    await settings.getByLabel(/^Protect price$/i).check();
    await settings.getByLabel(/^Require name$/i).check();
    await settings.getByRole('button', { name: 'Close column settings' }).click();

    // Markers: a lock on the protected header, an asterisk on the required one.
    await expect(
      page
        .getByRole('columnheader')
        .filter({ hasText: 'price' })
        .first()
        .getByTitle('Protected: edits need an unlock'),
    ).toBeVisible();
    await expect(
      page
        .getByRole('columnheader')
        .filter({ hasText: 'name' })
        .first()
        .getByTitle('Required field'),
    ).toBeVisible();

    // Locked: the cell explains itself instead of opening an editor.
    await cell(page, '303').dblclick();
    await expect(
      page.getByText(/is protected — use Unlock columns in the toolbar/),
    ).toBeVisible();
    await expect(page.getByLabel('Edit number')).toHaveCount(0);

    // Explicit unlock, then the same cell edits normally.
    await page.getByRole('button', { name: /Unlock columns/ }).click();
    await cell(page, '303').dblclick();
    await page.getByLabel('Edit number').fill('400');
    await page.getByLabel('Edit number').press('Enter');
    await expect(cell(page, '400')).toBeVisible();
    await page.keyboard.press('Escape');

    // The required text field refuses a blank commit and stays in edit.
    await cell(page, 'Charlie').dblclick();
    const text = page.getByLabel('Edit text');
    await text.fill('');
    await text.press('Enter');
    await expect(page.getByText('This field is required')).toBeVisible();
    // The editor stays open (the cell shows the input, not the value);
    // Escape leaves the original text untouched.
    await page.keyboard.press('Escape');
    await expect(cell(page, 'Charlie')).toBeVisible();
  });

  test('runs a toolbar action from the command palette', async ({ page }) => {
    await importSmoke(page);
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await expect(palette).toBeVisible();
    await expect(palette.getByText('Add row')).toBeVisible();

    await page.getByLabel('Search commands').fill('compact');
    await page.keyboard.press('Enter');
    await expect(palette).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'compact' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Escape also closes without running a command.
    await page.keyboard.press('Control+k');
    await expect(palette).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
  });

  test('shares a row template and previews its match', async ({ page }) => {
    await importSmoke(page);
    await page.getByRole('checkbox', { name: 'Select row' }).first().click();
    await page.getByRole('button', { name: 'Row templates' }).click();
    await page.getByRole('button', { name: /^Shared/ }).click();
    page.once('dialog', (dialog) => void dialog.accept('Shared standard'));
    await page
      .getByRole('button', { name: 'Save selected row as shared' })
      .click();
    await expect(
      page.getByRole('button', { name: /^Shared \(1\)/ }),
    ).toBeVisible();

    // The shared list survives a switch to the table list and back.
    await page.getByRole('button', { name: /^This table/ }).click();
    await page.getByRole('button', { name: /^Shared/ }).click();
    await expect(
      page.getByText('4 matched · 0 omitted').first(),
    ).toBeVisible();
    await page.getByRole('button', { name: /^Shared standard/ }).click();
    await expect(
      page.getByText('Every stored value has a column in this table.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Insert shared row' }).click();
    await expect(
      page.getByText('6 rows · 4 columns imported from CSV'),
    ).toBeVisible();
  });

  test('inserts a row above and adds a template row', async ({ page }) => {
    await importSmoke(page);

    // Save the first row (Alpha / 101 / 3) as a reusable template.
    await page.getByRole('checkbox', { name: 'Select row' }).first().click();
    await expect(page.getByText('1 selected')).toBeVisible();
    await page.getByRole('button', { name: 'Row templates' }).click();
    page.once('dialog', (dialog) => void dialog.accept('Standard row'));
    await page.getByRole('button', { name: 'Save selected row' }).click();
    await page.getByRole('button', { name: 'Close row templates' }).click();

    // Inserting the template appends a prefilled row.
    await page.getByRole('button', { name: 'Row templates' }).click();
    await page.getByRole('button', { name: /^Standard row/ }).click();
    await expect(
      page.getByText('6 rows · 4 columns imported from CSV'),
    ).toBeVisible();
    await expect(
      page.getByRole('gridcell').filter({ hasText: /^Alpha$/ }),
    ).toHaveCount(2);

    // Insert a blank row above the second row (SKU-2).
    await page.getByRole('checkbox', { name: 'Select row' }).nth(1).click();
    await page.getByRole('button', { name: 'Insert above' }).click();
    await expect(
      page.getByText('7 rows · 4 columns imported from CSV'),
    ).toBeVisible();
    await expect(page.getByText('Inserted a blank row above')).toBeVisible();
  });

  test('copies selected rows into another saved table', async ({ page }) => {
    await importSmoke(page);

    // A second table with the same four columns; 303 is now 350.
    const create = await openImport(page);
    await create.locator('input[type="file"]').setInputFiles(UPDATED);
    await expect(
      create.getByRole('button', { name: 'Create table' }),
    ).toBeEnabled();
    await create.getByRole('button', { name: 'Create table' }).click();
    await expect(
      page.getByRole('heading', { name: 'smoke-updated', exact: true }),
    ).toBeVisible();
    await expect(cell(page, '350')).toBeVisible();

    // Send the changed row to the first table.
    await page.getByRole('checkbox', { name: 'Select row' }).nth(2).click();
    await page.getByRole('button', { name: 'Copy to table…' }).click();
    const copy = page.getByRole('dialog', {
      name: 'Copy 1 row to another table',
    });
    await expect(copy).toBeVisible();
    await copy.getByRole('button', { name: /^smoke Add$/ }).click();
    await expect(page.getByText(/Copied 1 row into/)).toBeVisible();
    await expect(page.getByText(/4 columns matched/)).toBeVisible();

    // Reopen the target: it has the extra row, and its own rows are intact.
    await page.getByRole('button', { name: 'Saved tables' }).click();
    const tables = page.getByRole('dialog', { name: 'Saved tables' });
    await tables.getByText('smoke', { exact: true }).click();
    await expect(
      page.getByText('6 rows · 4 columns imported from CSV'),
    ).toBeVisible();
    await expect(cell(page, '350')).toBeVisible();
    await expect(cell(page, '101')).toBeVisible();
  });

  test('downloads CSV and Excel and builds a printable copy', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await importSmoke(page);

    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const menu = page.getByRole('menu', { name: 'Export' });
    await expect(menu.getByText('5 rows')).toBeVisible();

    const [csv] = await Promise.all([
      page.waitForEvent('download'),
      menu.getByRole('menuitem', { name: /Download CSV/ }).click(),
    ]);
    expect(csv.suggestedFilename()).toBe('variant-pricing.csv');

    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const [xlsx] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: /Download Excel/ }).click(),
    ]);
    expect(xlsx.suggestedFilename()).toBe('variant-pricing.xlsx');
    // A real workbook: ZIP magic, not an empty file.
    const file = await xlsx.path();
    expect(file).toBeTruthy();
    const bytes = fs.readFileSync(file as string);
    expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK');
    expect(bytes.length).toBeGreaterThan(1000);

    // The HTML snapshot is one self-contained document: header plus every row,
    // styles inlined, no scripts to run.
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const [snapshot] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: /Download HTML/ }).click(),
    ]);
    expect(snapshot.suggestedFilename()).toBe('variant-pricing.html');
    const snapshotHtml = fs.readFileSync(
      (await snapshot.path()) as string,
      'utf8',
    );
    expect(snapshotHtml.startsWith('<!doctype html>')).toBe(true);
    expect(snapshotHtml).toContain('<style>');
    expect(snapshotHtml).not.toContain('<script');
    expect(snapshotHtml.match(/<tr>/g)).toHaveLength(6);
    expect(snapshotHtml).toContain('Alpha');

    // Copy as table writes both flavours; the success status proves the
    // ClipboardItem was accepted, and the HTML flavour carries the header.
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.getByRole('menuitem', { name: /Copy as table/ }).click();
    await expect(
      page.getByText('Copied 5 rows with headers and formatting.'),
    ).toBeVisible();
    const html = await page.evaluate(async () => {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        if (item.types.includes('text/html')) {
          return (await item.getType('text/html')).text();
        }
      }
      return '';
    });
    expect(html).toContain('<table');
    expect(html).toContain('SKU-1');

    // The printable copy is built on beforeprint from the whole view, and the
    // app chrome is hidden in print media.
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await page.emulateMedia({ media: 'print' });
    const print = page.locator('.dt-print');
    await expect(print.locator('tbody tr')).toHaveCount(5);
    await expect(print).toContainText('Alpha');
    await expect(page.locator('#root')).toBeHidden();

    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(page.locator('.dt-print')).toHaveCount(0);
  });

  test('groups rows, and a search keeps the group it belongs to', async ({
    page,
  }) => {
    await importSmoke(page);

    await page.getByLabel('Group rows by').selectOption({ label: 'name' });
    // The group line shows the value; its row sits under it, open by default.
    await expect(cell(page, 'Alpha')).toBeVisible();
    await expect(cell(page, 'SKU-1')).toBeVisible();

    await page.getByRole('button', { name: 'Collapse all' }).click();
    await expect(cell(page, 'SKU-1')).toHaveCount(0);
    await page.getByRole('button', { name: 'Expand all' }).click();
    await expect(cell(page, 'SKU-1')).toBeVisible();

    // One query for both views: the search keeps the row and its group, and
    // drops the groups with no match.
    await page.getByLabel('Global search').fill('SKU-1');
    await expect(cell(page, 'SKU-1')).toBeVisible();
    await expect(cell(page, 'Bravo')).toHaveCount(0);
    await expect(cell(page, 'SKU-2')).toHaveCount(0);
  });

  test('a duplicated row keeps its note and a deleted row drops it', async ({
    page,
  }) => {
    await importSmoke(page);

    await page.getByRole('checkbox', { name: 'Select row' }).first().click();
    await page.getByRole('button', { name: 'Note', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Row note' });
    await dialog.getByLabel('Row note text').fill('Watch this SKU');
    await dialog.getByRole('button', { name: 'Save note' }).click();
    const badge = page.getByRole('img', { name: /Row note: Watch this SKU/ });
    await expect(badge).toHaveCount(1);

    // The copy carries the note.
    await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
    await expect(badge).toHaveCount(2);

    // Deleting the copy takes its note with it.
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await page.getByRole('checkbox', { name: 'Select row' }).nth(1).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: /^Delete 1 row\?/ }).click();
    await expect(badge).toHaveCount(1);

    // Undo brings the row and its note back.
    await page.keyboard.press('Control+z');
    await expect(badge).toHaveCount(2);
  });

  test('a grouped view counts each row once on every surface', async ({
    page,
  }) => {
    await page.goto('/');
    // The demo promotes one variant into each product row, so an export that
    // expands products a second time both repeats children and drops leads.
    await page.getByLabel('Group rows by').selectOption({ index: 1 });

    const footer = page.locator('[role="row"][aria-label^="Totals for"]');
    const label = (await footer.getAttribute('aria-label')) ?? '';
    const rows = Number(label.match(/Totals for (\d+) filtered/)?.[1]);
    expect(rows).toBeGreaterThan(0);

    // Group lines take page slots, so the range counts data rows only, and its
    // total is the same number the footer aggregates.
    await expect(
      page.getByRole('navigation', { name: 'Table pagination' }),
    ).toContainText(`of ${rows} · page 1 of`);

    // A group line stands for its rows, so it has no checkbox of its own.
    const groupRow = page.locator('[role="row"][aria-level="1"]').first();
    await expect(groupRow.getByRole('checkbox')).toHaveCount(0);

    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const menu = page.getByRole('menu', { name: 'Export' });
    await expect(menu.getByText(`${rows} rows`, { exact: true })).toBeVisible();
    const [csv] = await Promise.all([
      page.waitForEvent('download'),
      menu.getByRole('menuitem', { name: /Download CSV/ }).click(),
    ]);
    const csvText = fs.readFileSync((await csv.path()) as string, 'utf8');
    expect(
      csvText.split('\n').filter((line) => line.trim() !== ''),
    ).toHaveLength(rows + 1);

    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await expect(page.locator('.dt-print tbody tr')).toHaveCount(rows);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

    // Adjustments with nothing selected cover the same rows.
    await page.getByRole('button', { name: 'Adjust', exact: true }).click();
    await expect(
      page.getByRole('button', { name: `Apply to ${rows} rows` }),
    ).toBeVisible();
  });
});
