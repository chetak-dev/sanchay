// Tests Code.gs in Node with fake Apps Script services.
//   node test.mjs          -> full offline test against an in-memory Firestore (backup, prune, restore safeguards)
//   node test.mjs --live   -> read-only dump of the REAL database through the same Code.gs logic (no writes allowed)
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(here, 'Code.gs'), 'utf8');
const LIVE = process.argv.includes('--live');

/* ---------------- fake Firestore REST (in memory) ---------------- */
function fakeFirestore(seed) {
  const docs = new Map(Object.entries(seed)); // path -> fields
  const DOCS = 'projects/bam-accounts-app/databases/(default)/documents';
  const childrenColls = parent => [...new Set([...docs.keys()]
    .filter(p => parent === '' ? true : p.startsWith(parent + '/'))
    .map(p => (parent === '' ? p : p.slice(parent.length + 1)).split('/')[0]))];
  const docsIn = coll => [...new Set([...docs.keys()].filter(p => p.startsWith(coll + '/'))
    .map(p => coll + '/' + p.slice(coll.length + 1).split('/')[0]))];
  return {
    docs,
    handle(method, url, body) {
      const u = new URL(url);
      let p = decodeURIComponent(u.pathname.replace('/v1/', ''));
      if (!p.startsWith(DOCS)) return [404, '{}'];
      p = p.slice(DOCS.length).replace(/^\//, '');
      if (method === 'post' && p.endsWith(':listCollectionIds')) {
        const parent = p.replace(':listCollectionIds', '').replace(/^:/, '');
        return [200, JSON.stringify({ collectionIds: childrenColls(parent) })];
      }
      if (method === 'post' && p === ':commit') {
        for (const w of body.writes) docs.set(w.update.name.slice(DOCS.length + 1), w.update.fields);
        return [200, '{}'];
      }
      if (method === 'patch') { docs.set(p, body.fields); return [200, JSON.stringify({ name: DOCS + '/' + p, fields: body.fields })]; }
      if (method === 'post') { const id = 'auto' + docs.size; docs.set(p + '/' + id, body.fields); return [200, '{}']; }
      if (method === 'get') {
        const segs = p.split('/').length;
        if (segs % 2 === 0) return docs.has(p) ? [200, JSON.stringify({ name: DOCS + '/' + p, fields: docs.get(p) })] : [404, '{"error":"nf"}'];
        const list = docsIn(p).map(d => docs.has(d)
          ? { name: DOCS + '/' + d, fields: docs.get(d), createTime: 't', updateTime: 't' }
          : { name: DOCS + '/' + d });          // missing parent with sub-collections
        return [200, JSON.stringify({ documents: list })];
      }
      return [400, '{}'];
    },
  };
}

/* ---------------- fake Apps Script services ---------------- */
function sandbox({ fetchImpl, user = 'chetakkumarpradhan@gmail.com', overrides = {} }) {
  const drive = new Map(); // name -> { bytes, trashed }
  const mails = [];
  const props = new Map();
  const blob = (bytes, name) => ({ getBytes: () => bytes, getName: () => name, getDataAsString: () => Buffer.from(bytes).toString('utf8') });
  const file = name => ({
    getName: () => name, getId: () => 'id-' + name, getBlob: () => blob(drive.get(name).bytes, name),
    setTrashed: v => { drive.get(name).trashed = v; },
  });
  const folder = {
    getUrl: () => 'https://drive/folder',
    createFile: b => { drive.set(b.getName(), { bytes: b.getBytes(), trashed: false }); return file(b.getName()); },
    getFiles: () => { const names = [...drive.keys()].filter(n => !drive.get(n).trashed); let i = 0; return { hasNext: () => i < names.length, next: () => file(names[i++]) }; },
    getFilesByName: n => { const ok = drive.has(n) && !drive.get(n).trashed; let done = !ok; return { hasNext: () => !done, next: () => { done = true; return file(n); } }; },
  };
  let src = SRC;
  for (const [k, v] of Object.entries(overrides)) src = src.replace(new RegExp(`const ${k} = '[^']*';`), `const ${k} = '${v}';`);
  const sheets = new Map(); // sheet name -> rows written
  const range = () => { const r = { setValues: v => { r.v = v; return r; }, setFontWeight: () => r, setBackground: () => r, setNumberFormat: () => r }; return r; };
  const sheetObj = name => ({ getName: () => name, clear() {}, setFrozenRows() {}, autoResizeColumns() {},
    getRange: (row, col, nr) => { const r = range(); const sv = r.setValues; r.setValues = v => { if (row === 1 && nr === v.length) sheets.set(name, v); return sv(v); }; return r; } });
  const spreadsheet = { getId: () => 'ss1', getUrl: () => 'https://docs.google.com/spreadsheets/d/ss1', setSpreadsheetTimeZone() {},
    getSheetByName: n => (sheets.has(n) ? sheetObj(n) : null), insertSheet: n => { sheets.set(n, []); return sheetObj(n); },
    getSheets: () => [...sheets.keys(), 'Sheet1'].map(sheetObj), deleteSheet: s => { sheets.delete(s.getName()); } };
  const ctx = {
    Logger: { log: (...a) => { ctx.__log.push(a.join(' ')); } }, __log: [],
    UrlFetchApp: { fetch: (url, o) => {
      if (url.includes('/export?format=xlsx')) return { getResponseCode: () => 200, getBlob: () => ({ setName: n => blob(Buffer.from('PK-fake-xlsx'), n) }) };
      if (url.startsWith('https://www.googleapis.com/drive/v3/files/') && o.method === 'delete') {
        drive.delete(url.slice('https://www.googleapis.com/drive/v3/files/id-'.length));
        return { getResponseCode: () => 204, getContentText: () => '' };
      }
      const [code, text] = fetchImpl(o.method, url, o.payload ? JSON.parse(o.payload) : undefined); return { getResponseCode: () => code, getContentText: () => text }; } },
    SpreadsheetApp: { create: () => spreadsheet, openById: () => spreadsheet, flush() {} },
    ScriptApp: { getOAuthToken: () => 'tok', getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => { const t = { timeBased: () => t, everyDays: () => t, onMonthDay: () => t, atHour: () => t, inTimezone: () => t, create: () => t }; return t; } },
    DriveApp: { getFoldersByName: () => ({ hasNext: () => true, next: () => folder }), createFolder: () => folder, getFileById: () => ({ moveTo() {} }) },
    MailApp: { sendEmail: (to, subj) => mails.push(typeof to === 'object' ? to : subj) },
    PropertiesService: { getUserProperties: () => ({ getProperty: k => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v), deleteProperty: k => props.delete(k) }),
      getScriptProperties: () => ({ getProperty: k => props.get('s:' + k) ?? null, setProperty: (k, v) => props.set('s:' + k, v) }) },
    Session: { getActiveUser: () => ({ getEmail: () => user }) },
    Utilities: {
      formatDate: (d, tz, f) => f === 'yyyy-MM' ? new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 7) : f.startsWith('yyyy-MM-dd HH') ? '2026-12-15 0200' : '2026-12-15',
      newBlob: (s, type, name) => blob(Buffer.from(s, 'utf8'), name),
      gzip: (b, name) => blob(zlib.gzipSync(Buffer.from(b.getBytes())), name),
      ungzip: b => blob(zlib.gunzipSync(Buffer.from(b.getBytes())), 'x'),
    },
    Date, JSON, Math, String, Object, Array, Error, encodeURIComponent,
  };
  vm.createContext(ctx);
  vm.runInContext(src + '\n;globalThis.__api = { setup, dailyBackup, dumpAll_, pruneOld_, restorePreview, restoreApply, monthlySummary, inr_, readableTables_ };', ctx);
  return { api: ctx.__api, drive, mails, props, log: ctx.__log, sheets };
}

/* ---------------- live read-only run ---------------- */
if (LIVE) {
  const helper = path.join(here, '.live-fetch.mjs');
  fs.writeFileSync(helper, `
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const [method, url] = process.argv.slice(2); const body = fs.readFileSync(0, 'utf8');
const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json'), 'utf8'));
let tok = process.env.TOK;
const r = await fetch(url, { method: method.toUpperCase(), headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', 'X-Goog-User-Project': 'bam-accounts-app' }, body: body || undefined });
process.stdout.write(JSON.stringify([r.status, await r.text()]));`);
  const { token } = await import('file:///' + path.join(process.env.TEMP, 'mgr-preview', 'gcp.mjs').replace(/\\/g, '/'));
  const TOK = await token();
  const fetchImpl = (method, url, body) => {
    if (method !== 'get' && !url.endsWith(':listCollectionIds')) throw new Error('LIVE MODE IS READ-ONLY: refused ' + method + ' ' + url);
    return JSON.parse(execFileSync(process.execPath, ['--use-system-ca', helper, method, url], { input: body ? JSON.stringify(body) : '', env: { ...process.env, TOK } }).toString());
  };
  const { api } = sandbox({ fetchImpl });
  const docs = api.dumpAll_();
  fs.unlinkSync(helper);
  const by = {};
  docs.forEach(d => { const k = d.path.split('/').filter((_, i) => i % 2 === 0).join('/'); by[k] = (by[k] || 0) + 1; });
  console.log('LIVE dump OK:', docs.length, 'documents');
  Object.entries(by).sort().forEach(([k, n]) => console.log('  ', k.padEnd(40), n));
  console.log('gzip size:', zlib.gzipSync(JSON.stringify(docs)).length, 'bytes');
  const tables = api.readableTables_(docs, new Date());
  console.log('Readable copy sheets:');
  tables.forEach(x => { x.rows.forEach(r => assert.equal(r.length, x.header.length, x.name)); console.log('  ', x.name.padEnd(48), x.rows.length, 'rows'); });
  process.exit(0);
}

/* ---------------- offline tests ---------------- */
const S = v => ({ stringValue: v });
const seed = () => ({
  'organizations/A': { name: S('Main') },
  'organizations/A/transactions/t1': { note: S('Milk'), amount: { integerValue: '50' } },
  'organizations/A/transactions/t2': { note: S('Gas'), amount: { integerValue: '900' } },
  'organizations/A/tenants/n1': { name: S('Ramesh') },
  'organizations/B/transactions/x1': { note: S('Orphan under missing parent') },
  'users/u1': { email: S('a@b.c') },
});

let ok = 0;
const t = (name, fn) => { fn(); ok++; console.log('  ✓', name); };

t('backup dumps every document incl. sub-collections and missing parents', () => {
  const fs1 = fakeFirestore(seed());
  const { api, drive } = sandbox({ fetchImpl: fs1.handle });
  const r = api.dailyBackup();
  assert.equal(r.count, 6);
  const data = JSON.parse(zlib.gunzipSync(drive.get('Sanchay backup 2026-12-15.json.gz').bytes).toString());
  assert.deepEqual(data.docs.map(d => d.path).sort(), Object.keys(seed()).sort());
  assert.equal(fs1.docs.get('meta/backup').ok.booleanValue, true);
  assert.equal(fs1.docs.get('meta/backup').folderUrl.stringValue, 'https://drive/folder', 'folder link shown in the app');
});

t('failure emails the Site Admin and records the error', () => {
  const { api, mails } = sandbox({ fetchImpl: () => [500, 'boom'] });
  assert.throws(() => api.dailyBackup(), /500/);
  assert.match(mails[0], /BACKUP FAILED/);
});

t('prune keeps only the newest 7 days and deletes older ones for good', () => {
  const fs1 = fakeFirestore(seed());
  const { api, drive } = sandbox({ fetchImpl: fs1.handle });
  const start = new Date(2025, 0, 1);
  for (let i = 0; i < 500; i++) { const d = new Date(start); d.setDate(d.getDate() + i); drive.set(`Sanchay backup ${d.toISOString().slice(0, 10)}.json.gz`, { bytes: [], trashed: false }); }
  drive.set('Sanchay backup BEFORE-RESTORE 2025-01-01 0101.json.gz', { bytes: [], trashed: false });
  api.pruneOld_();
  const daily = [...drive.keys()].filter(k => /\d{4}-\d{2}-\d{2}\.json/.test(k)).sort();
  assert.equal(daily.length, 7, 'kept ' + daily.length);
  const newest = new Date(start); newest.setDate(newest.getDate() + 499);
  assert.equal(daily.at(-1), `Sanchay backup ${newest.toISOString().slice(0, 10)}.json.gz`);
  assert.equal([...drive.values()].filter(v => v.trashed).length, 0, 'deleted, not left in the trash');
  assert.ok(drive.has('Sanchay backup BEFORE-RESTORE 2025-01-01 0101.json.gz'), 'safety backups are never pruned');
});

const restoreCase = (overrides, user) => {
  const fs1 = fakeFirestore(seed());
  const env = sandbox({ fetchImpl: fs1.handle, user, overrides });
  env.api.dailyBackup();
  // Simulate mistakes after the backup.
  fs1.docs.delete('organizations/A/transactions/t1');
  fs1.docs.set('organizations/A/transactions/t2', { note: S('Gas'), amount: { integerValue: '9000' } });
  fs1.docs.set('organizations/A/transactions/t3', { note: S('New after backup') });
  return { fs1, ...env };
};
const OV = { RESTORE_FILE: 'Sanchay backup 2026-12-15.json.gz', RESTORE_PATH: 'organizations/A' };

t('preview changes nothing and reports exactly what would change', () => {
  const { fs1, api, log } = restoreCase(OV);
  const before = JSON.stringify([...fs1.docs]);
  const r = api.restorePreview();
  assert.equal(r.missing, 1); assert.equal(r.changed, 1);
  assert.equal(JSON.stringify([...fs1.docs]), before);
  assert.match(log.join('\n'), /nothing has been changed/);
});

t('apply without the right code is refused', () => {
  const { api } = restoreCase({ ...OV, RESTORE_CONFIRM: 'RESTORE-0000' });
  api.restorePreview();
  assert.throws(() => api.restoreApply(), /does not match/);
});

t('only the Site Admin can preview or apply', () => {
  const { api } = restoreCase(OV, 'someone@else.com');
  assert.throws(() => api.restorePreview(), /Only the Site Admin/);
  assert.throws(() => api.restoreApply(), /Only the Site Admin/);
});

t('apply with the code restores deleted + reverts changed, keeps newer, takes a safety backup', () => {
  const fs1 = fakeFirestore(seed());
  const first = sandbox({ fetchImpl: fs1.handle, overrides: OV });
  first.api.dailyBackup();
  fs1.docs.delete('organizations/A/transactions/t1');
  fs1.docs.set('organizations/A/transactions/t2', { note: S('Gas'), amount: { integerValue: '9000' } });
  fs1.docs.set('organizations/A/transactions/t3', { note: S('New after backup') });
  const code = first.api.restorePreview().code;
  // Same Drive + properties, new code typed into RESTORE_CONFIRM (a fresh load of the edited script).
  const second = sandbox({ fetchImpl: fs1.handle, overrides: { ...OV, RESTORE_CONFIRM: code } });
  for (const [k, v] of first.drive) second.drive.set(k, v);
  for (const [k, v] of first.props) second.props.set(k, v);
  const r = second.api.restoreApply();
  assert.equal(r.written, 2);
  assert.equal(fs1.docs.get('organizations/A/transactions/t1').note.stringValue, 'Milk');
  assert.equal(fs1.docs.get('organizations/A/transactions/t2').amount.integerValue, '900');
  assert.ok(fs1.docs.has('organizations/A/transactions/t3'), 'newer record kept');
  assert.ok([...second.drive.keys()].some(k => k.includes('BEFORE-RESTORE')), 'safety backup taken');
  assert.throws(() => second.api.restoreApply(), /does not match/, 'code is single-use');
});

/* ---------------- monthly summary ---------------- */
const now = new Date();
const prevMid = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12);
const prevP = `${prevMid.getFullYear()}-${String(prevMid.getMonth() + 1).padStart(2, '0')}`;
const TS = d => ({ timestampValue: d.toISOString() });
const N = n => ({ integerValue: String(n) });
const summarySeed = (settings) => ({
  ...(settings ? { 'settings/notify': settings } : {}),
  'organizations/A': { name: S('Main'), deleted: { booleanValue: false } },
  'organizations/A/transactions/a': { type: S('credit'), amount: N(10000), date: TS(prevMid), deleted: { booleanValue: false } },
  'organizations/A/transactions/b': { type: S('debit'), amount: N(2500), date: TS(prevMid), deleted: { booleanValue: false } },
  'organizations/A/transactions/c': { type: S('debit'), amount: N(99999), date: TS(prevMid), deleted: { booleanValue: false }, pending: { booleanValue: true } },
  'organizations/A/transactions/d': { type: S('debit'), amount: N(7000), date: TS(prevMid), deleted: { booleanValue: false }, monthlyKind: S('house_rent') },
  'organizations/A/tenants/t1': { name: S('Ramesh'), monthlyRent: N(5000), startPeriod: S('2026-01'), active: { booleanValue: true } },
  'organizations/A/tenants/t2': { name: S('Anita'), monthlyRent: N(3000), startPeriod: S('2026-01'), active: { booleanValue: true } },
  'organizations/A/rentPayments/p1': { tenantId: S('t1'), period: S(prevP), amount: N(5000) },
  'organizations/Z': { name: S('Removed org'), deleted: { booleanValue: true } },
});
const ON = { monthly: { booleanValue: true }, emails: { arrayValue: { values: [S('trustee@gmail.com'), S('two@gmail.com')] } } };

t('monthly summary emails last month per organization (pending entries not counted)', () => {
  const fs1 = fakeFirestore(summarySeed(ON));
  const { api, mails } = sandbox({ fetchImpl: fs1.handle });
  const r = api.monthlySummary();
  assert.equal(r.sent, 2); assert.equal(r.orgs, 1, 'removed organizations are skipped');
  const m = mails[0];
  assert.equal(m.to, 'trustee@gmail.com,two@gmail.com');
  assert.match(m.subject, /summary/);
  assert.match(m.body, /Cash in ₹ 10,000/);
  assert.match(m.body, /Cash out ₹ 2,500/);
  assert.match(m.body, /Cash in hand ₹ 7,500/);
  assert.match(m.body, /Rent collected ₹ 5,000 of ₹ 8,000/);
  assert.match(m.body, /Rent not received: Anita/);
  assert.match(m.htmlBody, /House rent/);
  assert.doesNotMatch(m.body, /99,999/);
});

t('monthly summary does nothing when switched off or without settings', () => {
  for (const seedSet of [summarySeed(null), summarySeed({ ...ON, monthly: { booleanValue: false } })]) {
    const { api, mails } = sandbox({ fetchImpl: fakeFirestore(seedSet).handle });
    assert.equal(api.monthlySummary().sent, 0);
    assert.equal(mails.length, 0);
  }
});

t('rupees use Indian grouping', () => {
  const { api } = sandbox({ fetchImpl: fakeFirestore({}).handle });
  assert.equal(api.inr_(12345678.5), '₹ 1,23,45,679');
  assert.equal(api.inr_(55345.4), '₹ 55,345');
  assert.equal(api.inr_(-950), '\u2212₹ 950');
});

/* ---------------- readable copy (Google Sheet + Excel) ---------------- */
t('nightly backup also writes the readable sheet and an .xlsx next to the JSON', () => {
  const fs1 = fakeFirestore({ ...summarySeed(ON), 'users/u1': { displayName: S('Gopal'), email: S('g@x.com'), role: S('admin'), adminAccess: S('edit'), adminOrgIds: { arrayValue: { values: [S('A')] } } } });
  const { api, drive, sheets, mails } = sandbox({ fetchImpl: fs1.handle });
  const r = api.dailyBackup();
  assert.equal(r.xlsx, 'Sanchay backup 2026-12-15.xlsx');
  assert.ok(drive.has('Sanchay backup 2026-12-15.json.gz') && drive.has('Sanchay backup 2026-12-15.xlsx'));
  assert.deepEqual([...sheets.keys()].sort(), ['About this file', 'Main · Cashbook', 'Main · Devotees', 'Main · Rent', 'Members', 'Summary'].sort());
  assert.equal(fs1.docs.get('meta/backup').xlsx.stringValue, 'Sanchay backup 2026-12-15.xlsx');
  assert.equal(fs1.docs.get('meta/backup').sheetUrl.stringValue, 'https://docs.google.com/spreadsheets/d/ss1');
  assert.ok(!mails.some(m => /failed/i.test(typeof m === 'string' ? m : m.subject)), 'no failure email');
});

t('readable tables: running balance skips pending and monthly bills; dues per devotee', () => {
  const { api } = sandbox({ fetchImpl: fakeFirestore({}).handle });
  const docs = Object.entries(summarySeed(null)).map(([path, fields]) => ({ path, fields }));
  const tables = api.readableTables_(docs, now);
  const cash = tables.find(x => x.name === 'Main · Cashbook');
  assert.equal(cash.rows.length, 4, 'all live entries listed');
  const balances = cash.rows.map(r => r[5]).filter(v => v !== '');
  assert.deepEqual([...balances], [10000, 7500]);
  assert.ok(cash.rows.some(r => /Awaiting approval/.test(r[6])));
  const dev = tables.find(x => x.name === 'Main · Devotees');
  const anita = dev.rows.find(r => r[0] === 'Anita');
  assert.ok(anita[7] >= 3000, 'Anita owes at least last month');
  const sum = tables.find(x => x.name === 'Summary');
  const last = sum.rows.find(r => r[1].includes(prevMid.getFullYear()) && r[2] === 10000);
  assert.ok(last, 'summary has last month with cash in 10,000');
  assert.equal(last[3], 2500); assert.equal(last[4], 7000); assert.equal(last[8], 5000);
  assert.ok(!tables.some(x => x.name.startsWith('Removed org')), 'removed organizations skipped');
  tables.forEach(x => x.rows.forEach(row => assert.equal(row.length, x.header.length, x.name + ' row width')));
});

t('prune keeps both the .xlsx and the JSON file of each of the 7 days', () => {
  const fs1 = fakeFirestore(seed());
  const { api, drive } = sandbox({ fetchImpl: fs1.handle });
  for (let i = 0; i < 80; i++) { const d = new Date(2025, 0, 1 + i).toISOString().slice(0, 10); drive.set(`Sanchay backup ${d}.xlsx`, { bytes: [], trashed: false }); drive.set(`Sanchay backup ${d}.json.gz`, { bytes: [], trashed: false }); }
  api.pruneOld_();
  const kept = [...drive.keys()];
  assert.equal(kept.filter(k => k.endsWith('.xlsx')).length, 7);
  assert.equal(kept.filter(k => k.endsWith('.json.gz')).length, 7);
});

console.log(`\n${ok} tests passed`);
