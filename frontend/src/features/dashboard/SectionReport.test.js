import { reportToCsv } from './SectionReport';

test('reportToCsv keeps printed cell text and skips on-screen-only (no-print) nodes', () => {
  const report = document.createElement('div');
  report.innerHTML = `
    <h4>Income</h4>
    <table>
      <tr><th>Route</th><th>Amount</th></tr>
      <tr><td><span class="no-print">Draft</span><span>Chennai, Trichy</span></td><td>1,200</td></tr>
    </table>`;
  expect(reportToCsv(report)).toBe('Income\r\nRoute,Amount\r\n"Chennai, Trichy","1,200"\r\n');
});

test('reportToCsv joins split words, spaces letter-digit runs, and writes nested headings once', () => {
  const report = document.createElement('div');
  report.innerHTML = `
    <details class="income-corporation"><summary><h4>HPC ▼</h4></summary>
      <details class="income-period"><summary><h5>1 - 15 December</h5></summary>
        <table><tr><td>Total TDS<b>2,346</b></td><td>Unload<!-- split -->ings</td></tr></table>
        <table><tr><td>Second</td></tr></table>
      </details>
    </details>`;
  expect(reportToCsv(report)).toBe(
    'HPC\r\n1 - 15 December\r\n"Total TDS 2,346",Unloadings\r\n\r\nSecond\r\n',
  );
});
