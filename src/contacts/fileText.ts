// Imports take Excel files as well as CSV (George, 2026-11-30). An Excel file's first sheet is turned into
// tab-separated text, so every import (contacts, library, Needs Number) reads it exactly like a pasted list.

type Cell = string | number | boolean | Date | null | undefined;

const cellText = (v: Cell): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : `${v.getUTCMonth() + 1}/${v.getUTCDate()}/${v.getUTCFullYear()}`;
  return String(v).replace(/[\t\r\n]+/g, ' ').trim();
};

/** Sheet rows as tab-separated lines (blank rows at the end dropped). Pure, tested in test/fileText.test.ts. */
export function rowsToTsv(rows: Cell[][]): string {
  const lines = rows.map(r => r.map(cellText).join('\t'));
  while (lines.length && !lines[lines.length - 1].replace(/\t/g, '').trim()) lines.pop();
  return lines.join('\n');
}

export const isExcel = (name: string) => /\.(xlsx|xlsm)$/i.test(name);

/** The file's contents as text: CSV, TSV and text files as they are; Excel's first sheet as tab-separated rows. */
export async function readTableFile(f: File): Promise<string> {
  if (/\.xls$/i.test(f.name)) throw new Error('That\'s an old Excel file (.xls). Open it in Excel and save it as .xlsx or CSV, then import that.');
  if (!isExcel(f.name)) return await f.text();
  const { readSheet } = await import('read-excel-file/browser');
  return rowsToTsv(await readSheet(f) as Cell[][]);
}

export const TABLE_FILES = '.csv,.tsv,.txt,.xlsx,.xlsm,.xls,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
