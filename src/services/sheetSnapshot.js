// Lightweight, memory-safe reads of the purchase sheets.
//
// Why this exists: google-spreadsheet v4 keeps EVERY row returned by
// worksheet.getRows() in the worksheet's private _rowCache for the life of
// the process (worksheet objects are long-lived). With LowPrice (~160k rows)
// and Primer (~220k rows) that meant a full copy of both sheets sat in RAM
// permanently, plus a fresh copy for each of the ~12 full re-reads every
// 5 minutes done by alerts/reports. Prod ran at ~1.5 GB RSS.
//
// Everything here reads raw values (getCellsInRange / batchGetCellsInRange),
// which never touches _rowCache, and keeps only what callers need.

import googleSheets from './googleSheets.js';
import { ENV } from '../config/env.js';
import { fetchWithRetry } from '../utils/retry.js';
import { logInfo, logWarn } from '../utils/logging.js';

const ZERO_WIDTH = /[​‌‍﻿]/g;

// Alerts/reports look back at most 30 days (+ today); keep a margin.
const WINDOW_DAYS = 40;
const DEFAULT_MAX_AGE_MS = 60 * 1000;

export function columnLetter(index0) {
  let n = index0 + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export async function ensureHeaders(sheet) {
  try {
    return sheet.headerValues;
  } catch {
    await fetchWithRetry(() => sheet.loadHeaderRow(), 3, 2000);
    return sheet.headerValues;
  }
}

/**
 * Read whole columns by header name. Returns { [name]: string[] } where
 * index i is sheet row i + 2 (row 1 is the header). Missing headers map to [].
 */
export async function readColumns(sheet, names) {
  const headers = await ensureHeaders(sheet);
  const present = names.filter(n => headers.includes(n));
  const result = Object.fromEntries(names.map(n => [n, []]));
  if (present.length === 0) return result;

  const ranges = present.map(n => {
    const L = columnLetter(headers.indexOf(n));
    return `${L}2:${L}`;
  });
  const valueRanges = await fetchWithRetry(() => sheet.batchGetCellsInRange(ranges), 3, 2000);
  present.forEach((n, i) => {
    result[n] = (valueRanges[i] || []).map(r => (r && r[0] != null ? String(r[0]) : ''));
  });
  return result;
}

/**
 * Fetch one real (saveable) row object by row number, verifying it still
 * belongs to the expected customer (rows shift if someone deletes rows).
 */
export async function loadRowAt(sheet, rowNumber, expectedCustomerId) {
  await ensureHeaders(sheet);
  const rows = await fetchWithRetry(() => sheet.getRows({ offset: rowNumber - 2, limit: 1 }), 3, 2000);
  const row = rows[0];
  if (!row) return null;
  if (expectedCustomerId && row.get('Customer ID') !== expectedCustomerId) return null;
  return row;
}

// Read-only stand-in for GoogleSpreadsheetRow: alerts/reports only call get().
class LightRow {
  constructor(index, values, rowNumber) {
    this._index = index;
    this._values = values;
    this.rowNumber = rowNumber;
  }
  get(header) {
    const i = this._index.get(header);
    return i === undefined ? undefined : this._values[i];
  }
}

function rowDateStr(row) {
  const utc = row.get('Created UTC') || '';
  if (utc) return utc.split('T')[0];
  const local = row.get('Created Local (UTC+1)') || row.get('Created Local (UTC-8)') || '';
  if (local) return local.split(' ')[0];
  return '';
}

async function loadRecentFromSheet(sheetName, cutoffStr, firstSeenByAdName) {
  const sheet = await googleSheets.getSheetByName(sheetName);
  const headers = await ensureHeaders(sheet);
  const index = new Map(headers.map((h, i) => [h, i]));
  const lastCol = columnLetter(headers.length - 1);

  // 1) Two narrow columns over the whole sheet: find where the recent window
  //    starts, and track each Ad Name's first-ever sale (needed by the
  //    "first sale of a brand-new creative" alert).
  const cols = await readColumns(sheet, ['Created UTC', 'Ad Name']);
  const dates = cols['Created UTC'];
  const ads = cols['Ad Name'];

  let start = dates.length;
  for (let i = 0; i < dates.length; i++) {
    if (dates[i] && dates[i].slice(0, 10) >= cutoffStr) { start = i; break; }
  }
  if (!headers.includes('Created UTC')) start = 0; // can't narrow — read all

  for (let i = 0; i < ads.length; i++) {
    const name = (ads[i] || '').replace(ZERO_WIDTH, '');
    if (!name || !dates[i]) continue;
    const d = new Date(dates[i]);
    if (isNaN(d)) continue;
    const cur = firstSeenByAdName.get(name);
    if (!cur || d < cur) firstSeenByAdName.set(name, d);
  }

  // 2) Full rows only from the start of the recent window to the end.
  const firstRowNumber = start + 2;
  const values = (await fetchWithRetry(
    () => sheet.getCellsInRange(`A${firstRowNumber}:${lastCol}`), 3, 2000
  )) || [];

  const rows = [];
  values.forEach((v, i) => {
    const row = new LightRow(index, v, firstRowNumber + i);
    if (rowDateStr(row) >= cutoffStr) rows.push(row);
  });
  return rows;
}

let cached = null;    // { rows, failures, firstSeenByAdName, loadedAt }
let inFlight = null;

async function loadSnapshot() {
  const started = Date.now();
  const cutoffStr = new Date(started - WINDOW_DAYS * 86400000).toISOString().slice(0, 10);
  const firstSeenByAdName = new Map();
  const failures = [];
  const rows = [];

  const sheetNames = [
    ['payments', 'payments'],
    ['LowPrice', ENV.STRIPE_LOW_PRICE_SHEET_NAME || 'LowPrice'],
    ['Primer', ENV.PRIMER_SHEET_NAME || 'Primer']
  ];
  for (const [label, name] of sheetNames) {
    try {
      const sheetRows = await loadRecentFromSheet(name, cutoffStr, firstSeenByAdName);
      for (const r of sheetRows) rows.push(r);
    } catch (error) {
      failures.push(label);
      logWarn(`⚠️ Snapshot: could not load ${name} sheet: ${error.message}`);
    }
  }

  logInfo('📸 Sheet snapshot loaded', {
    rows: rows.length,
    windowDays: WINDOW_DAYS,
    failures,
    durationMs: Date.now() - started
  });
  return { rows, failures, firstSeenByAdName, loadedAt: started };
}

/**
 * Recent rows (last WINDOW_DAYS) from payments + LowPrice + Primer, shared by
 * all alerts and reports. Concurrent callers share one load; results are
 * reused for maxAgeMs.
 */
export async function getSheetSnapshot({ maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  if (cached && Date.now() - cached.loadedAt < maxAgeMs) return cached;
  if (!inFlight) {
    inFlight = loadSnapshot()
      .then(snap => { cached = snap; return snap; })
      .finally(() => { inFlight = null; });
  }
  return inFlight;
}

// Force the next getSheetSnapshot() to reload (call after rows were written).
export function invalidateSheetSnapshot() {
  cached = null;
}
