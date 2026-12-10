import { describe, expect, it } from 'vitest';
import {
  columnIndex,
  decodeXml,
  parseRelationships,
  parseSharedStrings,
  parseSheetList,
  parseSheetRows,
  readWorkbook,
} from './xlsx';

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Builds a stored (uncompressed) ZIP, enough to exercise the reader. */
function makeZip(files: Record<string, string>): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  const entries = Object.entries(files);
  let offset = 0;

  for (const [name, content] of entries) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);

    const local = new Uint8Array(30);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, nameBytes.length, true);
    locals.push(local, nameBytes, data);

    const central = new Uint8Array(46);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    centrals.push(central, nameBytes);

    offset += local.length + nameBytes.length + data.length;
  }

  const directory = concat(centrals);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, directory.length, true);
  endView.setUint32(16, offset, true);

  return concat([...locals, directory, end]);
}

describe('xlsx helpers', () => {
  it('TC-XLSX-01 converts cell references to zero-based columns', () => {
    expect(columnIndex('A1')).toBe(0);
    expect(columnIndex('B12')).toBe(1);
    expect(columnIndex('Z9')).toBe(25);
    expect(columnIndex('AA3')).toBe(26);
    expect(columnIndex('AB100')).toBe(27);
  });

  it('TC-XLSX-02 decodes the XML entities Excel writes', () => {
    expect(decodeXml('Tom &amp; Co &lt;A&gt; &quot;x&quot; &#65; &#x42;')).toBe(
      'Tom & Co <A> "x" A B',
    );
  });

  it('TC-XLSX-03 reads shared strings including rich runs', () => {
    const xml = `<sst>
      <si><t>Plain</t></si>
      <si><r><t>Rich </t></r><r><t>text</t></r></si>
      <si><t>Fish &amp; Chips</t><rPh><t>ignored</t></rPh></si>
    </sst>`;
    expect(parseSharedStrings(xml)).toEqual([
      'Plain',
      'Rich text',
      'Fish & Chips',
    ]);
  });

  it('TC-XLSX-04 reads sparse sheet rows, shared/inline strings and numbers', () => {
    const sheet = `<worksheet><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
      <row r="2"><c r="A2"><v>42</v></c><c r="B2" t="inlineStr"><is><t>Hi</t></is></c></row>
      <row r="3"><c r="A3" t="s"><v>0</v></c></row>
      <row r="4"/>
    </sheetData></worksheet>`;

    expect(parseSheetRows(sheet, ['SKU', 'Price'])).toEqual([
      ['SKU', '', 'Price'],
      ['42', 'Hi'],
      ['SKU'],
    ]);
  });

  it('TC-XLSX-06 reads a stored workbook end to end', async () => {
    const bytes = makeZip({
      'xl/workbook.xml': `<workbook><sheets>
        <sheet name="Prices" sheetId="1" r:id="rId1"/>
      </sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `<Relationships>
        <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
      </Relationships>`,
      'xl/sharedStrings.xml': `<sst>
        <si><t>SKU</t></si><si><t>Price</t></si><si><t>A1</t></si>
      </sst>`,
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
        <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>4.5</v></c></row>
        <row r="3"><c r="A3" t="inlineStr"><is><t>Widget</t></is></c><c r="B3"><v>12</v></c></row>
      </sheetData></worksheet>`,
    });

    const file = {
      arrayBuffer: async () => bytes.buffer as ArrayBuffer,
    } as unknown as File;

    const sheets = await readWorkbook(file);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].name).toBe('Prices');
    expect(sheets[0].matrix).toEqual([
      ['SKU', 'Price'],
      ['A1', '4.5'],
      ['Widget', '12'],
    ]);
  });

  it('TC-XLSX-05 lists sheets and their relationship targets', () => {
    const workbook = `<workbook><sheets>
      <sheet name="Prices" sheetId="1" r:id="rId1"/>
      <sheet name="Notes &amp; more" sheetId="2" r:id="rId2"/>
    </sheets></workbook>`;
    expect(parseSheetList(workbook)).toEqual([
      { name: 'Prices', relId: 'rId1' },
      { name: 'Notes & more', relId: 'rId2' },
    ]);

    const rels = `<Relationships>
      <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/>
    </Relationships>`;
    expect(parseRelationships(rels).get('rId2')).toBe(
      '/xl/worksheets/sheet2.xml',
    );
  });
});
