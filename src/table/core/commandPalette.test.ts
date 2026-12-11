import { describe, expect, it, vi } from 'vitest';
import { filterCommands, type Command } from './commandPalette';

function command(id: string, label: string, keywords?: string): Command {
  return { id, label, keywords, run: vi.fn() };
}

const COMMANDS: Command[] = [
  command('add', 'Add row'),
  command('import', 'Import CSV', 'spreadsheet file'),
  command('export', 'Export CSV', 'download spreadsheet'),
  command('undo', 'Undo', 'history back'),
  command('redo', 'Redo', 'history forward'),
];

const labels = (query: string) =>
  filterCommands(COMMANDS, query).map((entry) => entry.label);

describe('command palette search', () => {
  it('TC-CMD-01 returns every command for an empty query', () => {
    expect(filterCommands(COMMANDS, '   ')).toEqual(COMMANDS);
  });

  it('TC-CMD-02 matches a label word and the keywords', () => {
    expect(labels('add')).toEqual(['Add row']);
    expect(labels('spreadsheet')).toEqual(['Import CSV', 'Export CSV']);
  });

  it('TC-CMD-03 requires every word of the query', () => {
    expect(labels('export spreadsheet')).toEqual(['Export CSV']);
    expect(labels('export history')).toEqual([]);
  });

  it('TC-CMD-04 ranks a label start above a keyword match', () => {
    expect(labels('undo')).toEqual(['Undo']);
    expect(labels('history')).toEqual(['Undo', 'Redo']);
  });

  it('TC-CMD-05 keeps a disabled command visible', () => {
    const disabled = { ...COMMANDS[0], enabled: false };
    expect(filterCommands([disabled], 'add')).toEqual([disabled]);
  });
});
