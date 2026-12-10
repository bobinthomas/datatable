/** Trigger a browser download for a generated file. */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/** Trigger a browser download for the generated CSV. */
export function downloadCsv(filename: string, csv: string): void {
  // BOM keeps Excel happy with UTF-8 content.
  downloadBlob(
    filename,
    new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }),
  );
}
