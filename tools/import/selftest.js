// Throwaway assertions for the pure parsers. Run: node selftest.js
const m = require('./import.js');
const fs = require('fs');

let ok = 0, bad = 0;
const t = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) ok++;
  else { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); }
};

const rows = m.parseCsv(fs.readFileSync('csv/transactions.csv', 'utf8'));
t('row count', rows.length, 3);
t('quoted comma kept', rows[2].note, 'Rice, dal and oil');
t('header mapped', rows[0].category, 'Electricity');
t('line number', rows[0].__line, 2);

t('BOM stripped', m.parseCsv('\uFEFFName\nRam')[0].name, 'Ram');
t('blank rows skipped', m.parseCsv('Name\n\nRam\n\n').length, 1);

const e = [];
const iso = d => d.toISOString().slice(0, 10);
t('yyyy-mm-dd', iso(m.parseDate('2026-04-05', 'D', e, 1)), '2026-04-05');
t('dd/mm/yyyy', iso(m.parseDate('05/04/2026', 'D', e, 1)), '2026-04-05');
t('dd-mm-yyyy', iso(m.parseDate('05-04-2026', 'D', e, 1)), '2026-04-05');
t('no errors yet', e.length, 0);

m.parseDate('45678', 'D', e, 9);
t('excel serial rejected', e.length, 1);
t('serial explained', /serial number/.test(e[0]), true);
m.parseDate('2026-13-01', 'D', e, 10);
t('impossible month rejected', e.length, 2);
m.parseDate('2026-02-30', 'D', e, 11);
t('impossible day rejected', e.length, 3);

const a = [];
t('plain', m.parseAmount('1500', a, 1), 1500);
t('thousands separator', m.parseAmount('1,500', a, 1), 1500);
t('rupee symbol', m.parseAmount('₹1,500.50', a, 1), 1500.5);
t('Rs prefix', m.parseAmount('Rs 1,500', a, 1), 1500);
t('INR prefix', m.parseAmount('INR 2000', a, 1), 2000);
t('amount errors none', a.length, 0);
t('negative rejected', m.parseAmount('-5', a, 1), null);
t('zero rejected', m.parseAmount('0', a, 1), null);
t('text rejected', m.parseAmount('abc', a, 1), null);
t('amount errors logged', a.length, 3);

const p = [];
t('period padded', m.parsePeriod('2026-4', p, 1), '2026-04');
t('period exact', m.parsePeriod('2026-04', p, 1), '2026-04');
t('period bad rejected', m.parsePeriod('Apr-26', p, 1), null);
t('periodOf', m.periodOf(new Date(2026, 3, 5)), '2026-04');
t('periodOf december', m.periodOf(new Date(2026, 11, 31)), '2026-12');

console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
