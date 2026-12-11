import { beforeEach, describe, expect, it } from 'vitest';
import {
  addRowTemplate,
  clearRowTemplates,
  clearSharedRowTemplates,
  loadRowTemplates,
  loadSharedRowTemplates,
  removeRowTemplate,
  saveRowTemplates,
  saveSharedRowTemplates,
  ROW_TEMPLATE_CAP,
  type RowTemplate,
} from './rowTemplates';

function template(id: string, name = id): RowTemplate {
  return { id, name, values: { sku: id }, createdAt: 1 };
}

describe('row templates', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('TC-TPL-01 adds a trimmed template at the front', () => {
    const templates = addRowTemplate([], '  Weekly  ', { sku: 'A-1' }, {
      id: 'tpl_1',
      createdAt: 5,
    });
    expect(templates).toEqual([
      { id: 'tpl_1', name: 'Weekly', values: { sku: 'A-1' }, createdAt: 5 },
    ]);
    expect(addRowTemplate(templates, 'Other', {}, { id: 'tpl_2' })[0].id).toBe(
      'tpl_2',
    );
  });

  it('TC-TPL-02 refuses a blank name and an id that already exists', () => {
    const existing = [template('tpl_1')];
    expect(addRowTemplate(existing, '   ', {})).toBe(existing);
    expect(addRowTemplate(existing, 'Copy', {}, { id: 'tpl_1' })).toBe(existing);
  });

  it('TC-TPL-03 keeps only the newest templates once the cap is reached', () => {
    let templates: RowTemplate[] = [];
    for (let index = 1; index <= ROW_TEMPLATE_CAP + 2; index += 1) {
      templates = addRowTemplate(templates, `T${index}`, {}, {
        id: `tpl_${index}`,
      });
    }
    expect(templates).toHaveLength(ROW_TEMPLATE_CAP);
    expect(templates[0].id).toBe(`tpl_${ROW_TEMPLATE_CAP + 2}`);
    expect(templates.some((entry) => entry.id === 'tpl_1')).toBe(false);
  });

  it('TC-TPL-04 round-trips through storage, per table', () => {
    saveRowTemplates([template('a', 'Alpha')], 'table-a');
    saveRowTemplates([template('b', 'Beta')], 'table-b');
    expect(loadRowTemplates('table-a').map((entry) => entry.name)).toEqual([
      'Alpha',
    ]);
    expect(loadRowTemplates('table-b').map((entry) => entry.name)).toEqual([
      'Beta',
    ]);
    expect(loadRowTemplates()).toEqual([]);

    clearRowTemplates('table-a');
    expect(loadRowTemplates('table-a')).toEqual([]);
    expect(loadRowTemplates('table-b')).toHaveLength(1);
  });

  it('TC-TPL-05 drops malformed payloads and unsafe values', () => {
    expect(loadRowTemplates('bad')).toEqual([]);
    window.localStorage.setItem(
      'variant-pricing-table.row-templates.v1:bad',
      '{not json',
    );
    expect(loadRowTemplates('bad')).toEqual([]);

    window.localStorage.setItem(
      'variant-pricing-table.row-templates.v1:bad',
      JSON.stringify({
        version: 2,
        templates: [template('ignored')],
      }),
    );
    expect(loadRowTemplates('bad')).toEqual([]);

    window.localStorage.setItem(
      'variant-pricing-table.row-templates.v1:bad',
      JSON.stringify({
        version: 1,
        templates: [
          { id: '', name: 'No id', values: {} },
          { id: 'ok', name: '  Kept  ', values: { sku: 'A-1', deep: { x: 1 } } },
          'not a template',
        ],
      }),
    );
    expect(loadRowTemplates('bad')).toEqual([
      { id: 'ok', name: 'Kept', values: { sku: 'A-1' }, createdAt: 0 },
    ]);
  });

  it('TC-TPL-06 removes one template by id', () => {
    const templates = [template('a'), template('b')];
    expect(removeRowTemplate(templates, 'a').map((entry) => entry.id)).toEqual([
      'b',
    ]);
    expect(removeRowTemplate(templates, 'missing')).toBe(templates);
  });

  it('TC-TPL-07 keeps shared templates apart from every table', () => {
    saveRowTemplates([template('a', 'Alpha')], 'table-a');
    saveSharedRowTemplates([template('s', 'Standard')]);

    expect(loadSharedRowTemplates().map((entry) => entry.name)).toEqual([
      'Standard',
    ]);
    expect(loadRowTemplates('table-a').map((entry) => entry.name)).toEqual([
      'Alpha',
    ]);
    expect(loadRowTemplates('table-b')).toEqual([]);

    clearRowTemplates('table-a');
    expect(loadSharedRowTemplates()).toHaveLength(1);
    clearSharedRowTemplates();
    expect(loadSharedRowTemplates()).toEqual([]);
  });

  it('TC-TPL-08 drops a malformed shared payload', () => {
    window.localStorage.setItem(
      'variant-pricing-table.row-templates.shared.v1',
      JSON.stringify({ version: 1, templates: [{ id: '', name: '', values: {} }] }),
    );
    expect(loadSharedRowTemplates()).toEqual([]);
  });
});
