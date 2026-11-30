// Excel imports (George, 2026-11-30). Made-up contacts.
import { describe, expect, it } from 'vitest';
import { isExcel, rowsToTsv } from '../src/contacts/fileText';
import { parseTable } from '../src/contacts/csv';

describe('Excel import', () => {
  it('turns sheet rows into the same table a CSV gives', () => {
    const tsv = rowsToTsv([['First', 'Last', 'Phone', 'Added'], ['Avery', 'Calloway', 2145550101, new Date(Date.UTC(2026, 10, 3))], ['Jo, Jr', null, '615-555-0100', null], [null, null, null, null]]);
    expect(parseTable(tsv)).toEqual([['First', 'Last', 'Phone', 'Added'], ['Avery', 'Calloway', '2145550101', '11/3/2026'], ['Jo, Jr', '', '615-555-0100', '']]);
  });
  it('keeps tabs and line breaks inside a cell from splitting it', () => {
    expect(rowsToTsv([['a\tb', 'c\nd']])).toBe('a b\tc d');
  });
  it('knows Excel files by name', () => {
    expect(isExcel('List.XLSX')).toBe(true);
    expect(isExcel('list.csv')).toBe(false);
  });
});
