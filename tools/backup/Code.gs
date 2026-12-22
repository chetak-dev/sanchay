/**
 * Sanchay — automatic daily backup of the Firestore database to Google Drive,
 * plus a deliberately hard, Site-Admin-only restore.
 *
 * Runs as chetakkumarpradhan@gmail.com (project role: Cloud Datastore User).
 * Setup: paste this file + appsscript.json into a new Apps Script project, run `setup` once.
 */

const PROJECT_ID = 'bam-accounts-app';
const SITE_ADMIN = 'chetakkumarpradhan@gmail.com';
const API = 'https://firestore.googleapis.com/v1/';
const DOCS = 'projects/' + PROJECT_ID + '/databases/(default)/documents';
const FOLDER_NAME = 'Sanchay Backups';
const FILE_PREFIX = 'Sanchay backup ';
const KEEP_DAYS = 7;       // backups (.json.gz + .xlsx) of the newest 7 days are kept; older ones are deleted
const BACKUP_HOUR = 2;     // 2 AM India time
// Sanchay keeps sub-collections only under top-level documents (organizations/{id}/..., meta/backup/...).
// Checking every record for sub-collections would make the run far slower than Apps Script allows.
const SUBCOLLECTION_DEPTH = 1;
const SUMMARY_HOUR = 8;    // monthly summary email: 1st of the month, 8 AM India time
const READABLE_NAME = 'Sanchay — readable copy (updated nightly)';

/* ---------------- Restore settings (Site Admin edits these, see restorePreview) ---------------- */
// Name of the backup file in the "Sanchay Backups" Drive folder, e.g. 'Sanchay backup 2026-12-14.json.gz'.
const RESTORE_FILE = '';
// What to restore: a document path. Everything at and under it is restored, e.g.
//   'organizations/AbC123'                       -> one whole organization (entries, devotees, payments, ...)
//   'organizations/AbC123/transactions/XyZ789'   -> one single record
const RESTORE_PATH = '';
// Paste the code printed by restorePreview here, then run restoreApply.
const RESTORE_CONFIRM = '';

/* ======================================== Setup ======================================== */

/** Run once: creates the daily 2 AM backup trigger and the monthly summary trigger, and takes the first backup. */
function setup() {
  assertSiteAdmin_();
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'dailyBackup' || t.getHandlerFunction() === 'monthlySummary')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyBackup').timeBased().everyDays(1).atHour(BACKUP_HOUR).inTimezone('Asia/Kolkata').create();
  ScriptApp.newTrigger('monthlySummary').timeBased().onMonthDay(1).atHour(SUMMARY_HOUR).inTimezone('Asia/Kolkata').create();
  const r = dailyBackup();
  Logger.log('Daily backup scheduled at %s:00 IST, monthly summary on the 1st at %s:00. First backup: %s (%s documents).', BACKUP_HOUR, SUMMARY_HOUR, r.name, r.count);
}

/* ======================================== Backup ======================================== */

/** Trigger entry point: backs up everything, prunes old files, records status, emails on failure. */
function dailyBackup() {
  let r;
  try {
    r = backupTo_(FILE_PREFIX + today_());
  } catch (e) {
    try { writeStatus_({ ok: false, at: new Date(), error: String(e && e.message || e).slice(0, 500) }); } catch (ignored) { /* report the original error below */ }
    MailApp.sendEmail(SITE_ADMIN, 'Sanchay: BACKUP FAILED — please check',
      'Hare Krishna,\n\nToday\'s automatic backup failed:\n\n' + (e && e.stack || e) + '\n\nOpen the Apps Script project and run dailyBackup to retry.');
    throw e;
  }
  // The spreadsheet copy is extra: if it fails, the JSON backup above is still safe, and the Site Admin is told.
  let sheet = null, sheetError = '';
  try { sheet = writeReadable_(r.docs, FILE_PREFIX + today_()); }
  catch (e) {
    sheetError = String(e && e.message || e).slice(0, 300);
    MailApp.sendEmail(SITE_ADMIN, 'Sanchay: Excel copy failed (data backup is fine)',
      'Hare Krishna,\n\nThe JSON backup ' + r.name + ' was saved, but the readable spreadsheet/Excel copy failed:\n\n' + (e && e.stack || e));
  }
  pruneOld_();
  writeStatus_({ ok: true, at: new Date(), file: r.name, count: r.count, bytes: r.bytes,
    sheetUrl: sheet ? sheet.url : '', xlsx: sheet ? sheet.xlsx : '', sheetError: sheetError });
  if (new Date().getDay() === 0) {
    MailApp.sendEmail(SITE_ADMIN, 'Sanchay: weekly backup report — all good',
      'Hare Krishna,\n\nThe daily backups are running. Latest: ' + r.name + ' (' + r.count + ' records)' + (sheet ? ' and ' + sheet.xlsx : '') + '.\n' +
      'Folder: ' + folder_().getUrl() + (sheet ? '\nReadable copy: ' + sheet.url : '') + '\n\nAll glories to Srila Prabhupada!');
  }
  return { name: r.name, count: r.count, bytes: r.bytes, xlsx: sheet ? sheet.xlsx : '' };
}

/** Writes a gzipped JSON snapshot of the whole database into the backup folder. */
function backupTo_(name) {
  const docs = dumpAll_();
  const data = { app: 'Sanchay', format: 'firestore-rest-v1', project: PROJECT_ID, createdAt: new Date().toISOString(), count: docs.length, docs: docs };
  const json = JSON.stringify(data);
  const blob = Utilities.gzip(Utilities.newBlob(json, 'application/json', name + '.json'), name + '.json.gz');
  const file = folder_().createFile(blob);
  return { name: file.getName(), id: file.getId(), count: docs.length, bytes: json.length, docs: docs };
}

/** Every document in every collection and sub-collection, in Firestore's own typed format. */
function dumpAll_() {
  const out = [];
  collectionIds_(DOCS).forEach(c => dumpCollection_(c, out));
  return out;
}

function dumpCollection_(collPath, out) {
  let pageToken = '';
  do {
    const r = api_('get', DOCS + '/' + collPath + '?pageSize=300&showMissing=true' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''));
    (r.documents || []).forEach(d => {
      const path = rel_(d.name);
      // "Missing" documents have no data of their own but may still hold sub-collections.
      if (d.fields || d.createTime) out.push({ path: path, fields: d.fields || {}, createTime: d.createTime, updateTime: d.updateTime });
      if (path.split('/').length / 2 <= SUBCOLLECTION_DEPTH) collectionIds_(DOCS + '/' + path).forEach(sub => dumpCollection_(path + '/' + sub, out));
    });
    pageToken = r.nextPageToken || '';
  } while (pageToken);
}

function collectionIds_(parent) {
  const ids = [];
  let pageToken = '';
  do {
    const r = api_('post', parent + ':listCollectionIds', pageToken ? { pageSize: 100, pageToken: pageToken } : { pageSize: 100 });
    (r.collectionIds || []).forEach(id => ids.push(id));
    pageToken = r.nextPageToken || '';
  } while (pageToken);
  return ids;
}

/** Keeps the backups of the newest KEEP_DAYS days and permanently deletes older ones, so Drive space stays small. */
function pruneOld_() {
  const files = [];
  const it = folder_().getFiles();
  while (it.hasNext()) {
    const f = it.next();
    const m = /^Sanchay backup (\d{4}-\d{2}-\d{2})\.(json\.gz|xlsx)$/.exec(f.getName());
    if (m) files.push({ f: f, day: m[1] });
  }
  const keep = {};
  files.map(x => x.day).filter((d, i, all) => all.indexOf(d) === i).sort().reverse().slice(0, KEEP_DAYS).forEach(d => { keep[d] = true; });
  files.forEach(x => { if (!keep[x.day]) deleteForever_(x.f); });
}

/** Trash still counts against Drive space, so old backups are removed for good (falls back to the trash). */
function deleteForever_(f) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + f.getId(), {
    method: 'delete', headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) f.setTrashed(true);
}

/** Status shown to the Site Admin in the app (Account → Backup). */
function writeStatus_(s) {
  const fields = { ok: { booleanValue: s.ok }, at: { timestampValue: s.at.toISOString() }, by: { stringValue: 'apps-script' } };
  if (s.file) fields.file = { stringValue: s.file };
  fields.folderUrl = { stringValue: folder_().getUrl() };
  if (s.count !== undefined) fields.count = { integerValue: String(s.count) };
  if (s.bytes !== undefined) fields.bytes = { integerValue: String(s.bytes) };
  if (s.error) fields.error = { stringValue: s.error };
  if (s.sheetUrl) fields.sheetUrl = { stringValue: s.sheetUrl };
  if (s.xlsx) fields.xlsx = { stringValue: s.xlsx };
  if (s.sheetError) fields.sheetError = { stringValue: s.sheetError };
  api_('patch', DOCS + '/meta/backup', { fields: fields });
}

/* ======================================== Restore ======================================== */

/**
 * Step 1 (safe, changes nothing): compares RESTORE_FILE with the live data under RESTORE_PATH
 * and prints exactly what would change, plus a one-time code valid for 15 minutes.
 */
function restorePreview() {
  assertSiteAdmin_();
  const plan = planRestore_();
  const code = 'RESTORE-' + Math.floor(1000 + Math.random() * 9000);
  PropertiesService.getUserProperties().setProperty('restore', JSON.stringify({
    code: code, file: RESTORE_FILE, path: RESTORE_PATH, until: Date.now() + 15 * 60 * 1000,
  }));
  Logger.log([
    'RESTORE PREVIEW — nothing has been changed.',
    'Backup file : ' + RESTORE_FILE + ' (taken ' + plan.backupAt + ')',
    'Restore path: ' + RESTORE_PATH,
    '',
    'Will bring back (missing now)      : ' + plan.missing.length,
    'Will reset to the backup version   : ' + plan.changed.length,
    'Already identical (no change)      : ' + plan.same,
    'Newer records NOT in backup (kept) : ' + plan.newer.length,
    '',
    plan.missing.slice(0, 20).map(p => '  + ' + p).join('\n'),
    plan.changed.slice(0, 20).map(p => '  ~ ' + p).join('\n'),
    plan.touchesBalance ? '\nNOTE: entries change but the organization document is not in scope, so its running balance may need a refresh.' : '',
    '',
    'To apply: set RESTORE_CONFIRM = \'' + code + '\' at the top of this file, save, and run restoreApply within 15 minutes.',
  ].join('\n'));
  return { code: code, missing: plan.missing.length, changed: plan.changed.length };
}

/** Step 2: applies the previewed restore. Takes a safety backup first. */
function restoreApply() {
  assertSiteAdmin_();
  const saved = JSON.parse(PropertiesService.getUserProperties().getProperty('restore') || 'null');
  if (!saved || saved.code !== RESTORE_CONFIRM || !RESTORE_CONFIRM) throw new Error('Confirmation code does not match. Run restorePreview first and copy its code into RESTORE_CONFIRM.');
  if (Date.now() > saved.until) throw new Error('Confirmation code expired. Run restorePreview again.');
  if (saved.file !== RESTORE_FILE || saved.path !== RESTORE_PATH) throw new Error('RESTORE_FILE or RESTORE_PATH changed after the preview. Run restorePreview again.');
  PropertiesService.getUserProperties().deleteProperty('restore');

  const plan = planRestore_();
  const safety = backupTo_(FILE_PREFIX + 'BEFORE-RESTORE ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HHmm'));
  const writes = plan.missing.concat(plan.changed).map(p => ({ update: { name: DOCS + '/' + p, fields: plan.backup[p].fields } }));
  for (let i = 0; i < writes.length; i += 400) api_('post', DOCS + ':commit', { writes: writes.slice(i, i + 400) });

  writeRestoreLog_(saved, writes.length, safety.name);
  MailApp.sendEmail(SITE_ADMIN, 'Sanchay: data restored',
    'Hare Krishna,\n\n' + writes.length + ' records under "' + RESTORE_PATH + '" were restored from ' + RESTORE_FILE +
    '.\nA safety backup of the data just before the restore was saved as ' + safety.name + '.');
  Logger.log('Restored %s records. Safety backup: %s', writes.length, safety.name);
  return { written: writes.length, safety: safety.name };
}

function planRestore_() {
  if (!RESTORE_FILE || !RESTORE_PATH) throw new Error('Set RESTORE_FILE and RESTORE_PATH at the top of the file first.');
  if (!/^[^/]+\/[^/]+(\/[^/]+\/[^/]+)*$/.test(RESTORE_PATH)) throw new Error('RESTORE_PATH must be a document path like organizations/AbC123');
  const files = folder_().getFilesByName(RESTORE_FILE);
  if (!files.hasNext()) throw new Error('Backup file not found in "' + FOLDER_NAME + '": ' + RESTORE_FILE);
  const data = JSON.parse(Utilities.ungzip(files.next().getBlob()).getDataAsString());
  if (data.format !== 'firestore-rest-v1' || data.project !== PROJECT_ID) throw new Error('Not a Sanchay automatic backup of ' + PROJECT_ID);

  const inScope = p => p === RESTORE_PATH || p.indexOf(RESTORE_PATH + '/') === 0;
  const backup = {};
  data.docs.filter(d => inScope(d.path)).forEach(d => { backup[d.path] = d; });
  if (!Object.keys(backup).length) throw new Error('Nothing under ' + RESTORE_PATH + ' in this backup.');

  const live = {};
  liveUnder_(RESTORE_PATH).forEach(d => { live[d.path] = d; });
  const plan = { backup: backup, backupAt: data.createdAt, missing: [], changed: [], same: 0, newer: [] };
  Object.keys(backup).forEach(p => {
    if (!live[p]) plan.missing.push(p);
    else if (canon_(live[p].fields) !== canon_(backup[p].fields)) plan.changed.push(p);
    else plan.same++;
  });
  Object.keys(live).forEach(p => { if (!backup[p]) plan.newer.push(p); });
  plan.touchesBalance = RESTORE_PATH.split('/').length > 2 && plan.missing.concat(plan.changed).some(p => p.indexOf('/transactions/') > 0);
  return plan;
}

/** Live documents at and under a document path. */
function liveUnder_(docPath) {
  const out = [];
  try {
    const d = api_('get', DOCS + '/' + docPath);
    out.push({ path: docPath, fields: d.fields || {} });
  } catch (e) {
    if (String(e.message).indexOf('-> 404') < 0) throw e;
  }
  collectionIds_(DOCS + '/' + docPath).forEach(c => dumpCollection_(docPath + '/' + c, out));
  return out;
}

function writeRestoreLog_(saved, count, safetyName) {
  api_('post', DOCS + '/meta/backup/restores', { fields: {
    at: { timestampValue: new Date().toISOString() }, file: { stringValue: saved.file }, path: { stringValue: saved.path },
    count: { integerValue: String(count) }, safety: { stringValue: safetyName }, by: { stringValue: Session.getActiveUser().getEmail() },
  } });
}

/* ======================================== Monthly summary email ======================================== */

/**
 * Trigger entry point (1st of the month): emails last month's figures for every organization to the
 * addresses the Site Admin saved in the app (Account → Monthly summary email → settings/notify).
 */
function monthlySummary() {
  const settings = plainDoc_('settings/notify');
  const emails = settings && settings.monthly === true && Array.isArray(settings.emails) ? settings.emails.filter(e => /@/.test(e)) : [];
  if (!emails.length) { Logger.log('Monthly summary is off or has no recipients.'); return { sent: 0 }; }
  const period = shiftPeriod_(periodOf_(new Date()), -1);
  const orgs = plainList_('organizations').filter(o => !o.deleted).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const parts = orgs.map(o => summarize_(period, o,
    plainList_('organizations/' + o.id + '/transactions'), plainList_('organizations/' + o.id + '/tenants'),
    plainList_('organizations/' + o.id + '/rentPayments'), plainList_('organizations/' + o.id + '/reportLocks')));
  const label = periodLabel_(period);
  MailApp.sendEmail({ to: emails.join(','), subject: 'Sanchay: ' + label + ' summary', htmlBody: summaryHtml_(label, parts), body: summaryText_(label, parts), name: 'Sanchay' });
  Logger.log('Monthly summary for %s sent to %s.', label, emails.join(', '));
  return { sent: emails.length, period: period, orgs: parts.length };
}

/** Figures for one organization and month (same maths as the app). */
function summarize_(period, org, txs, tenants, payments, locks) {
  const live = txs.filter(t => !t.deleted && !t.pending);
  const ledger = live.filter(t => !t.monthlyKind);
  const signed = t => (t.type === 'credit' ? 1 : -1) * Number(t.amount || 0);
  const inMonth = ledger.filter(t => t.date && periodOf_(t.date) === period);
  const cashIn = inMonth.filter(t => t.type === 'credit').reduce((a, t) => a + Number(t.amount || 0), 0);
  const cashOut = inMonth.filter(t => t.type !== 'credit').reduce((a, t) => a + Number(t.amount || 0), 0);
  const closing = ledger.filter(t => t.date && periodOf_(t.date) <= period).reduce((a, t) => a + signed(t), 0);
  const bill = kind => live.filter(t => t.monthlyKind === kind && t.date && periodOf_(t.date) === period).reduce((a, t) => a + Number(t.amount || 0), 0);
  const startOf = t => t.startPeriod || (t.startDate ? periodOf_(t.startDate) : '9999-99');
  const owes = t => !t.deleted && startOf(t) <= period && (t.active !== false || (t.endPeriod && period <= t.endPeriod));
  const paid = id => payments.filter(p => p.tenantId === id && p.period === period).reduce((a, p) => a + Number(p.amount || 0), 0);
  const due = tenants.filter(owes);
  const unpaid = due.filter(t => paid(t.id) <= 0).map(t => ({ name: t.name, rent: Number(t.monthlyRent || 0) }));
  const lock = locks.find(l => l.id === period);
  return { name: org.name, cashIn: cashIn, cashOut: cashOut, closing: closing, houseRent: bill('house_rent'), elecBill: bill('elec_bill'),
    expected: due.reduce((a, t) => a + Number(t.monthlyRent || 0), 0), collected: payments.filter(p => p.period === period).reduce((a, p) => a + Number(p.amount || 0), 0),
    unpaid: unpaid, closed: !!(lock && lock.locked) };
}

function summaryHtml_(label, parts) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const row = (k, v, c) => '<tr><td style="padding:6px 10px;color:#5F6878">' + k + '</td><td style="padding:6px 10px;text-align:right;font-weight:600;color:' + (c || '#1D2433') + '">' + v + '</td></tr>';
  return '<div style="font-family:Segoe UI,Roboto,Arial,sans-serif;max-width:560px;color:#1D2433">' +
    '<div style="background:#0E4DA4;color:#fff;padding:16px 18px;border-radius:12px 12px 0 0"><div style="font-style:italic;color:#FFE7A8">Hare Krishna</div>' +
    '<div style="font-size:20px;font-weight:700">' + esc(label) + ' summary</div><div style="opacity:.85">ISKCON Brahmapur · Sanchay</div></div>' +
    parts.map(p => '<div style="border:1px solid #E6E9EE;border-top:0;padding:12px 8px"><div style="font-size:16px;font-weight:700;padding:0 10px 6px">' + esc(p.name) +
      ' <span style="font-size:12px;font-weight:600;color:' + (p.closed ? '#1E8E3E' : '#B26A00') + '">' + (p.closed ? 'CLOSED' : 'NOT CLOSED YET') + '</span></div>' +
      '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
      row('Cash in', inr_(p.cashIn), '#1E8E3E') + row('Cash out', inr_(p.cashOut), '#D32F2F') +
      (p.houseRent ? row('House rent', inr_(p.houseRent), '#D32F2F') : '') + (p.elecBill ? row('Electricity bill', inr_(p.elecBill), '#D32F2F') : '') +
      row('Cash in hand at month end', inr_(p.closing)) +
      (p.expected ? row('Rent collected', inr_(p.collected) + ' of ' + inr_(p.expected)) : '') + '</table>' +
      (p.unpaid.length ? '<div style="padding:6px 10px;font-size:13px;color:#D32F2F">Rent not received: ' + p.unpaid.map(u => esc(u.name) + ' (' + inr_(u.rent) + ')').join(', ') + '</div>' : '') +
      '</div>').join('') +
    '<p style="font-size:13px;color:#5F6878">Open Sanchay for details: <a href="https://sanchay.web.app">sanchay.web.app</a></p>' +
    '<p style="font-style:italic">All glories to Srila Prabhupada!</p></div>';
}

function summaryText_(label, parts) {
  return 'Hare Krishna\n\n' + label + ' summary\n\n' + parts.map(p => p.name + (p.closed ? ' (closed)' : ' (not closed yet)') +
    '\n  Cash in ' + inr_(p.cashIn) + '\n  Cash out ' + inr_(p.cashOut) + '\n  Cash in hand ' + inr_(p.closing) +
    (p.expected ? '\n  Rent collected ' + inr_(p.collected) + ' of ' + inr_(p.expected) : '') +
    (p.unpaid.length ? '\n  Rent not received: ' + p.unpaid.map(u => u.name).join(', ') : '')).join('\n\n') +
    '\n\nhttps://sanchay.web.app\nAll glories to Srila Prabhupada!';
}

/** ₹ with Indian digit grouping (1,23,45,678). */
function inr_(v) {
  const neg = v < 0, n = Math.abs(Math.round(v * 100) / 100);
  const [i, f] = n.toFixed(2).split('.');
  const head = i.length > 3 ? i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + i.slice(-3) : i;
  return (neg ? '\u2212' : '') + '\u20b9 ' + head + (f === '00' ? '' : '.' + f);
}
const periodOf_ = d => Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM');
function shiftPeriod_(p, n) { const y = +p.slice(0, 4), m = +p.slice(5) - 1 + n; const d = new Date(y, m, 1); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
const MONTHS_ = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const periodLabel_ = p => MONTHS_[+p.slice(5) - 1] + ' ' + p.slice(0, 4);

/** Firestore REST typed values -> plain JS values. */
function plain_(v) {
  if (!v || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return plainFields_(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(plain_);
  return null;
}
function plainFields_(f) { const o = {}; Object.keys(f).forEach(k => { o[k] = plain_(f[k]); }); return o; }
function plainDoc_(path) {
  try { return plainFields_(api_('get', DOCS + '/' + path).fields || {}); }
  catch (e) { if (String(e.message).indexOf('-> 404') >= 0) return null; throw e; }
}
function plainList_(coll) {
  const out = [];
  let pageToken = '';
  do {
    const r = api_('get', DOCS + '/' + coll + '?pageSize=300' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''));
    (r.documents || []).forEach(d => { const o = plainFields_(d.fields || {}); o.id = d.name.slice(d.name.lastIndexOf('/') + 1); out.push(o); });
    pageToken = r.nextPageToken || '';
  } while (pageToken);
  return out;
}

/* ======================================== Readable copy (Google Sheet + Excel) ======================================== */

/**
 * Rebuilds one Google Sheet with plain tables (summary, members, and per organization: cashbook, rent, devotees)
 * and saves an .xlsx copy next to the JSON backup. Usable directly in Excel if the app is ever unavailable.
 */
function writeReadable_(docs, baseName) {
  const tables = readableTables_(docs, new Date());
  const ss = readableSpreadsheet_();
  ss.setSpreadsheetTimeZone('Asia/Kolkata');
  const keep = {};
  tables.forEach((t, i) => {
    let sh = ss.getSheetByName(t.name);
    if (!sh) sh = ss.insertSheet(t.name, i);
    keep[t.name] = true;
    sh.clear();
    const values = [t.header].concat(t.rows);
    sh.getRange(1, 1, values.length, t.header.length).setValues(values);
    sh.getRange(1, 1, 1, t.header.length).setFontWeight('bold').setBackground('#E8F0FB');
    sh.setFrozenRows(1);
    (t.money || []).forEach(c => sh.getRange(2, c + 1, Math.max(t.rows.length, 1), 1).setNumberFormat('#,##0.00'));
    (t.dates || []).forEach(c => sh.getRange(2, c + 1, Math.max(t.rows.length, 1), 1).setNumberFormat('dd-mmm-yyyy'));
    sh.autoResizeColumns(1, t.header.length);
  });
  ss.getSheets().forEach(sh => { if (!keep[sh.getName()]) ss.deleteSheet(sh); });
  SpreadsheetApp.flush();
  const res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('Excel export failed: HTTP ' + res.getResponseCode());
  const xlsx = folder_().createFile(res.getBlob().setName(baseName + '.xlsx'));
  return { url: ss.getUrl(), xlsx: xlsx.getName() };
}

/** The single readable Google Sheet, kept in the backup folder (created on first use). */
function readableSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('readableId');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { Logger.log('Readable copy missing, creating a new one: ' + e); } }
  const ss = SpreadsheetApp.create(READABLE_NAME);
  DriveApp.getFileById(ss.getId()).moveTo(folder_());
  props.setProperty('readableId', ss.getId());
  return ss;
}

/** Plain tables built from the raw backup documents (pure; same maths as the app). */
function readableTables_(docs, now) {
  const coll = {};
  docs.forEach(d => {
    const parts = d.path.split('/');
    if (parts.length % 2) return;
    const key = parts.slice(0, -1).join('/');
    const o = plainFields_(d.fields || {}); o.id = parts[parts.length - 1];
    (coll[key] = coll[key] || []).push(o);
  });
  const users = coll['users'] || [];
  const nameOf = uid => { const u = users.find(x => x.id === uid); return u ? (u.displayName || u.email || '') : ''; };
  const orgs = (coll['organizations'] || []).filter(o => !o.deleted).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const cur = periodOf_(now);
  const used = {};
  const sheetName = (org, what) => {
    let n = (String(org).replace(/[\[\]:*?/\\]/g, ' ').trim().slice(0, 70) || 'Organization') + ' \u00b7 ' + what;
    for (let i = 2; used[n]; i++) n = n.replace(/ \(\d+\)$/, '') + ' (' + i + ')';
    used[n] = true;
    return n;
  };

  const summary = { name: 'Summary', header: ['Organization', 'Month', 'Cash in', 'Cash out', 'House rent', 'Electricity bill', 'Cash in hand (month end)',
    'Rent due', 'Rent received', 'Month closed'], rows: [], money: [2, 3, 4, 5, 6, 7, 8] };
  const per = [];
  orgs.forEach(o => {
    const base = 'organizations/' + o.id;
    const txs = (coll[base + '/transactions'] || []).filter(t => !t.deleted && t.date instanceof Date).sort((a, b) => a.date - b.date);
    const tenants = (coll[base + '/tenants'] || []).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const pays = (coll[base + '/rentPayments'] || []).sort((a, b) => String(a.period).localeCompare(String(b.period)));
    const locks = coll[base + '/reportLocks'] || [];
    const tenantName = id => { const t = tenants.find(x => x.id === id); return t ? t.name : '(removed devotee)'; };

    const catName = id => { const c = (coll[base + '/categories'] || []).find(x => x.id === id); return c ? c.name : ''; };
    let bal = 0;
    const cash = { name: sheetName(o.name, 'Cashbook'), header: ['Date', 'Time', 'Details', 'Cash in', 'Cash out', 'Balance', 'Note', 'Entered by', 'Category', 'Verified'],
      rows: [], money: [3, 4, 5], dates: [0] };
    txs.forEach(t => {
      const counted = !t.pending && !t.monthlyKind;
      if (counted) bal += (t.type === 'credit' ? 1 : -1) * Number(t.amount || 0);
      cash.rows.push([t.date, Utilities.formatDate(t.date, 'Asia/Kolkata', 'HH:mm'), t.note || '', t.type === 'credit' ? Number(t.amount || 0) : '',
        t.type === 'credit' ? '' : Number(t.amount || 0), counted ? Math.round(bal * 100) / 100 : '',
        t.pending ? 'Awaiting approval (not counted)' : t.monthlyKind === 'house_rent' ? 'House rent (monthly bill, not in cash balance)'
          : t.monthlyKind === 'elec_bill' ? 'Electricity bill (monthly bill, not in cash balance)' : '', nameOf(t.createdBy),
        catName(t.categoryId), t.verified === false ? 'Not yet' : 'Yes' + (t.verifiedByName ? ' (' + t.verifiedByName + ')' : '')]);
    });

    const rent = { name: sheetName(o.name, 'Rent'), header: ['Devotee', 'For month', 'Amount', 'Received on', 'Paid by', 'Receipt no.', 'Remarks'],
      rows: pays.map(p => [tenantName(p.tenantId), periodLabel_(String(p.period || '')), Number(p.amount || 0), p.date instanceof Date ? p.date : '', p.mode || '', p.receiptNo || '', p.note || '']),
      money: [2], dates: [3] };

    const startOf = t => t.startPeriod || (t.startDate instanceof Date ? periodOf_(t.startDate) : cur);
    const owes = (t, p) => !t.deleted && startOf(t) <= p && (t.active !== false || (t.endPeriod && p <= t.endPeriod));
    const paidFor = (id, p) => pays.some(x => x.tenantId === id && x.period === p && Number(x.amount || 0) > 0);
    const devotees = { name: sheetName(o.name, 'Devotees'), header: ['Name', 'Monthly rent', 'Starts from', 'Status', 'Left on', 'Phone', 'Months unpaid', 'Rent due now'],
      rows: [], money: [1, 7], dates: [4] };
    tenants.forEach(t => {
      const unpaid = [];
      for (let p = startOf(t), g = 0; p <= cur && g < 600; p = shiftPeriod_(p, 1), g++) if (owes(t, p) && !paidFor(t.id, p)) unpaid.push(p);
      devotees.rows.push([t.name || '', Number(t.monthlyRent || 0), periodLabel_(startOf(t)), t.deleted ? 'Deleted' : t.active === false ? 'Left' : 'Active',
        t.endDate instanceof Date ? t.endDate : '', t.phone || '', unpaid.map(periodLabel_).join(', '), unpaid.length * Number(t.monthlyRent || 0)]);
    });

    const months = {};
    txs.forEach(t => { months[periodOf_(t.date)] = true; });
    pays.forEach(p => { if (p.period) months[p.period] = true; });
    let run = 0;
    Object.keys(months).filter(p => p <= cur).sort().forEach(p => {
      const inM = txs.filter(t => periodOf_(t.date) === p && !t.pending);
      const sum = f => inM.filter(f).reduce((a, t) => a + Number(t.amount || 0), 0);
      const cIn = sum(t => !t.monthlyKind && t.type === 'credit'), cOut = sum(t => !t.monthlyKind && t.type !== 'credit');
      run += cIn - cOut;
      const lock = locks.find(l => l.id === p);
      summary.rows.push([o.name, periodLabel_(p), cIn, cOut, sum(t => t.monthlyKind === 'house_rent'), sum(t => t.monthlyKind === 'elec_bill'), Math.round(run * 100) / 100,
        tenants.filter(t => owes(t, p)).reduce((a, t) => a + Number(t.monthlyRent || 0), 0),
        pays.filter(x => x.period === p).reduce((a, x) => a + Number(x.amount || 0), 0), lock && lock.locked ? 'Yes' : 'No']);
    });
    per.push(cash);
    if (tenants.length || pays.length) per.push(rent, devotees);
  });

  const orgName = id => { const o = orgs.find(x => x.id === id); return o ? o.name : id; };
  const members = { name: 'Members', header: ['Name', 'Email', 'Role', 'Organizations', 'Disabled', 'Access ends'], rows: users.map(u => [
    u.displayName || '', u.email || '', u.role === 'host' ? 'Site Admin' : u.role === 'admin' ? (u.adminAccess === 'audit' ? 'Auditor' : 'Org Admin (' + (u.adminAccess || 'view') + ')') : u.role === 'user' ? 'Member' : 'No access',
    u.role === 'host' ? 'All' : u.role === 'admin' ? (u.adminAccess === 'audit' || u.adminAccess === 'edit' ? (u.adminOrgIds || []).map(orgName).join(', ') : 'All (view)')
      : Object.keys(u.orgAccess || {}).map(id => orgName(id) + ' (' + ['view'].concat(['create', 'update', 'delete'].filter(k => u.orgAccess[id][k]).map(k => ({ create: 'add', update: 'edit', delete: 'delete' })[k])).join('/') + ')').join(', '),
    u.disabled ? 'Yes' : '', u.accessUntil instanceof Date ? u.accessUntil : '']), dates: [5] };
  const about = { name: 'About this file', header: ['Sanchay readable backup'], rows: [
    ['Made ' + Utilities.formatDate(now, 'Asia/Kolkata', 'dd MMM yyyy, HH:mm') + ' IST from the live data.'],
    ['Cashbook: every entry in date order with the running cash balance. House rent and electricity are monthly bills and are not part of the cash balance.'],
    ['Entries awaiting approval are listed but not counted. Deleted entries are not listed (they are kept in the JSON backup).'],
    ['To restore data into the app, use the JSON backup with restorePreview / restoreApply in the Apps Script project, not this file.'],
  ] };
  return [summary].concat(per, [members, about]);
}

/* ======================================== Helpers ======================================== */

function api_(method, path, body) {
  const res = UrlFetchApp.fetch(API + path, {
    method: method,
    contentType: 'application/json',
    payload: body ? JSON.stringify(body) : undefined,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJECT_ID },
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode(), text = res.getContentText();
  if (code === 403 && text.indexOf('ACCESS_TOKEN_SCOPE_INSUFFICIENT') >= 0) {
    throw new Error('This script is missing the Firestore permission. Open Project Settings, tick "Show appsscript.json manifest file in editor", ' +
      'replace appsscript.json with the one from tools/backup (it lists https://www.googleapis.com/auth/datastore), save, then run setup again and allow access.');
  }
  if (code >= 300) throw new Error('Firestore ' + method.toUpperCase() + ' ' + path + ' -> ' + code + ': ' + text.slice(0, 300));
  return text ? JSON.parse(text) : {};
}

function folder_() {
  const it = DriveApp.getFoldersByName(FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
}

function assertSiteAdmin_() {
  const me = Session.getActiveUser().getEmail();
  if (me && me.toLowerCase() !== SITE_ADMIN) throw new Error('Only the Site Admin (' + SITE_ADMIN + ') may run this. You are ' + me + '.');
}

const rel_ = name => name.slice(name.indexOf('/documents/') + '/documents/'.length);
const today_ = () => Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');

/** Order-independent JSON for comparing documents. */
function canon_(v) {
  if (Array.isArray(v)) return '[' + v.map(canon_).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon_(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
