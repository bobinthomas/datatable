import { beforeEach, describe, expect, it } from 'vitest';
import {
  addScenarioPreset,
  clearScenarioPresets,
  loadScenarioPresets,
  removeScenarioPreset,
  saveScenarioPresets,
  SCENARIO_PRESET_CAP,
  type ScenarioPreset,
} from './scenarioPresets';

function preset(id: string, name = id): ScenarioPreset {
  return {
    id,
    name,
    targets: [{ columnId: 'price', op: 'pct', value: -8 }],
    createdAt: 1,
  };
}

describe('scenario presets', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('TC-SCP-01 adds a trimmed preset at the front', () => {
    const presets = addScenarioPreset(
      [],
      '  Weekend cut  ',
      [{ columnId: 'price', op: 'pct', value: -8 }],
      { id: 'scn_1', createdAt: 5 },
    );
    expect(presets).toEqual([
      {
        id: 'scn_1',
        name: 'Weekend cut',
        targets: [{ columnId: 'price', op: 'pct', value: -8 }],
        createdAt: 5,
      },
    ]);
  });

  it('TC-SCP-02 refuses a blank name or no targets', () => {
    expect(addScenarioPreset([], '   ', [{ columnId: 'p', op: 'pct', value: 1 }]))
      .toEqual([]);
    expect(addScenarioPreset([], 'Empty', [])).toEqual([]);
  });

  it('TC-SCP-03 replaces a preset with the same name and keeps its id', () => {
    const first = [preset('scn_1', 'Weekend cut')];
    const next = addScenarioPreset(
      first,
      'weekend CUT',
      [{ columnId: 'cost', op: 'pct', value: -2 }],
      { id: 'ignored' },
    );
    expect(next).toHaveLength(1);
    expect(next[0].id).toBe('scn_1');
    expect(next[0].targets).toEqual([
      { columnId: 'cost', op: 'pct', value: -2 },
    ]);
  });

  it('TC-SCP-04 keeps only the newest presets once the cap is reached', () => {
    let presets: ScenarioPreset[] = [];
    for (let index = 1; index <= SCENARIO_PRESET_CAP + 2; index += 1) {
      presets = addScenarioPreset(
        presets,
        `Scenario ${index}`,
        [{ columnId: 'price', op: 'pct', value: index }],
        { id: `scn_${index}` },
      );
    }
    expect(presets).toHaveLength(SCENARIO_PRESET_CAP);
    expect(presets[0].id).toBe(`scn_${SCENARIO_PRESET_CAP + 2}`);
    expect(presets.some((entry) => entry.id === 'scn_1')).toBe(false);
  });

  it('TC-SCP-05 round-trips per table and drops malformed payloads', () => {
    saveScenarioPresets([preset('a', 'Alpha')], 'table-a');
    saveScenarioPresets([preset('b', 'Beta')], 'table-b');
    expect(loadScenarioPresets('table-a').map((entry) => entry.name)).toEqual([
      'Alpha',
    ]);
    expect(loadScenarioPresets('table-b').map((entry) => entry.name)).toEqual([
      'Beta',
    ]);

    window.localStorage.setItem(
      'variant-pricing-table.scenario-presets.v1:bad',
      JSON.stringify({
        version: 1,
        presets: [
          { id: 'x', name: 'No targets', targets: [] },
          {
            id: 'ok',
            name: ' Kept ',
            targets: [
              { columnId: 'price', op: 'pct', value: -8 },
              { columnId: 'cost', op: 'nope', value: 1 },
            ],
          },
          { id: 'v2', name: 'Bad version' },
        ],
      }),
    );
    expect(loadScenarioPresets('bad')).toEqual([
      {
        id: 'ok',
        name: 'Kept',
        targets: [{ columnId: 'price', op: 'pct', value: -8 }],
        createdAt: 0,
      },
    ]);

    clearScenarioPresets('table-a');
    expect(loadScenarioPresets('table-a')).toEqual([]);
    expect(loadScenarioPresets('table-b')).toHaveLength(1);
  });

  it('TC-SCP-06 removes one preset by id', () => {
    const presets = [preset('a'), preset('b')];
    expect(removeScenarioPreset(presets, 'a').map((entry) => entry.id)).toEqual([
      'b',
    ]);
    expect(removeScenarioPreset(presets, 'missing')).toBe(presets);
  });
});
