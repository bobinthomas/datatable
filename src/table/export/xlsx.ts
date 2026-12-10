import { currencySymbol } from '../format';
import type { ColumnConfig, TableRow } from '../types';
import {
  exportCell,
  exportColumns,
  type CellValueGetter,
  type ExportCell,
} from './cells';
import { downloadBlob } from './download';

/**
 * Minimal, dependency-free .xlsx writer.
 *
 * A workbook is a ZIP of XML parts. Entries are stored (method 0) rather than
 * deflated: the file is larger than an Excel-saved one, but writing it needs no
 * library, no async stream and no platform support, and every reader that
 * matters (Excel, Numbers, LibreOffice, Google Sheets, our own importer) accepts
 * stored entries. Numbers are written as numbers with a number format applied,
 * so a currency column stays a currency column after the download.
 */

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PACKAGE =
  'http://schemas.openxmlformats.org/package/2006/relationships';

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number): string {
  let name = '';
  let rest = index;
  while (rest >= 0) {
    name = String.fromCharCode(65 + (rest % 26)) + name;
    rest = Math.floor(rest / 26) - 1;
  }
  return name;
}

/** `[ ] : * ? / \` are illegal in a sheet name; Excel caps it at 31 chars. */
function sheetName(name: string): string {
  const clean = name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31);
  return clean === '' ? 'Sheet1' : clean;
}

/** An Excel number format for a cell, or null to leave the cell general. */
function numberFormatCode(
  format: string | undefined,
  decimals: number | undefined,
  currency?: string,
  locale?: string,
): string | null {
  if (format === 'currency') {
    // The same label the grid shows, so a workbook says RF where the table does.
    const symbol = currencySymbol({ currency, locale }).replace(/"/g, '""');
    return `"${symbol}"#,##0${decimals ? `.${'0'.repeat(decimals)}` : ''}`;
  }
  if (format === 'percent') {
    // The grid — and the CSV export — store percentage points (32.5 is 32.50%),
    // so the cell keeps that number and the format only appends a literal %.
    // Excel's own `%` code multiplies the value by 100 and shows 3250.00%.
    return `0${decimals ? `.${'0'.repeat(decimals)}` : ''}"%"`;
  }
  if (format === 'number' && decimals) {
    return `#,##0.${'0'.repeat(decimals)}`;
  }
  return null;
}

/** Styles are discovered while the rows are written, then emitted once. */
class StyleSheet {
  /** Format code → numFmtId, in first-seen order (ids start after the builtins). */
  private readonly formats = new Map<string, number>();
  /** Format code → cellXfs index. */
  private readonly styleByCode = new Map<string, number>();
  private readonly xfs: string[] = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    // 1: the header row, bold over a thin rule.
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>',
  ];

  /** Cell style index for a number format, or null for the default style. */
  styleFor(
    format: string | undefined,
    decimals: number | undefined,
    currency?: string,
    locale?: string,
  ): number | null {
    const code = numberFormatCode(format, decimals, currency, locale);
    if (!code) return null;

    const existing = this.styleByCode.get(code);
    if (existing != null) return existing;

    let id = this.formats.get(code);
    if (id == null) {
      id = 164 + this.formats.size;
      this.formats.set(code, id);
    }

    const index = this.xfs.length;
    this.xfs.push(
      `<xf numFmtId="${id}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`,
    );
    this.styleByCode.set(code, index);
    return index;
  }

  toXml(): string {
    const numFmts = [...this.formats.entries()].map(
      ([code, id]) => `<numFmt numFmtId="${id}" formatCode="${xmlEscape(code)}"/>`,
    );
    return [
      XML_HEADER,
      `<styleSheet xmlns="${NS_MAIN}">`,
      numFmts.length > 0
        ? `<numFmts count="${numFmts.length}">${numFmts.join('')}</numFmts>`
        : '',
      '<fonts count="2">',
      '<font><sz val="10"/><name val="Calibri"/><family val="2"/></font>',
      '<font><b/><sz val="10"/><name val="Calibri"/><family val="2"/></font>',
      '</fonts>',
      // Excel expects both of the first two fills to exist.
      '<fills count="2">',
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
      '</fills>',
      '<borders count="2">',
      '<border><left/><right/><top/><bottom/><diagonal/></border>',
      '<border><left/><right/><top/>',
      '<bottom style="thin"><color rgb="FFCBD5E1"/></bottom>',
      '<diagonal/></border>',
      '</borders>',
      '<cellStyleXfs count="1">',
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>',
      '</cellStyleXfs>',
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>`,
      '<cellStyles count="1">',
      '<cellStyle name="Normal" xfId="0" builtinId="0"/>',
      '</cellStyles>',
      '</styleSheet>',
    ].join('');
  }
}

function cellXml(
  reference: string,
  cell: ExportCell,
  style: number | null,
): string {
  const styleAttr = style == null ? '' : ` s="${style}"`;
  if (cell.numeric != null) {
    return `<c r="${reference}"${styleAttr}><v>${cell.numeric}</v></c>`;
  }
  if (cell.text === '') return '';
  // Inline strings keep text that looks numeric (SKUs, zip codes) as text.
  return `<c r="${reference}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(cell.text)}</t></is></c>`;
}

/**
 * One worksheet: a bold header row, one row per export row, frozen header,
 * per-column widths and an autofilter over the used range.
 */
function worksheet(
  columns: ColumnConfig[],
  rows: TableRow[],
  getValue: CellValueGetter,
): { xml: string; styles: string } {
  const styles = new StyleSheet();
  const header = `<row r="1" ht="18" customHeight="1">${columns
    .map(
      (config, index) =>
        `<c r="${columnName(index)}1" s="1" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(
          config.label || config.id,
        )}</t></is></c>`,
    )
    .join('')}</row>`;

  const body = rows.map((row, rowIndex) => {
    const rowNumber = rowIndex + 2;
    const cells = columns
      .map((config, columnIndex) => {
        const cell = exportCell(
          config,
          getValue(row.id, config.id, row.values[config.key]),
        );
        return cellXml(
          `${columnName(columnIndex)}${rowNumber}`,
          cell,
          styles.styleFor(
            cell.numberFormat,
            cell.decimals,
            cell.currency,
            cell.locale,
          ),
        );
      })
      .join('');
    return `<row r="${rowNumber}">${cells}</row>`;
  });

  const lastRow = Math.max(rows.length + 1, 1);
  const lastColumn = columnName(Math.max(columns.length - 1, 0));
  const range = `A1:${lastColumn}${lastRow}`;

  const cols =
    columns.length === 0
      ? ''
      : `<cols>${columns
          .map(
            (config, index) =>
              `<col min="${index + 1}" max="${index + 1}" width="${Math.max(
                8,
                Math.round((config.width || 100) / 7),
              )}" customWidth="1"/>`,
          )
          .join('')}</cols>`;

  const xml = [
    XML_HEADER,
    `<worksheet xmlns="${NS_MAIN}">`,
    `<dimension ref="${range}"/>`,
    '<sheetViews><sheetView workbookViewId="0">',
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>',
    '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/>',
    '</sheetView></sheetViews>',
    '<sheetFormatPr defaultRowHeight="15"/>',
    cols,
    `<sheetData>${header}${body.join('')}</sheetData>`,
    `<autoFilter ref="${range}"/>`,
    '</worksheet>',
  ].join('');

  return { xml, styles: styles.toXml() };
}

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }
      crcTable[index] = value >>> 0;
    }
  }
  const table = crcTable;
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = table[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntryInput {
  name: string;
  bytes: Uint8Array;
}

/** A ZIP archive of stored (uncompressed) entries. */
export function zipStore(files: ZipEntryInput[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.bytes);

    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true); // names are UTF-8
    localView.setUint16(8, 0, true); // stored
    localView.setUint16(10, 0, true); // time
    localView.setUint16(12, 0x0021, true); // 1980-01-01
    localView.setUint32(14, crc, true);
    localView.setUint32(18, file.bytes.length, true);
    localView.setUint32(22, file.bytes.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    local.set(name, 30);

    const entry = new Uint8Array(46 + name.length);
    const entryView = new DataView(entry.buffer);
    entryView.setUint32(0, 0x02014b50, true);
    entryView.setUint16(4, 20, true); // made by
    entryView.setUint16(6, 20, true); // needed
    entryView.setUint16(8, 0x0800, true);
    entryView.setUint16(10, 0, true);
    entryView.setUint16(12, 0, true);
    entryView.setUint16(14, 0x0021, true);
    entryView.setUint32(16, crc, true);
    entryView.setUint32(20, file.bytes.length, true);
    entryView.setUint32(24, file.bytes.length, true);
    entryView.setUint16(28, name.length, true);
    entryView.setUint16(30, 0, true);
    entryView.setUint16(32, 0, true);
    entryView.setUint16(34, 0, true);
    entryView.setUint16(36, 0, true);
    entryView.setUint32(38, 0, true);
    entryView.setUint32(42, offset, true);
    entry.set(name, 46);

    chunks.push(local, file.bytes);
    directory.push(entry);
    offset += local.length + file.bytes.length;
  }

  const directorySize = directory.reduce((total, part) => total + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, directorySize, true);
  endView.setUint32(16, offset, true);

  const total =
    chunks.reduce((size, part) => size + part.length, 0) +
    directorySize +
    end.length;
  const archive = new Uint8Array(total);
  let pointer = 0;
  for (const part of [...chunks, ...directory, end]) {
    archive.set(part, pointer);
    pointer += part.length;
  }
  return archive;
}

/**
 * Builds a one-sheet workbook from the exportable columns. `getValue` reads the
 * current values, edits included, exactly as the CSV export does.
 */
export function buildXlsx(
  configs: ColumnConfig[],
  rows: TableRow[],
  getValue: CellValueGetter,
  name = 'Variants',
): Uint8Array<ArrayBuffer> {
  const columns = exportColumns(configs);
  const sheet = worksheet(columns, rows, getValue);
  const encoder = new TextEncoder();

  const contentTypes = [
    XML_HEADER,
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '</Types>',
  ].join('');

  const rootRels = [
    XML_HEADER,
    `<Relationships xmlns="${NS_PACKAGE}">`,
    `<Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/>`,
    '</Relationships>',
  ].join('');

  const workbook = [
    XML_HEADER,
    `<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">`,
    `<sheets><sheet name="${xmlEscape(sheetName(name))}" sheetId="1" r:id="rId1"/></sheets>`,
    '</workbook>',
  ].join('');

  const workbookRels = [
    XML_HEADER,
    `<Relationships xmlns="${NS_PACKAGE}">`,
    `<Relationship Id="rId1" Type="${NS_REL}/worksheet" Target="worksheets/sheet1.xml"/>`,
    `<Relationship Id="rId2" Type="${NS_REL}/styles" Target="styles.xml"/>`,
    '</Relationships>',
  ].join('');

  return zipStore([
    { name: '[Content_Types].xml', bytes: encoder.encode(contentTypes) },
    { name: '_rels/.rels', bytes: encoder.encode(rootRels) },
    { name: 'xl/workbook.xml', bytes: encoder.encode(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', bytes: encoder.encode(workbookRels) },
    { name: 'xl/styles.xml', bytes: encoder.encode(sheet.styles) },
    { name: 'xl/worksheets/sheet1.xml', bytes: encoder.encode(sheet.xml) },
  ]);
}

/** Builds the workbook and hands it to the browser as a download. */
export function downloadXlsx(
  filename: string,
  configs: ColumnConfig[],
  rows: TableRow[],
  getValue: CellValueGetter,
): void {
  downloadBlob(
    filename,
    new Blob([buildXlsx(configs, rows, getValue)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
}
