import { parseFlexibleDate } from './dateHelpers';

// A PDF has no real "columns" like a CSV - text is just positioned to LOOK
// like a table. To reconstruct rows, we group every piece of text on a page
// by its Y coordinate (pdf.js gives each text fragment a transform matrix;
// transform[5] is its Y position), then sort each group left-to-right by X.
// This turns "visually one row" into "actually one string," the same way
// your eyes read a table.
async function extractLines(file) {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const workerModule = await import('pdfjs-dist/legacy/build/pdf.worker.mjs?url');
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  const arrayBuffer = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;

  const allLines = [];
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const content = await page.getTextContent();

    const rowsByY = {};
    content.items.forEach((item) => {
      const y = Math.round(item.transform[5]);
      if (!rowsByY[y]) rowsByY[y] = [];
      rowsByY[y].push({ x: item.transform[4], text: item.str });
    });

    // Rows come out top-to-bottom on the page, which in PDF coordinates
    // means Y descending
    const sortedY = Object.keys(rowsByY).map(Number).sort((a, b) => b - a);
    sortedY.forEach((y) => {
      const lineText = rowsByY[y]
        .sort((a, b) => a.x - b.x)
        .map((i) => i.text)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (lineText) allLines.push(lineText);
    });
  }
  return allLines;
}

// Matches a bank statement's combined "Value Date | Post Date | Ref No |
// Debit | Credit | Balance" row, e.g.:
// "02/05/2025 02/05/2025 - 15.00 - 281.66"
// Ref No can be "-" or an actual reference/cheque number (any non-space token).
// Exactly one of Debit/Credit is a real number; the other is "-". Balance is
// always a number - it's how we anchor the pattern to the end of the line.
const TXN_ROW_REGEX =
  /^(\d{2}\/\d{2}\/\d{4})\s+\d{2}\/\d{2}\/\d{4}\s+(\S+)\s+(-|[\d,]+\.\d{2})\s+(-|[\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*$/;

function parseAmount(str) {
  return str === '-' ? null : Number(str.replace(/,/g, ''));
}

// Strips recurring page furniture (page numbers, repeated column/section
// headers) that ends up caught inside a transaction's description text
// because it happens to sit between one transaction's row and the next.
function cleanDescription(text) {
  // The very last transaction in a statement has no "next row" to bound its
  // trailing text, so it runs on into the summary footer - cut it there.
  const summaryCutoff = text.search(/Statement Summary/i);
  const trimmed = summaryCutoff === -1 ? text : text.slice(0, summaryCutoff);

  return trimmed
    .replace(/Page no\.?\s*\d+/gi, '')
    .replace(/\bBalance\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Given the flat list of visual lines from the whole statement, finds every
// transaction row, then attributes surrounding description lines to it:
// the ONE line immediately before a row (e.g. "WDL TFR") is that row's lead-in,
// and every line between this row and the NEXT row belongs to this same
// transaction's trailing description (continuation of the same table cell).
export function parseStatementLines(lines) {
  const txnIndices = [];
  lines.forEach((line, idx) => {
    if (TXN_ROW_REGEX.test(line)) txnIndices.push(idx);
  });

  const transactions = [];
  txnIndices.forEach((idx, k) => {
    const match = lines[idx].match(TXN_ROW_REGEX);
    const [, dateStr, , debitStr, creditStr] = match;

    const debit = parseAmount(debitStr);
    const credit = parseAmount(creditStr);
    if (debit === null && credit === null) return;

    const leading = idx > 0 ? lines[idx - 1] : '';
    const nextIdx = txnIndices[k + 1];
    // The line immediately before nextIdx is THAT transaction's own leading
    // label (e.g. "ATM WDL") - it must NOT be pulled into this transaction's
    // trailing text, so the trailing range stops one line earlier.
    const trailingEnd = nextIdx !== undefined ? nextIdx - 2 : lines.length - 1;
    const trailing = trailingEnd >= idx + 1 ? lines.slice(idx + 1, trailingEnd + 1).join(' ') : '';

    transactions.push({
      transaction_date: parseFlexibleDate(dateStr),
      amount: debit !== null ? debit : credit,
      type: debit !== null ? 'expense' : 'income',
      note: cleanDescription(`${leading} ${trailing}`).slice(0, 250),
    });
  });

  return transactions;
}

export async function parsePdfStatement(file) {
  const lines = await extractLines(file);
  return parseStatementLines(lines);
}
