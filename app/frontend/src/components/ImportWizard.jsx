import React, { useMemo, useState } from 'react';
import Papa from 'papaparse';
import apiClient from '../api/client';
import { parseFlexibleDate } from '../utils/dateHelpers';
import { parsePdfStatement } from '../utils/pdfStatementParser';
import { formatCurrency } from '../utils/formatCurrency';
import { useToast } from '../context/ToastContext';
import Modal from './Modal';

// Turns a raw amount string like "₹1,234.50" or "(200.00)" into a plain number.
// Bank exports quote negative amounts in all kinds of formats, so this is
// deliberately forgiving rather than trying to cover every bank's exact style.
function parseAmount(value) {
  if (value === undefined || value === null || value === '') return NaN;
  const cleaned = String(value).replace(/[^0-9.\-]/g, '');
  return Number(cleaned);
}

export default function ImportWizard({ accounts, categories, onClose, onImported }) {
  const [step, setStep] = useState(1);
  const [file, setFile] = useState(null);
  // 'csv' rows need the column-mapping step; a PDF statement has no columns to
  // map, so its parser returns finished transactions and step 2 is skipped.
  const [fileKind, setFileKind] = useState('csv');
  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]);
  const [pdfRows, setPdfRows] = useState([]);
  const [parsing, setParsing] = useState(false);
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [categoryId, setCategoryId] = useState('');
  const [dateColumn, setDateColumn] = useState('');
  const [noteColumn, setNoteColumn] = useState('');
  const [amountMode, setAmountMode] = useState('single'); // 'single' or 'debit_credit'
  const [amountColumn, setAmountColumn] = useState('');
  const [flipSign, setFlipSign] = useState(false);
  const [debitColumn, setDebitColumn] = useState('');
  const [creditColumn, setCreditColumn] = useState('');
  const [importing, setImporting] = useState(false);
  const { showToast } = useToast();

  const handleFileChange = async (e) => {
    const selected = e.target.files[0];
    if (!selected) return;
    setFile(selected);
    setRows([]);
    setPdfRows([]);
    setHeaders([]);

    if (selected.name.toLowerCase().endsWith('.pdf')) {
      setFileKind('pdf');
      setParsing(true);
      try {
        const parsed = await parsePdfStatement(selected);
        if (parsed.length === 0) {
          showToast("Couldn't find any transactions in that PDF - try the CSV export instead", 'error');
          setFile(null);
        }
        setPdfRows(parsed);
      } catch (err) {
        console.error(err);
        showToast('Failed to read that PDF', 'error');
        setFile(null);
      } finally {
        setParsing(false);
      }
      return;
    }

    setFileKind('csv');
    Papa.parse(selected, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        setHeaders(results.meta.fields || []);
        setRows(results.data);
        // Best-effort auto-guess of common column names, so the user often
        // doesn't have to touch the mapping step at all
        const guess = (candidates) =>
          results.meta.fields.find((f) => candidates.includes(f.toLowerCase().trim())) || '';
        setDateColumn(guess(['date', 'transaction date', 'value date']));
        setNoteColumn(guess(['description', 'narration', 'particulars', 'note']));
        setAmountColumn(guess(['amount']));
        setDebitColumn(guess(['debit', 'withdrawal', 'withdrawal amt']));
        setCreditColumn(guess(['credit', 'deposit', 'deposit amt']));
      },
    });
  };

  // Computes the parsed, validated transaction list from the raw CSV rows +
  // the column mapping chosen in step 2. Recalculated whenever the mapping
  // changes so the preview (step 3) always reflects the current choices.
  const parsedTransactions = useMemo(() => {
    // PDF rows arrive already parsed - just validate them into the same shape
    // the preview table and the import payload expect.
    if (fileKind === 'pdf') {
      return pdfRows.map((row, index) => {
        const errors = [];
        if (!row.transaction_date) errors.push('unrecognized date');
        if (!row.type || Number.isNaN(row.amount) || row.amount <= 0) errors.push('missing/invalid amount');
        return { key: index, ...row, valid: errors.length === 0, errors };
      });
    }

    if (!dateColumn) return [];

    return rows.map((row, index) => {
      const transaction_date = parseFlexibleDate(row[dateColumn]);
      const note = noteColumn ? row[noteColumn] : '';

      let amount = NaN;
      let type = null;

      if (amountMode === 'single') {
        const raw = parseAmount(row[amountColumn]);
        if (!Number.isNaN(raw) && raw !== 0) {
          const signed = flipSign ? -raw : raw;
          amount = Math.abs(signed);
          type = signed >= 0 ? 'income' : 'expense';
        }
      } else {
        const debit = parseAmount(row[debitColumn]);
        const credit = parseAmount(row[creditColumn]);
        if (!Number.isNaN(debit) && debit > 0) {
          amount = debit;
          type = 'expense';
        } else if (!Number.isNaN(credit) && credit > 0) {
          amount = credit;
          type = 'income';
        }
      }

      const errors = [];
      if (!transaction_date) errors.push('unrecognized date');
      if (!type || Number.isNaN(amount) || amount <= 0) errors.push('missing/invalid amount');

      return { key: index, transaction_date, amount, type, note, valid: errors.length === 0, errors };
    });
  }, [fileKind, pdfRows, rows, dateColumn, noteColumn, amountMode, amountColumn, flipSign, debitColumn, creditColumn]);

  const validRows = parsedTransactions.filter((r) => r.valid);

  const handleImport = async () => {
    setImporting(true);
    try {
      const response = await apiClient.post('/transactions/import', {
        account_id: accountId,
        category_id: categoryId || null,
        transactions: validRows.map((r) => ({
          amount: r.amount,
          type: r.type,
          transaction_date: r.transaction_date,
          note: r.note,
        })),
      });
      showToast(`Imported ${response.data.imported} transactions`);
      onImported();
      onClose();
    } catch (err) {
      showToast(err.response?.data?.error || 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal title="Import bank statement (CSV or PDF)" onClose={onClose} wide>
      <div className="import-steps">
        {[1, 2, 3].map((n) => (
          <div key={n} className={`import-step${step >= n ? ' active' : ''}`} />
        ))}
      </div>

      {step === 1 && (
        <div className="import-form">
          <label>Bank statement file (.csv or .pdf)</label>
          <input type="file" accept=".csv,.pdf" onChange={handleFileChange} />
          {parsing && <p className="import-summary">Reading PDF...</p>}
          {fileKind === 'pdf' && !parsing && pdfRows.length > 0 && (
            <p className="import-summary">
              Found {pdfRows.length} transactions in this PDF - no column mapping needed.
            </p>
          )}
          <label>Import into account</label>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <label>Category (optional, applied to every imported row)</label>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="import-actions">
            <span />
            <button
              className="btn-primary"
              type="button"
              disabled={!file || !accountId || parsing}
              onClick={() => setStep(fileKind === 'pdf' ? 3 : 2)}
            >
              {fileKind === 'pdf' ? 'Next: Preview' : 'Next: Map columns'}
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="import-form">
          <label>Which column is the date?</label>
          <select value={dateColumn} onChange={(e) => setDateColumn(e.target.value)}>
            <option value="">Select column</option>
            {headers.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
          <label>Which column is the description/note? (optional)</label>
          <select value={noteColumn} onChange={(e) => setNoteColumn(e.target.value)}>
            <option value="">None</option>
            {headers.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>

          <label>How are amounts represented?</label>
          <div className="import-radio-group">
            <label>
              <input
                type="radio"
                checked={amountMode === 'single'}
                onChange={() => setAmountMode('single')}
              />
              One amount column (+/-)
            </label>
            <label>
              <input
                type="radio"
                checked={amountMode === 'debit_credit'}
                onChange={() => setAmountMode('debit_credit')}
              />
              Separate Debit/Credit columns
            </label>
          </div>

          {amountMode === 'single' ? (
            <>
              <label>Amount column</label>
              <select value={amountColumn} onChange={(e) => setAmountColumn(e.target.value)}>
                <option value="">Select column</option>
                {headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <div className="import-radio-group">
                <label>
                  <input type="checkbox" checked={flipSign} onChange={(e) => setFlipSign(e.target.checked)} />
                  Flip sign (my bank shows expenses as positive numbers)
                </label>
              </div>
            </>
          ) : (
            <>
              <label>Debit / Withdrawal column</label>
              <select value={debitColumn} onChange={(e) => setDebitColumn(e.target.value)}>
                <option value="">Select column</option>
                {headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <label>Credit / Deposit column</label>
              <select value={creditColumn} onChange={(e) => setCreditColumn(e.target.value)}>
                <option value="">Select column</option>
                {headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </>
          )}

          <div className="import-actions">
            <button className="btn-ghost" type="button" onClick={() => setStep(1)}>
              Back
            </button>
            <button
              className="btn-primary"
              type="button"
              disabled={!dateColumn || (amountMode === 'single' ? !amountColumn : !debitColumn && !creditColumn)}
              onClick={() => setStep(3)}
            >
              Next: Preview
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div>
          <div className="import-summary">
            {validRows.length} of {parsedTransactions.length} rows will be imported.
            {parsedTransactions.length > validRows.length &&
              ` ${parsedTransactions.length - validRows.length} row(s) will be skipped due to unrecognized dates or amounts.`}
          </div>
          <div className="import-preview-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Amount</th>
                  <th>Note</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {parsedTransactions.map((r) => (
                  <tr key={r.key} className={r.valid ? '' : 'import-row-invalid'}>
                    <td>{r.transaction_date || '-'}</td>
                    <td>{r.type || '-'}</td>
                    <td>{Number.isNaN(r.amount) ? '-' : formatCurrency(r.amount)}</td>
                    <td>{r.note}</td>
                    <td>{r.valid ? 'OK' : r.errors.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="import-actions">
            <button className="btn-ghost" type="button" onClick={() => setStep(fileKind === 'pdf' ? 1 : 2)}>
              Back
            </button>
            <button
              className="btn-primary"
              type="button"
              disabled={validRows.length === 0 || importing}
              onClick={handleImport}
            >
              {importing ? 'Importing...' : `Import ${validRows.length} transactions`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
