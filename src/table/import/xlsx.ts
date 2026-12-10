/**
 * Minimal, dependency-free .xlsx reader: unzips the workbook in the browser
 * (DecompressionStream) and reads the first choice of sheet into a matrix.
 * Covers xlsx files written by Excel, LibreOffice, Numbers and Google Sheets
 * exports: shared strings, inline strings, numeric/text cells, sparse rows.
 * Legacy binary .xls and formula recalculation are out of scope.
 */

export interface WorkbookSheet {
  name: string;
  matrix: string[][];
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  offset: number;
}

interface SheetRef {
  name: string;
  relId: string;
}

function dataView(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** Reads the ZIP central directory (enough for small workbook files). */
function readZipDirectory(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = dataView(bytes);
  let eocd = -1;
  const stop = Math.max(0, bytes.length - 22 - 0xffff);
  for (let index = bytes.length - 22; index >= stop; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw new Error('That file is not a valid .xlsx workbook.');

  const count = view.getUint16(eocd + 10, true);
  let pointer = view.getUint32(eocd + 16, true);
  const entries = new Map<string, ZipEntry>();
  const decoder = new TextDecoder();

  for (let index = 0; index < count; index += 1) {
    if (pointer + 46 > bytes.length) break;
    if (view.getUint32(pointer, true) !== 0x02014b50) break;
    const method = view.getUint16(pointer + 10, true);
    const compressedSize = view.getUint32(pointer + 20, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const offset = view.getUint32(pointer + 42, true);
    const name = decoder.decode(
      bytes.subarray(pointer + 46, pointer + 46 + nameLength),
    );
    entries.set(name, { name, method, compressedSize, offset });
    pointer += 46 + nameLength + extraLength + commentLength;
  }

  if (entries.size === 0) {
    throw new Error('That workbook has no readable parts.');
  }
  return entries;
}

async function readZipText(
  bytes: Uint8Array,
  entry: ZipEntry,
): Promise<string> {
  const view = dataView(bytes);
  if (view.getUint32(entry.offset, true) !== 0x04034b50) {
    throw new Error('That workbook has a damaged file entry.');
  }
  const nameLength = view.getUint16(entry.offset + 26, true);
  const extraLength = view.getUint16(entry.offset + 28, true);
  const start = entry.offset + 30 + nameLength + extraLength;
  const data = bytes.subarray(start, start + entry.compressedSize);

  if (entry.method === 0) return new TextDecoder().decode(data);
  if (entry.method !== 8) {
    throw new Error('That workbook uses an unsupported compression method.');
  }
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot decompress .xlsx files.');
  }
  const source = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(data as unknown as BufferSource);
      controller.close();
    },
  });
  const stream = source.pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

/** Decodes the XML entities that appear in shared strings and sheet cells. */
export function decodeXml(text: string): string {
  return text.replace(
    /&(?:amp|lt|gt|quot|apos|#x[0-9a-fA-F]+|#\d+);/g,
    (entity) => {
      if (entity === '&amp;') return '&';
      if (entity === '&lt;') return '<';
      if (entity === '&gt;') return '>';
      if (entity === '&quot;') return '"';
      if (entity === '&apos;') return "'";
      const hex = /^&#x([0-9a-fA-F]+);$/.exec(entity);
      if (hex) return String.fromCodePoint(Number.parseInt(hex[1], 16));
      const decimal = /^&#(\d+);$/.exec(entity);
      return decimal
        ? String.fromCodePoint(Number.parseInt(decimal[1], 10))
        : entity;
    },
  );
}

/** `B12` → 1. Ignores the row number. */
export function columnIndex(reference: string): number {
  const letters = /^([A-Z]+)/.exec(reference.toUpperCase());
  if (!letters) return 0;
  let index = 0;
  for (const letter of letters[1]) {
    index = index * 26 + (letter.charCodeAt(0) - 64);
  }
  return index - 1;
}

function attr(source: string, name: string): string | undefined {
  const match = new RegExp(`${name}="([^"]*)"`).exec(source);
  return match ? decodeXml(match[1]) : undefined;
}

/** `<sheet name="Prices" r:id="rId1"/>` entries, in workbook order. */
export function parseSheetList(xml: string): SheetRef[] {
  const sheets: SheetRef[] = [];
  const pattern = /<sheet\b([^>]*?)\/?>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml))) {
    const name = attr(match[1], 'name');
    const relId = attr(match[1], 'r:id');
    if (name && relId) sheets.push({ name, relId });
  }
  return sheets;
}

/** `Id → Target` pairs from xl/_rels/workbook.xml.rels. */
export function parseRelationships(xml: string): Map<string, string> {
  const rels = new Map<string, string>();
  const pattern = /<Relationship\b([^>]*?)\/?>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml))) {
    const id = attr(match[1], 'Id');
    const target = attr(match[1], 'Target');
    if (id && target) rels.set(id, target);
  }
  return rels;
}

/** Shared-string table: one entry per `<si>`, rich runs concatenated. */
export function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const pattern = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml))) {
    const body = match[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    const text: string[] = [];
    const runs = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let run: RegExpExecArray | null;
    while ((run = runs.exec(body))) {
      text.push(decodeXml(run[1]));
    }
    strings.push(text.join(''));
  }
  return strings;
}

/** Cells of one worksheet as a padded matrix, without trailing blank rows. */
export function parseSheetRows(
  xml: string,
  shared: string[] = [],
): string[][] {
  const matrix: string[][] = [];
  const rowPattern = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowPattern.exec(xml))) {
    const cells: string[] = [];
    const cellPattern = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellPattern.exec(rowMatch[1]))) {
      const attributes = cellMatch[1];
      const body = cellMatch[2] ?? '';
      const reference = attr(attributes, 'r');
      const type = attr(attributes, 't');
      const index = reference ? columnIndex(reference) : cells.length;

      let value = '';
      if (type === 'inlineStr') {
        const inline = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        const parts: string[] = [];
        let part: RegExpExecArray | null;
        while ((part = inline.exec(body))) parts.push(decodeXml(part[1]));
        value = parts.join('');
      } else {
        const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
        value =
          type === 's'
            ? (shared[Number(raw)] ?? '')
            : decodeXml(raw.replace(/<[^>]+>/g, ''));
      }

      while (cells.length < index) cells.push('');
      cells[index] = value;
    }

    matrix.push(cells);
  }

  while (matrix.length > 0) {
    const last = matrix[matrix.length - 1];
    if (last.some((cell) => cell.trim() !== '')) break;
    matrix.pop();
  }
  return matrix;
}

function resolveTarget(target: string): string {
  const clean = target.replace(/^\/+/, '');
  return clean.startsWith('xl/') ? clean : `xl/${clean}`;
}

/** Reads every sheet of an .xlsx file into a string matrix. */
export async function readWorkbook(file: File): Promise<WorkbookSheet[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = readZipDirectory(bytes);

  const workbookEntry = entries.get('xl/workbook.xml');
  if (!workbookEntry) throw new Error('That workbook has no sheet list.');
  const workbook = await readZipText(bytes, workbookEntry);

  const relsEntry = entries.get('xl/_rels/workbook.xml.rels');
  const rels = relsEntry
    ? parseRelationships(await readZipText(bytes, relsEntry))
    : new Map<string, string>();

  const sharedEntry = entries.get('xl/sharedStrings.xml');
  const shared = sharedEntry
    ? parseSharedStrings(await readZipText(bytes, sharedEntry))
    : [];

  const sheets: WorkbookSheet[] = [];
  for (const sheet of parseSheetList(workbook)) {
    const target = rels.get(sheet.relId);
    if (!target) continue;
    const entry = entries.get(resolveTarget(target));
    if (!entry) continue;
    const matrix = parseSheetRows(await readZipText(bytes, entry), shared);
    if (matrix.length > 0) sheets.push({ name: sheet.name, matrix });
  }

  if (sheets.length === 0) {
    throw new Error('That workbook has no readable sheets.');
  }
  return sheets;
}
