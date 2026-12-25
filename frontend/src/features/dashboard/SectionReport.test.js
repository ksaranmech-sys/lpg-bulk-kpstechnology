import * as XLSX from 'xlsx-js-style';
import { downloadElementExcel, reportToRows } from './SectionReport';

test('reportToRows keeps printed cell text and skips on-screen-only (no-print) nodes', () => {
  const report = document.createElement('div');
  report.innerHTML = `
    <h4>Income</h4>
    <table>
      <tr><th>Route</th><th>Amount</th></tr>
      <tr><td><span class="no-print">Draft</span><span>Chennai, Trichy</span></td><td>1,200</td></tr>
    </table>`;
  expect(reportToRows(report)).toEqual([['Income'], ['Route', 'Amount'], ['Chennai, Trichy', '1,200'], []]);
});

test('reportToRows puts data-excel-line items on separate lines within one cell', () => {
  const report = document.createElement('div');
  report.innerHTML = `
    <table><tr><td>Chennai</td><td><div data-excel-line>Vanagaram Toll Plaza</div><div data-excel-line>Mathur Toll Plaza</div></td></tr></table>`;
  expect(reportToRows(report)).toEqual([['Chennai', 'Vanagaram Toll Plaza\nMathur Toll Plaza'], []]);
});

test('reportToRows joins split words, spaces letter-digit runs, and writes nested headings once', () => {
  const report = document.createElement('div');
  report.innerHTML = `
    <details class="income-corporation"><summary><h4>HPC ▼</h4></summary>
      <details class="income-period"><summary><h5>1 - 15 December</h5></summary>
        <table><tr><td>Total TDS<b>2,346</b></td><td>Unload<!-- split -->ings</td></tr></table>
        <table><tr><td>Second</td></tr></table>
      </details>
    </details>`;
  expect(reportToRows(report)).toEqual([
    ['HPC'],
    ['1 - 15 December'],
    ['Total TDS 2,346', 'Unloadings'],
    [],
    ['Second'],
    [],
  ]);
});

test('downloadElementExcel writes amounts as numbers and keeps codes as text', async () => {
  const report = document.createElement('div');
  report.innerHTML = `<table><tr><td>007</td><td>1,17,285.38</td><td>KA01AG9939</td></tr></table>`;
  let blob;
  URL.createObjectURL = jest.fn((created) => { blob = created; return 'blob:test'; });
  URL.revokeObjectURL = jest.fn();
  downloadElementExcel(report, 'Trip report');
  const bytes = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.readAsArrayBuffer(blob);
  });
  const workbook = XLSX.read(bytes, { type: 'array' });
  expect(workbook.SheetNames).toEqual(['Trip report']);
  const sheet = workbook.Sheets['Trip report'];
  expect(sheet.A1.v).toBe('007');
  expect(sheet.B1.v).toBe(117285.38);
  expect(sheet.C1.v).toBe('KA01AG9939');
});

test('downloadElementExcel styles the title, header and body rows like the printed table', async () => {
  const report = document.createElement('div');
  report.innerHTML = `<h2 class="kps-section-report-title">Trip report</h2>
    <table><tr><th>Route</th></tr><tr><td>Vanagaram<br>Mathur</td></tr></table>`;
  let blob;
  URL.createObjectURL = jest.fn((created) => { blob = created; return 'blob:test'; });
  URL.revokeObjectURL = jest.fn();
  downloadElementExcel(report, 'Trip report');
  const bytes = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.readAsArrayBuffer(blob);
  });
  const sheet = XLSX.read(bytes, { type: 'array', cellStyles: true }).Sheets['Trip report'];
  expect(sheet.A3.s.fgColor.rgb).toBe('E8EEF0');
});
