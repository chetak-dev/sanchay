#!/usr/bin/env node
/*
 * One-off CSV -> Firestore importer for the Manager app.
 *
 *   node import.js --key ./serviceAccount.json --list-orgs
 *   node import.js --key ./serviceAccount.json --org <orgId>            (dry run)
 *   node import.js --key ./serviceAccount.json --org <orgId> --commit
 *   node import.js --key ./serviceAccount.json --org <orgId> --undo <importId>
 *
 * Dry run is the default: nothing is written until you pass --commit.
 * Every document written is stamped with an `importId` so a bad run can be
 * undone in full.
 */

const fs = require('fs');
const path = require('path');

const BATCH_LIMIT = 450; // Firestore allows 500 ops; leave headroom.

// ---------------------------------------------------------------- args ----

function parseArgs(argv) {
  const args = { dir: path.join(__dirname, 'csv'), commit: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--commit') args.commit = true;
    else if (a === '--list-orgs') args.listOrgs = true;
    else if (a === '--key') args.key = argv[++i];
    else if (a === '--org') args.org = argv[++i];
    else if (a === '--dir') args.dir = argv[++i];
    else if (a === '--uid') args.uid = argv[++i];
    else if (a === '--undo') args.undo = argv[++i];
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

function usage() {
  console.log(`
Manager CSV importer

  --key <file>       Firebase service-account JSON (required)
  --org <orgId>      Target organization id (required unless --list-orgs)
  --dir <folder>     Folder holding the CSV files (default: ./csv)
  --uid <uid>        Value stored in createdBy (default: "import")
  --commit           Actually write. Without this it is a dry run.
  --undo <importId>  Delete everything a previous run wrote
  --list-orgs        Print organization ids and names, then exit

CSV files (all optional, put them in --dir):

  tenants.csv        Name,MonthlyRent,StartDate
  transactions.csv   Date,Type,Category,Amount,Note
  rent-payments.csv  TenantName,Period,Amount,Date,Mode,Note

  Type    = Debit | Credit
  Period  = YYYY-MM
  Dates   = YYYY-MM-DD, DD/MM/YYYY or DD-MM-YYYY
`);
}

// ----------------------------------------------------------------- csv ----

/** Minimal RFC-4180 parser: handles quoted fields, embedded commas and newlines. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  const stripped = text.replace(/^\uFEFF/, ''); // Excel writes a BOM

  for (let i = 0; i < stripped.length; i++) {
    const c = stripped[i];
    if (inQuotes) {
      if (c === '"') {
        if (stripped[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }

  const nonEmpty = rows.filter(r => r.some(v => v.trim() !== ''));
  if (!nonEmpty.length) return [];

  const headers = nonEmpty[0].map(h => h.trim().toLowerCase().replace(/[^a-z]/g, ''));
  return nonEmpty.slice(1).map((r, idx) => {
    const obj = { __line: idx + 2 };
    headers.forEach((h, i) => { obj[h] = (r[i] ?? '').trim(); });
    return obj;
  });
}

function readCsv(dir, name) {
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) return null;
  return parseCsv(fs.readFileSync(file, 'utf8'));
}

// -------------------------------------------------------------- values ----

function parseDate(value, label, errors, line) {
  const v = (value || '').trim();
  if (!v) { errors.push(`line ${line}: ${label} is empty`); return null; }

  // Excel sometimes exports dates as serial numbers when the cell isn't formatted.
  if (/^\d+(\.\d+)?$/.test(v)) {
    errors.push(
      `line ${line}: ${label} is "${v}" — that's an Excel serial number. ` +
      `Format the column as Date (or Text as YYYY-MM-DD) and re-export.`,
    );
    return null;
  }

  let y, m, d;
  let match = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) { [, y, m, d] = match; }
  else {
    match = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (match) { [, d, m, y] = match; }
  }
  if (!match) {
    errors.push(`line ${line}: ${label} "${v}" is not a recognised date`);
    return null;
  }

  const date = new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0);
  if (isNaN(date.getTime()) || date.getMonth() !== Number(m) - 1) {
    errors.push(`line ${line}: ${label} "${v}" is not a real calendar date`);
    return null;
  }
  return date;
}

function parseAmount(value, errors, line) {
  // Tolerates "Rs 1,500", "INR 1500", "₹1,500.50" and plain numbers.
  const raw = (value || '')
    .replace(/(?:rs\.?|inr)/gi, '')
    .replace(/[₹$,\s]/g, '');
  if (!raw) { errors.push(`line ${line}: Amount is empty`); return null; }
  const n = Number(raw);
  if (!isFinite(n)) { errors.push(`line ${line}: Amount "${value}" is not a number`); return null; }
  if (n <= 0) { errors.push(`line ${line}: Amount must be greater than zero (got ${n})`); return null; }
  return n;
}

function parsePeriod(value, errors, line) {
  const v = (value || '').trim();
  const match = v.match(/^(\d{4})-(\d{1,2})$/);
  if (!match) {
    errors.push(`line ${line}: Period "${v}" must look like YYYY-MM`);
    return null;
  }
  return `${match[1]}-${String(Number(match[2])).padStart(2, '0')}`;
}

const periodOf = date =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

// ------------------------------------------------------------- writing ----

async function commitAll(db, ops) {
  let written = 0;
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + BATCH_LIMIT)) {
      if (op.kind === 'delete') batch.delete(op.ref);
      else batch.set(op.ref, op.data);
    }
    await batch.commit();
    written += Math.min(BATCH_LIMIT, ops.length - i);
    process.stdout.write(`\r  written ${written}/${ops.length}`);
  }
  if (ops.length) process.stdout.write('\n');
}

async function undo(db, orgId, importId) {
  const collections = ['transactions', 'rentPayments', 'tenants', 'categories'];
  const ops = [];
  for (const name of collections) {
    const snap = await db
      .collection('organizations').doc(orgId)
      .collection(name).where('importId', '==', importId).get();
    snap.forEach(doc => ops.push({ kind: 'delete', ref: doc.ref }));
    if (snap.size) console.log(`  ${name}: ${snap.size} to delete`);
  }
  if (!ops.length) {
    console.log(`Nothing found with importId "${importId}".`);
    return;
  }
  await commitAll(db, ops);
  console.log(`Removed ${ops.length} documents.`);
}

// ---------------------------------------------------------------- main ----

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) return usage();

  if (!args.key) throw new Error('Missing --key <service-account.json>. Run with --help.');
  if (!fs.existsSync(args.key)) throw new Error(`Service-account file not found: ${args.key}`);

  // Required late so --help works before `npm install`.
  const admin = require('firebase-admin');

  admin.initializeApp({
    credential: admin.credential.cert(require(path.resolve(args.key))),
  });
  const db = admin.firestore();

  if (args.listOrgs) {
    const snap = await db.collection('organizations').get();
    if (snap.empty) console.log('No organizations found.');
    snap.forEach(d => console.log(`  ${d.id}  ${d.get('name') || '(unnamed)'}`));
    return;
  }

  if (!args.org) throw new Error('Missing --org <orgId>. Use --list-orgs to find it.');

  const orgRef = db.collection('organizations').doc(args.org);
  const orgSnap = await orgRef.get();
  if (!orgSnap.exists) throw new Error(`Organization "${args.org}" does not exist.`);
  console.log(`Organization: ${orgSnap.get('name') || args.org}\n`);

  if (args.undo) return undo(db, args.org, args.undo);

  const createdBy = args.uid || 'import';
  const importId = `import-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const errors = [];
  const ops = [];
  const summary = { categories: 0, tenants: 0, transactions: 0, rentPayments: 0 };

  // Existing categories, so we reuse rather than duplicate.
  const categoryByName = new Map();
  (await orgRef.collection('categories').get()).forEach(d => {
    if (d.get('deleted') !== true) {
      categoryByName.set((d.get('name') || '').trim().toLowerCase(), d.id);
    }
  });

  // Existing tenants, so rent payments can resolve names already in the app.
  const tenantByName = new Map();
  (await orgRef.collection('tenants').get()).forEach(d => {
    tenantByName.set((d.get('name') || '').trim().toLowerCase(), d.id);
  });

  // --- tenants -----------------------------------------------------------
  const tenantRows = readCsv(args.dir, 'tenants.csv');
  if (tenantRows) {
    for (const row of tenantRows) {
      const name = (row.name || '').trim();
      if (!name) { errors.push(`tenants.csv line ${row.__line}: Name is empty`); continue; }
      if (tenantByName.has(name.toLowerCase())) {
        console.log(`  tenants.csv line ${row.__line}: "${name}" already exists — skipped`);
        continue;
      }
      const rent = parseAmount(row.monthlyrent, errors, `tenants.csv ${row.__line}`);
      const start = parseDate(row.startdate, 'StartDate', errors, `tenants.csv ${row.__line}`);
      if (rent === null || start === null) continue;

      const ref = orgRef.collection('tenants').doc();
      tenantByName.set(name.toLowerCase(), ref.id);
      ops.push({
        ref,
        data: {
          name,
          monthlyRent: rent,
          startDate: admin.firestore.Timestamp.fromDate(start),
          startPeriod: periodOf(start),
          active: true,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          importId,
        },
      });
      summary.tenants++;
    }
  }

  // --- transactions ------------------------------------------------------
  const txRows = readCsv(args.dir, 'transactions.csv');
  if (txRows) {
    for (const row of txRows) {
      const where = `transactions.csv ${row.__line}`;
      const date = parseDate(row.date, 'Date', errors, where);
      const amount = parseAmount(row.amount, errors, where);

      const typeRaw = (row.type || '').trim().toLowerCase();
      let type = null;
      if (['debit', 'dr', 'out', 'expense'].includes(typeRaw)) type = 'debit';
      else if (['credit', 'cr', 'in', 'income'].includes(typeRaw)) type = 'credit';
      else errors.push(`line ${where}: Type "${row.type}" must be Debit or Credit`);

      if (!date || amount === null || !type) continue;

      let categoryId = null;
      const catName = (row.category || '').trim();
      if (catName) {
        const key = catName.toLowerCase();
        if (!categoryByName.has(key)) {
          const catRef = orgRef.collection('categories').doc();
          categoryByName.set(key, catRef.id);
          ops.push({
            ref: catRef,
            data: { name: catName, deleted: false, importId },
          });
          summary.categories++;
        }
        categoryId = categoryByName.get(key);
      }

      ops.push({
        ref: orgRef.collection('transactions').doc(),
        data: {
          type,
          amount,
          categoryId,
          tenantId: null,
          rentPeriod: null,
          period: null,
          monthlyKind: null,
          note: (row.note || '').trim(),
          date: admin.firestore.Timestamp.fromDate(date),
          createdBy,
          deleted: false,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          importId,
        },
      });
      summary.transactions++;
    }
  }

  // --- rent payments -----------------------------------------------------
  const rentRows = readCsv(args.dir, 'rent-payments.csv');
  if (rentRows) {
    for (const row of rentRows) {
      const where = `rent-payments.csv ${row.__line}`;
      const tenantName = (row.tenantname || '').trim();
      const tenantId = tenantByName.get(tenantName.toLowerCase());
      if (!tenantId) {
        errors.push(
          `line ${where}: no tenant named "${tenantName}". ` +
          `Add them to tenants.csv or check the spelling.`,
        );
        continue;
      }
      const period = parsePeriod(row.period, errors, where);
      const amount = parseAmount(row.amount, errors, where);
      const date = parseDate(row.date, 'Date', errors, where);
      if (!period || amount === null || !date) continue;

      ops.push({
        ref: orgRef.collection('rentPayments').doc(),
        data: {
          tenantId,
          period,
          amount,
          date: admin.firestore.Timestamp.fromDate(date),
          createdBy,
          mode: (row.mode || '').trim(),
          note: (row.note || '').trim(),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          importId,
        },
      });
      summary.rentPayments++;
    }
  }

  if (!txRows && !tenantRows && !rentRows) {
    throw new Error(`No CSV files found in ${args.dir}. Expected tenants.csv, transactions.csv or rent-payments.csv.`);
  }

  // --- report ------------------------------------------------------------
  console.log('Parsed:');
  console.log(`  tenants        ${summary.tenants}`);
  console.log(`  transactions   ${summary.transactions}`);
  console.log(`  rent payments  ${summary.rentPayments}`);
  console.log(`  new categories ${summary.categories}`);

  if (errors.length) {
    console.error(`\n${errors.length} problem(s) — nothing was written:\n`);
    errors.slice(0, 40).forEach(e => console.error(`  ${e}`));
    if (errors.length > 40) console.error(`  ...and ${errors.length - 40} more`);
    process.exitCode = 1;
    return;
  }

  if (!args.commit) {
    console.log('\nDry run only — no data written.');
    console.log('Re-run with --commit to write it.');
    return;
  }

  console.log(`\nWriting ${ops.length} documents (importId: ${importId})`);
  await commitAll(db, ops);
  console.log('\nDone. To undo this run:');
  console.log(`  node import.js --key ${args.key} --org ${args.org} --undo ${importId}`);
}

if (require.main === module) {
  main().catch(err => {
    console.error(`\nError: ${err.message}`);
    process.exit(1);
  });
} else {
  module.exports = { parseCsv, parseDate, parseAmount, parsePeriod, periodOf };
}
