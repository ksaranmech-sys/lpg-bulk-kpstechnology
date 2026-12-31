const { PDFParse } = require('pdf-parse');
const { Readable } = require('stream');
const { parseDate, getVehicleNumber } = require('./dieselVerification');
const { loadSpreadsheetWorkbook } = require('./spreadsheet');

const MOBILE_NUMBER_PATTERN = /(?<!\d)(?:\+?91[ \t()-]*)?[6-9](?:[ \t()-]*\d){9}(?!\d)/;
const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function parseTollTime(value, includeMidnight = false) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const time = (
      ((value.getUTCHours() * 60 + value.getUTCMinutes()) * 60 + value.getUTCSeconds()) * 1000
    ) + value.getUTCMilliseconds();
    return time || (includeMidnight ? 0 : null);
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const time = Math.round((value - Math.floor(value)) * DAY_MS);
    return time || (includeMidnight ? 0 : null);
  }

  const text = String(value || '').trim().replace(/^'+|'+$/g, '');
  const match = text.match(/[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?\s*(AM|PM)?\s*$/i);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] || 0);
  const milliseconds = Number((match[4] || '').padEnd(3, '0') || 0);
  if (match[5]) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (match[5].toUpperCase() === 'PM' ? 12 : 0);
  } else if (hours > 23) {
    return null;
  }
  if (minutes > 59 || seconds > 59) return null;
  return (((hours * 60 + minutes) * 60 + seconds) * 1000) + milliseconds;
}

function parseTollDate(value, numberFormat = '') {
  if (typeof value === 'string') {
    const text = value.trim().replace(/^'+|'+$/g, '');
    if (/\d{1,2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
      const timestamp = new Date(text);
      return Number.isNaN(timestamp.getTime()) ? null : timestamp;
    }
  }

  const date = parseDate(value);
  if (!date) return null;
  const hasTimeFormat = /(?:\[[h]+\]|h{1,2}|s{1,2})/i.test(String(numberFormat));
  const time = parseTollTime(value, hasTimeFormat);
  return time == null ? date : new Date(date.getTime() + time - IST_OFFSET_MS);
}

function getLastFourVehicleDigits(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : '';
}

function normalizeMobileNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

function findMobileNumber(value) {
  const match = String(value || '').match(MOBILE_NUMBER_PATTERN);
  return match ? normalizeMobileNumber(match[0]) : '';
}

// Returns the 4-digit vehicle suffix named next to an "advance" label, e.g. "6304 ADVANCE" or "ADVANCE 6304".
function findAdvanceLabelSuffix(value) {
  const text = String(value || '');
  const advanceLabelMatches = [
    ...text.matchAll(/(?<!\d)(\d{4})[ \t]*(?:-|\/)?[ \t]*advance\b/gi),
    ...text.matchAll(/\badvance(?:\s+for)?[ \t]*(?:[-:#])?[ \t]*(\d{4})(?!\d)/gi),
  ];
  return advanceLabelMatches.at(-1)?.[1] || '';
}

function findVehicleSuffix(value, targetVehicleNumber = '') {
  const targetSuffix = getLastFourVehicleDigits(targetVehicleNumber);
  if (targetSuffix && new RegExp(`(?<!\\d)${targetSuffix}(?!\\d)`).test(String(value || ''))) {
    return targetSuffix;
  }
  const labeledSuffix = findAdvanceLabelSuffix(value);
  if (labeledSuffix) return labeledSuffix;
  const fullVehicleNumber = getVehicleNumber(value);
  if (fullVehicleNumber) return getLastFourVehicleDigits(fullVehicleNumber);
  // Prefer a suffix set off by a space or hyphen (e.g. "NANDHAGOPAL 6378", "SALARY 6304") over digits
  // inside UPI handles or masked account numbers (**0586@, XXXX7880), which are only a last resort.
  const text = String(value || '');
  const spacedSuffix = text.match(/(?<=\s)\d{4}(?!\d)/) || text.match(/(?<=-)\d{4}(?!\d)/);
  if (spacedSuffix) return spacedSuffix[0];
  const matches = [...text.matchAll(/(?<!\d)\d{4}(?!\d)/g)];
  return matches.at(-1)?.[0] || '';
}

function getVehicleIdentifier(value, targetVehicleNumber, preserveFullVehicleNumbers) {
  const text = String(value || '');
  const fullVehicleNumber = getVehicleNumber(value);
  if (fullVehicleNumber) {
    return preserveFullVehicleNumbers ? fullVehicleNumber : getLastFourVehicleDigits(fullVehicleNumber);
  }
  if (preserveFullVehicleNumbers) {
    const digits = text.trim();
    if (/^\d{4}$/.test(digits)) {
      return getLastFourVehicleDigits(targetVehicleNumber) === digits
        ? getVehicleNumber(targetVehicleNumber) || String(targetVehicleNumber).trim().toUpperCase()
        : digits;
    }
    const labeledSuffix = text.match(/\b(?:vehicle|registration|reg)\s*(?:number|no)?\s*[:#-]?\s*(\d{4})\b/i);
    if (labeledSuffix?.[1]) {
      return getLastFourVehicleDigits(targetVehicleNumber) === labeledSuffix[1]
        ? getVehicleNumber(targetVehicleNumber) || String(targetVehicleNumber).trim().toUpperCase()
        : labeledSuffix[1];
    }
    const suffix = findVehicleSuffix(text, targetVehicleNumber);
    if (suffix) {
      return getLastFourVehicleDigits(targetVehicleNumber) === suffix
        ? getVehicleNumber(targetVehicleNumber) || String(targetVehicleNumber).trim().toUpperCase()
        : suffix;
    }
    return '';
  }
  return findVehicleSuffix(value, targetVehicleNumber);
}

function normalizeHeader(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getCellValue(cell) {
  const value = cell.value;
  return value && typeof value === 'object' && !(value instanceof Date) && 'result' in value
    ? value.result
    : value;
}

function findHeader(worksheet, { includeTollHeaders = false } = {}) {
  const tollAmountHeaders = [
    'transactionvalue',
    'chargeamount',
    'tollamount',
    'tollcharge',
    'tollcharges',
    'tollfee',
    'tollfees',
    'tollfare',
    'tagamount',
  ];
  const tollDebitHeaders = ['tolldebit', 'tagdebit'];
  const maxRow = Math.min(worksheet.rowCount, 100);
  for (let rowNumber = 1; rowNumber <= maxRow; rowNumber += 1) {
    let dateColumn = 0;
    let tollReaderTimeColumn = 0;
    let amountColumn = 0;
    let debitColumn = 0;
    let vehicleColumn = 0;
    let driverMobileColumn = 0;
    let narrationColumn = 0;
    let closingBalanceColumn = 0;
    let tollRouteColumn = 0;
    let tollPlazaColumn = 0;
    let typeColumn = 0;
    worksheet.getRow(rowNumber).eachCell({ includeEmpty: false }, (cell, columnNumber) => {
      const header = normalizeHeader(getCellValue(cell));
      if (header === 'closingbalance') closingBalanceColumn = columnNumber;
      if (includeTollHeaders && [
        'tollroute',
        'tollroutename',
        'route',
        'routename',
      ].includes(header)) tollRouteColumn = columnNumber;
      if (includeTollHeaders && [
        'tollplaza',
        'tollplazaname',
        'plaza',
        'plazaname',
        'tollname',
        'otherpartyname',
        'readername',
        'sitename',
        'locationname',
      ].includes(header)) tollPlazaColumn = columnNumber;
      if ([
        'date',
        'settlementdate',
        'settlementdatetime',
        'transactiondate',
        'transactiondatetime',
        'transactiontimestamp',
        'txndate',
        'txndatetime',
        'txntimestamp',
        'postingdate',
        'dateandtime',
      ].includes(header) || (includeTollHeaders && header === 'txntime')) dateColumn = columnNumber;
      if (includeTollHeaders && ['tollreadertime', 'tollreaderdate'].includes(header)) tollReaderTimeColumn = columnNumber;
      if (includeTollHeaders && header === 'type') typeColumn = columnNumber;
      if ([
        'amount',
        'advance',
        'advanceamount',
        'transactionamount',
        'creditedamount',
        'creditamount',
        'transferamount',
        'paidamount',
        'withdrawalamt',
        'debitamt',
      ].includes(header) || (includeTollHeaders && tollAmountHeaders.includes(header))) {
        amountColumn = columnNumber;
      }
      if ([
        'debit',
        'debitamount',
        'debitvalue',
        'withdrawal',
        'withdrawalamount',
        'withdrawalvalue',
        'withdrawalamt',
        'debitamt',
        'amountdr',
        'dramount',
      ].includes(header) || (includeTollHeaders && tollDebitHeaders.includes(header))) {
        debitColumn = columnNumber;
      }
      if ([
        'vehicle',
        'vechile',
        'vechileno',
        'vehicleid',
        'vehicleno',
        'vehiclenumber',
        'vehicleregno',
        'vehicleregistration',
        'registrationno',
        'registrationnumber',
        'regno',
        'truckno',
        'trucknumber',
        'licenceplateno',
        'licenceplatenumber',
        'licenseplateno',
        'licenseplatenumber',
      ].includes(header)) vehicleColumn = columnNumber;
      if ([
        'mobile',
        'mobileno',
        'mobilenumber',
        'drivermobile',
        'drivermobileno',
        'drivermobilenumber',
        'driverphone',
        'drivernumber',
        'phonenumber',
      ].includes(header)) driverMobileColumn = columnNumber;
      if ([
        'narration',
        'description',
        'particulars',
        'transactiondetails',
        'remarks',
      ].includes(header)) narrationColumn = columnNumber;
    });
    if ((tollReaderTimeColumn || dateColumn) && (debitColumn || amountColumn)) {
      return {
        rowNumber,
        dateColumn: tollReaderTimeColumn || dateColumn,
        amountColumn: debitColumn || amountColumn,
        debitColumn: Boolean(debitColumn),
        vehicleColumn,
        driverMobileColumn,
        narrationColumn,
        isBankStatement: Boolean(narrationColumn && debitColumn && closingBalanceColumn),
        tollRouteColumn,
        tollPlazaColumn,
        typeColumn,
      };
    }
  }
  return null;
}

function parseAmount(value, rowDescription) {
  const text = typeof value === 'string'
    ? value.replace(/,/g, '').replace(/₹|rs\.?/gi, '').trim()
    : value;
  const amount = Number(text);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`${rowDescription} needs a non-negative Amount value.`);
  }
  return amount;
}

function findPdfMobileValue(values, isAfterAmount) {
  const completeNumbers = values.filter((value) => /^\d{10,12}$/.test(value[0].replace(/\D/g, '')));
  if (completeNumbers.length) {
    const match = completeNumbers[isAfterAmount ? completeNumbers.length - 1 : 0];
    return { value: match[0], matches: [match] };
  }

  const orderedValues = isAfterAmount ? [...values].reverse() : values;
  const mobileParts = [];
  let digitCount = 0;
  for (const value of orderedValues) {
    if (!/^\d+$/.test(value[0])) break;
    mobileParts.push(value);
    digitCount += value[0].length;
    if (digitCount >= 10) {
      if (digitCount <= 12) {
        const matches = isAfterAmount ? mobileParts : [...mobileParts].reverse();
        const value = [...matches]
          .sort((a, b) => a.index - b.index)
          .map((part) => part[0])
          .join('');
        return { value, matches };
      }
      break;
    }
  }
  return null;
}

function parseWorksheetRecords(
  worksheet,
  targetVehicleNumber,
  { preserveFullVehicleNumbers = false, includeTollHeaders = false } = {}
) {
  const records = [];
  const header = findHeader(worksheet, { includeTollHeaders });
  if (!header) return { foundHeaders: false, records };

  for (let rowNumber = header.rowNumber + 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const dateCell = row.getCell(header.dateColumn);
    const dateValue = getCellValue(dateCell);
    const amountValue = getCellValue(row.getCell(header.amountColumn));
    const narration = header.narrationColumn
      ? getCellValue(row.getCell(header.narrationColumn))
      : '';
    const rowText = narration == null ? '' : String(narration);
    // Non-bank sheets only keep rows whose narration is an advance. Bank statements keep every debit.
    if (header.narrationColumn && !header.isBankStatement && !/\badvance\b/i.test(rowText)) continue;
    // CREDIT rows are refunds or chargebacks, not tolls; the PDF parser skips them the same way.
    if (header.typeColumn && /^credit$/i.test(String(getCellValue(row.getCell(header.typeColumn)) ?? '').trim())) continue;
    const tollRouteName = header.tollRouteColumn
      ? String(getCellValue(row.getCell(header.tollRouteColumn)) ?? '').trim()
      : '';
    const tollPlazaName = header.tollPlazaColumn
      ? String(getCellValue(row.getCell(header.tollPlazaColumn)) ?? '').trim()
      : '';
    const rowVehicleNumber = (header.vehicleColumn
      ? getVehicleIdentifier(
        getCellValue(row.getCell(header.vehicleColumn)),
        targetVehicleNumber,
        preserveFullVehicleNumbers
      )
      : '') || getVehicleIdentifier(rowText, targetVehicleNumber, preserveFullVehicleNumbers);
    const driverMobileNumber = (header.driverMobileColumn
      ? normalizeMobileNumber(getCellValue(row.getCell(header.driverMobileColumn)))
      : '') || findMobileNumber(rowText);
    if ((dateValue == null || dateValue === '') && (amountValue == null || amountValue === '')) continue;
    if (header.debitColumn && (amountValue == null || String(amountValue).trim() === '')) continue;
    // Bank debits are kept only when their narration names a vehicle; unassigned debits are not counted.
    if (header.isBankStatement && !rowVehicleNumber) continue;

    const date = includeTollHeaders
      ? parseTollDate(dateValue, dateCell.numFmt)
      : parseDate(dateValue);
    if (!date) continue;
    if (amountValue == null || String(amountValue).trim() === '') {
      throw new Error(`Row ${rowNumber} in "${worksheet.name}" needs a non-negative Amount value.`);
    }
    const narrationVehicleNumber = header.isBankStatement ? getVehicleNumber(rowText) : '';
    records.push({
      date,
      amount: parseAmount(amountValue, `Row ${rowNumber} in "${worksheet.name}"`),
      ...(header.isBankStatement
        ? {
          vehicleNumber: narrationVehicleNumber || getLastFourVehicleDigits(rowVehicleNumber),
          ...(narrationVehicleNumber ? {} : { lastFourOnly: true }),
        }
        : rowVehicleNumber || !driverMobileNumber
          ? {
            vehicleNumber: rowVehicleNumber || (preserveFullVehicleNumbers
              ? getVehicleNumber(targetVehicleNumber) || targetVehicleNumber
              : getLastFourVehicleDigits(targetVehicleNumber)),
          }
          : {}),
      ...(driverMobileNumber ? { driverMobileNumber } : {}),
      ...(tollRouteName ? { tollRouteName } : {}),
      ...(tollPlazaName ? { tollPlazaName } : {}),
    });
  }
  return { foundHeaders: true, records };
}

function parseTollReaderPdfRecords(lines, unparsedRows = []) {
  const datePattern = /\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[- ](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[- ]\d{2,4})\b(?:[ T]\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)?/gi;
  const timePattern = /(?<!\d)\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?(?!\d)/gi;
  const numberPattern = /-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g;
  const records = [];
  let tollReaderDate = null;
  let tollReaderDateText = '';
  let pendingDebit = null;

  function finishPendingDebit() {
    if (!pendingDebit) return;

    const vehicleNumber = getVehicleNumber(pendingDebit.text);
    const debitType = /\bDEBIT\b/i.exec(pendingDebit.text);
    const transactionText = pendingDebit.text.slice(debitType.index + debitType[0].length)
      .replace(/\b[A-Z]{2}\s*\d{2}\s*[A-Z]{1,3}\s*\d{4}\b/ig, '');
    const values = [...transactionText.matchAll(numberPattern)];
    if (values.length < 3) {
      throw new Error(`Toll Reader PDF row ${pendingDebit.lineNumber} needs an Amount value.`);
    }
    // The toll plaza name is the words before the numeric toll ID, e.g. "ATHUR TOLL PLAZA 360030".
    const tollPlazaName = (/^\s*([A-Za-z][A-Za-z .&-]*?)\s*(?=\d)/.exec(transactionText)?.[1] || '').trim();

    records.push({
      date: pendingDebit.date,
      amount: parseAmount(values.at(-3)[0], `Toll Reader PDF row ${pendingDebit.lineNumber}`),
      vehicleNumber,
      ...(tollPlazaName ? { tollPlazaName } : {}),
    });
    pendingDebit = null;
  }

  lines.forEach((line, index) => {
    if (/^\s*(?:--\s*)?(?:page\s*)?\d+\s+of\s+\d+(?:\s*--)?\s*$/i.test(line)) return;
    const dateMatches = [...line.matchAll(datePattern)];
    if (dateMatches.length) {
      finishPendingDebit();
      // Only a line made up of dates starts a Toll Reader date; summary lines such as "From Date 2026-12-01 00:00:00" must not.
      const isDateOnlyLine = !line.replace(datePattern, '').trim();
      if (isDateOnlyLine && !/\d{1,2}:\d{2}/.test(tollReaderDateText)) {
        tollReaderDateText = dateMatches[0][0];
        tollReaderDate = parseTollDate(tollReaderDateText);
      }
    }
    if (tollReaderDateText && !/\d{1,2}:\d{2}/.test(tollReaderDateText)) {
      const times = [...line.matchAll(timePattern)];
      if (times.length) {
        tollReaderDateText = `${tollReaderDateText} ${times[0][0]}`;
        tollReaderDate = parseTollDate(tollReaderDateText);
      }
    }

    if (/\bCREDIT\b/i.test(line)) {
      finishPendingDebit();
      tollReaderDate = null;
      tollReaderDateText = '';
      return;
    }
    if (/\bDEBIT\b/i.test(line) && getVehicleNumber(line)) {
      if (pendingDebit) finishPendingDebit();
      if (!tollReaderDate) {
        // Without a Toll Reader time the row cannot be dated, so it is kept aside for the user instead of failing the statement.
        if (pendingDebit) finishPendingDebit();
        unparsedRows.push({ lineNumber: index + 1, text: line.trim(), reason: 'Missing Toll Reader Time' });
        return;
      }
      pendingDebit = {
        date: tollReaderDate,
        dateText: tollReaderDateText,
        hasReaderTime: /\d{1,2}:\d{2}/.test(tollReaderDateText),
        text: line,
        lineNumber: index + 1,
      };
      tollReaderDate = null;
      tollReaderDateText = '';
      return;
    }
    const times = [...line.matchAll(timePattern)];
    if (pendingDebit && times.length && !line.replace(timePattern, '').trim()) {
      if (!pendingDebit.hasReaderTime) {
        const date = parseTollDate(`${pendingDebit.dateText} ${times[0][0]}`);
        if (!date) {
          throw new Error(`Toll Reader PDF row ${pendingDebit.lineNumber} needs a valid Toll Reader Time.`);
        }
        pendingDebit.date = date;
        pendingDebit.hasReaderTime = true;
      }
      return;
    }
    if (
      pendingDebit
      && !/(?:toll\s*reader|txn\s*time|vehicle\s*(?:no|number)|opening\s*balance|closing\s*balance|txn\s*ref\s*no|rrn\s*no)/i.test(line)
    ) pendingDebit.text += ` ${line.trim()}`;
  });
  finishPendingDebit();

  if (!records.length) throw new Error('No dated toll records were found in the PDF.');
  return records;
}

function parseHpclFastagPdfRecords(lines) {
  const rowStarts = [];
  for (let index = 0; index < lines.length; index += 1) {
    const candidate = lines.slice(index, index + 3).join('').replace(/\s+/g, '');
    const vehicleMatch = candidate.match(/^([A-Z]{2}\d{2}[A-Z]{1,3}\d{4})/i);
    if (vehicleMatch) {
      rowStarts.push({ index, vehicleNumber: vehicleMatch[1].toUpperCase() });
    }
  }

  const records = [];
  rowStarts.forEach((start, rowIndex) => {
    const end = rowStarts[rowIndex + 1]?.index ?? lines.length;
    const rowLines = lines.slice(start.index, end);
    const activityLineIndex = rowLines.findIndex((line) => /\bPool\s+to\s+Tag\b/i.test(line));
    if (activityLineIndex < 0) return;

    const rowText = rowLines.join(' ')
      .replace(/(\d{1,2}[-/.]\d{1,2}[-/.]\d)\s+(\d{3})/g, '$1$2')
      .replace(/(\d{1,2}:\d)\s+(\d:\d{2})/g, '$1$2');
    const travelDateTime = rowText.match(
      /\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\s+\d{1,2}:\d{2}:\d{2}/
    )?.[0];
    const date = travelDateTime ? parseTollDate(travelDateTime) : null;
    if (!date) {
      throw new Error(`HPCL Fastag PDF row ${start.index + 1} needs a Travel date and time.`);
    }

    const balanceLines = rowLines.slice(activityLineIndex, activityLineIndex + 3).join(' ');
    const activityIndex = balanceLines.search(/\bPool\s+to\s+Tag\b/i);
    const balanceText = balanceLines.slice(activityIndex).replace(/\bPool\s+to\s+Tag\b/i, '');
    const balances = [...balanceText.matchAll(/-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)];
    if (balances.length < 4) {
      throw new Error(`HPCL Fastag PDF row ${start.index + 1} needs a Closing TAG Balance value.`);
    }

    records.push({
      date,
      amount: parseAmount(balances[3][0], `HPCL Fastag PDF row ${start.index + 1}`),
      vehicleNumber: start.vehicleNumber,
    });
  });

  if (!records.length) throw new Error('No dated Pool to Tag toll records were found in the PDF.');
  return records;
}

const BANK_TRANSACTION_START_PATTERN = /^(\d{2}\/\d{2}\/\d{2})\s/;
const BANK_AMOUNT_PATTERN = /(\d{2}\/\d{2}\/\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*$/;
const BANK_STATEMENT_END_PATTERN = /^STATEMENT SUMMARY/i;
const BANK_PAGE_HEADER_PATTERN = /^Page No\b/i;
const BANK_PAGE_FOOTER_PATTERN = /^-- \d+ of \d+ --$/;
// A bank narration names the vehicle by its full registration (e.g. TN28BJ6378).
// Otherwise a 4-digit vehicle suffix (e.g. "6304 ADVANCE", "SALARY 6304") is used and
// matched on its last four digits only.
function findBankVehicleIdentifier(narration) {
  return getVehicleNumber(narration) || findVehicleSuffix(narration);
}

// Bank statement PDFs wrap each transaction over several lines, so a transaction
// starts at its dd/mm/yy line and runs until the next transaction or the statement summary.
// Page headers are skipped; narration printed after a page footer still belongs to the transaction above.
// Each row's direction is taken from the running balance: a withdrawal lowers the
// balance by the amount and a deposit raises it.
function parseBankStatementPdfRecords(text, lines) {
  const openingBalanceMatch = String(text).match(/Opening Balance[^\r\n]*\r?\n\s*([\d,]+\.\d{2})/i);
  if (!openingBalanceMatch) {
    throw new Error('The bank statement PDF must include an Opening Balance in its statement summary.');
  }
  const toPaise = (value) => Math.round(Number(String(value).replace(/,/g, '')) * 100);

  const transactions = [];
  let current = null;
  let inPageHeader = false;
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    const startMatch = line.match(BANK_TRANSACTION_START_PATTERN);
    if (startMatch) {
      inPageHeader = false;
      current = { lineNumber: index + 1, date: startMatch[1], lines: [] };
      transactions.push(current);
      current.lines.push(trimmed);
      return;
    }
    if (BANK_STATEMENT_END_PATTERN.test(trimmed)) {
      current = null;
      inPageHeader = false;
      return;
    }
    if (BANK_PAGE_HEADER_PATTERN.test(trimmed)) {
      inPageHeader = true;
      return;
    }
    // A page header block is skipped up to its footer. Narration printed after the footer
    // still belongs to the transaction above it, which may have started on the previous page.
    if (inPageHeader) {
      if (BANK_PAGE_FOOTER_PATTERN.test(trimmed)) inPageHeader = false;
      return;
    }
    if (current) current.lines.push(trimmed);
  });

  let previousBalance = toPaise(openingBalanceMatch[1]);
  const records = [];
  transactions.forEach((transaction) => {
    const description = `PDF row ${transaction.lineNumber}`;
    const amountMatch = transaction.lines.map((line) => line.match(BANK_AMOUNT_PATTERN)).find(Boolean);
    if (!amountMatch) throw new Error(`${description} needs a non-negative Amount value.`);

    // Long digit runs are cheque/IMPS reference numbers, not vehicle or mobile numbers.
    const narration = transaction.lines
      .map((line, index) => (index === 0 ? line.replace(BANK_TRANSACTION_START_PATTERN, '') : line))
      .map((line) => line.replace(BANK_AMOUNT_PATTERN, ''))
      .join(' ')
      .replace(/(?<!\d)\d{12,}(?!\d)/g, ' ');

    const amount = parseAmount(amountMatch[2], description);
    const balance = toPaise(amountMatch[3]);
    const amountPaise = Math.round(amount * 100);
    let isWithdrawal;
    if (previousBalance - amountPaise === balance) {
      isWithdrawal = true;
    } else if (previousBalance + amountPaise === balance) {
      isWithdrawal = false;
    } else {
      throw new Error(`${description} does not match the statement's running balance.`);
    }
    previousBalance = balance;

    // Bank statements list every debit; a withdrawal is kept when its narration names a vehicle.
    if (!isWithdrawal) return;
    const rowVehicleNumber = findBankVehicleIdentifier(narration);
    if (!rowVehicleNumber) return;

    const driverMobileNumber = findMobileNumber(narration);
    records.push({
      date: parseDate(transaction.date),
      amount,
      vehicleNumber: rowVehicleNumber,
      ...(getVehicleNumber(narration) ? {} : { lastFourOnly: true }),
      ...(driverMobileNumber ? { driverMobileNumber } : {}),
    });
  });
  return records;
}

async function parsePdfRecords(
  buffer,
  targetVehicleNumber,
  { preserveFullVehicleNumbers = false, recordLabel = 'advance', includeTollHeaders = false, unparsedRows = [] } = {}
) {
  const parser = new PDFParse({ data: buffer });
  let text;
  try {
    ({ text } = await parser.getText());
  } catch (error) {
    throw new Error('The PDF could not be read. Upload a valid PDF with selectable text.');
  } finally {
    await parser.destroy();
  }

  const lines = String(text || '').replace(/\u00a0/g, ' ').split(/\r?\n/);
  const normalizedHeaders = normalizeHeader(lines.slice(0, 40).join(' '));
  if (
    includeTollHeaders
    && normalizedHeaders.includes('traveldate')
    && normalizedHeaders.includes('closingtagbalance')
    && normalizedHeaders.includes('activity')
  ) {
    return parseHpclFastagPdfRecords(lines);
  }
  const hasDateHeader = normalizedHeaders.includes('date')
    || (includeTollHeaders && (
      normalizedHeaders.includes('tollreadertime')
      || normalizedHeaders.includes('txntime')
    ));
  const valueHeaders = ['amount', 'debit', 'withdrawal'];
  if (includeTollHeaders) {
    valueHeaders.push(
      'tollamount',
      'tollcharge',
      'tollfee',
      'tollfare',
      'tagamount',
      'transactionvalue',
      'chargeamount'
    );
  }
  const hasValueHeader = valueHeaders.some((header) => normalizedHeaders.includes(header));
  const amountColumns = includeTollHeaders
    ? 'an Amount, Debit, or Withdrawal column (or Toll Amount/Charge)'
    : 'an Amount, Debit, or Withdrawal column';
  const dateColumnName = includeTollHeaders ? 'Date, Toll Reader Time, or Txn Time' : 'Date';
  if (!hasDateHeader || !hasValueHeader) {
    throw new Error(`The PDF must contain selectable text with a ${dateColumnName} and ${amountColumns}.`);
  }
  if (
    includeTollHeaders
    && normalizedHeaders.includes('tollreader')
    && normalizedHeaders.includes('vehicleno')
    && normalizedHeaders.includes('openingbalance')
    && normalizedHeaders.includes('closingbalance')
  ) {
    return parseTollReaderPdfRecords(lines, unparsedRows);
  }
  if (
    !includeTollHeaders
    && normalizedHeaders.includes('narration')
    && normalizedHeaders.includes('withdrawal')
    && normalizedHeaders.includes('closingbalance')
  ) {
    const bankRecords = parseBankStatementPdfRecords(text, lines);
    if (!bankRecords.length) throw new Error(`No dated ${recordLabel} records were found in the PDF.`);
    return bankRecords;
  }
  const vehicleHeaderPosition = Math.max(
    normalizedHeaders.indexOf('vehiclenumber'),
    normalizedHeaders.indexOf('vehicleno'),
    normalizedHeaders.indexOf('vehicle')
  );
  const valueHeaderPosition = Math.max(
    ...valueHeaders.flatMap((header) => [
      normalizedHeaders.indexOf(header),
      normalizedHeaders.indexOf(`${header}s`),
      normalizedHeaders.indexOf(`${header}amount`),
    ])
  );
  const vehicleIsAfterAmount = vehicleHeaderPosition > valueHeaderPosition;
  const driverMobileHeaderPosition = Math.max(
    normalizedHeaders.indexOf('drivermobilenumber'),
    normalizedHeaders.indexOf('drivermobileno'),
    normalizedHeaders.indexOf('drivermobile'),
    normalizedHeaders.indexOf('mobilenumber'),
    normalizedHeaders.indexOf('mobileno'),
    normalizedHeaders.indexOf('mobile'),
    normalizedHeaders.indexOf('driverphone'),
    normalizedHeaders.indexOf('drivernumber'),
    normalizedHeaders.indexOf('phonenumber')
  );
  const driverMobileIsAfterAmount = driverMobileHeaderPosition > valueHeaderPosition;

  const datePattern = /\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[- ](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[- ]\d{2,4})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)?/i;
  const numberPattern = /-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g;
  const records = [];
  const defaultVehicleNumber = preserveFullVehicleNumbers
    ? getVehicleNumber(targetVehicleNumber) || targetVehicleNumber
    : getLastFourVehicleDigits(targetVehicleNumber);

  lines.forEach((line, index) => {
    const dateMatch = datePattern.exec(line);
    datePattern.lastIndex = 0;
    if (!dateMatch) return;
    const date = includeTollHeaders ? parseTollDate(dateMatch[0]) : parseDate(dateMatch[0]);
    if (!date) return;

    const fullVehicleNumber = getVehicleNumber(line);
    let transactionText = line
      .slice(dateMatch.index + dateMatch[0].length)
      .replace(/\b[A-Z]{2}\s*\d{2}\s*[A-Z]{1,3}\s*\d{4}\b/ig, '');
    let values = [...transactionText.matchAll(numberPattern)];
    let driverMobileNumber = findMobileNumber(transactionText);
    if (driverMobileNumber) {
      const mobileMatch = MOBILE_NUMBER_PATTERN.exec(transactionText);
      if (mobileMatch) {
        transactionText = transactionText.slice(0, mobileMatch.index)
          + transactionText.slice(mobileMatch.index + mobileMatch[0].length);
        values = [...transactionText.matchAll(numberPattern)];
      }
    } else if (driverMobileHeaderPosition >= 0) {
      const mobile = findPdfMobileValue(values, driverMobileIsAfterAmount);
      if (mobile) {
        driverMobileNumber = normalizeMobileNumber(mobile.value);
        mobile.matches
          .sort((a, b) => b.index - a.index)
          .forEach((match) => {
            transactionText = transactionText.slice(0, match.index)
              + transactionText.slice(match.index + match[0].length);
          });
        values = [...transactionText.matchAll(numberPattern)];
      }
    }
    let numericVehicleNumber = '';
    if (!fullVehicleNumber && vehicleHeaderPosition >= 0) {
      const vehicleValue = vehicleIsAfterAmount ? values.at(-1) : values[0];
      if (vehicleValue?.[0].match(/^\d{4}$/)) {
        numericVehicleNumber = vehicleValue[0];
        transactionText = transactionText.slice(0, vehicleValue.index)
          + transactionText.slice(vehicleValue.index + vehicleValue[0].length);
        values = [...transactionText.matchAll(numberPattern)];
      }
    }
    const amountText = values.at(-1)?.[0];
    if (amountText == null) {
      throw new Error(`PDF row ${index + 1} needs a non-negative Amount value.`);
    }
    const vehicleNumber = (preserveFullVehicleNumbers
      ? fullVehicleNumber
      : getLastFourVehicleDigits(fullVehicleNumber))
      || numericVehicleNumber
      || (!driverMobileNumber && defaultVehicleNumber);
    records.push({
      date,
      amount: parseAmount(amountText, `PDF row ${index + 1}`),
      ...(vehicleNumber ? { vehicleNumber } : {}),
      ...(driverMobileNumber ? { driverMobileNumber } : {}),
    });
  });

  if (!records.length) throw new Error(`No dated ${recordLabel} records were found in the PDF.`);
  return records;
}

async function parseStatementRecords(
  buffer,
  format = 'xlsx',
  targetVehicleNumber = '',
  { preserveFullVehicleNumbers = false, recordLabel = 'statement', includeTollHeaders = false, unparsedRows = [] } = {}
) {
  const options = { preserveFullVehicleNumbers, recordLabel, includeTollHeaders, unparsedRows };
  const dateColumnName = includeTollHeaders
    ? 'a Date, Toll Reader Time, or Txn Time column'
    : 'a Date column';
  const amountColumns = includeTollHeaders
    ? 'an Amount, Debit, or Withdrawal column (or Toll Amount/Charge)'
    : 'an Amount, Debit, or Withdrawal column';
  if (format === 'pdf') return parsePdfRecords(buffer, targetVehicleNumber, options);

  if (format === 'csv') {
    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    const worksheet = await workbook.csv.read(Readable.from([buffer]), {
      dateFormats: [],
      parserOptions: { delimiter: ',', ignoreEmpty: true, trim: true },
    });
    const result = parseWorksheetRecords(worksheet, targetVehicleNumber, options);
    if (!result.foundHeaders) {
      throw new Error(`The CSV must contain ${dateColumnName} and ${amountColumns}.`);
    }
    if (!result.records.length) throw new Error(`No dated ${recordLabel} records were found in the CSV.`);
    return result.records;
  }

  if (!['xls', 'xlsx'].includes(format)) {
    throw new Error('Only PDF, CSV, and Excel (.xls/.xlsx) files can be processed.');
  }
  const workbook = await loadSpreadsheetWorkbook(buffer, format);
  const records = [];
  let hasExpectedHeaders = false;
  workbook.worksheets.forEach((worksheet) => {
    const result = parseWorksheetRecords(worksheet, targetVehicleNumber, options);
    hasExpectedHeaders ||= result.foundHeaders;
    records.push(...result.records);
  });
  if (!hasExpectedHeaders) {
    throw new Error(`The workbook must contain ${dateColumnName} and ${amountColumns}.`);
  }
  if (!records.length) throw new Error(`No dated ${recordLabel} records were found in the workbook.`);
  return records;
}

function parseAdvanceRecords(buffer, format = 'xlsx', targetVehicleNumber = '') {
  return parseStatementRecords(buffer, format, targetVehicleNumber, {
    preserveFullVehicleNumbers: true,
    recordLabel: 'advance',
  });
}

// unparsedRows (optional) collects PDF rows that could not be dated and were skipped.
function parseTollChargeRecords(buffer, format = 'xlsx', unparsedRows = []) {
  return parseStatementRecords(buffer, format, '', {
    preserveFullVehicleNumbers: true,
    recordLabel: 'toll',
    includeTollHeaders: true,
    unparsedRows,
  });
}

module.exports = { parseAdvanceRecords, parseTollChargeRecords };
