// Firestore rules tests (emulator only — never touches the live project).
// Run from this folder:  npm test
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, getDoc, writeBatch, runTransaction, serverTimestamp, Timestamp, increment } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-sanchay',
  firestore: { rules: fs.readFileSync('../../firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
});

const HOST = { uid: 'host', email: 'chetakkumarpradhan@gmail.com' };
const MEMBER = { uid: 'mem', email: 'mem@x.com' };
const VIEWER = { uid: 'view', email: 'view@x.com' };
const ADMIN_VIEW = { uid: 'adminv', email: 'adminv@x.com' };

await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'users/host'), { role: 'host', email: HOST.email, displayName: 'Host' });
  await setDoc(doc(db, 'users/mem'), { role: 'user', email: MEMBER.email, orgAccess: { A: { create: true, update: true, delete: false } } });
  await setDoc(doc(db, 'users/view'), { role: 'user', email: VIEWER.email, orgAccess: { A: { create: false, update: false, delete: false } } });
  await setDoc(doc(db, 'users/adminv'), { role: 'admin', email: ADMIN_VIEW.email, adminAccess: 'view', adminOrgIds: ['A'] });
  await setDoc(doc(db, 'organizations/A'), { name: 'Main', deleted: false, balanceCredit: 0, balanceDebit: 0 });
  await setDoc(doc(db, 'organizations/A/rentPayments/p1'), { tenantId: 't', period: '2026-11', amount: 500 });
  await setDoc(doc(db, 'organizations/A/rentPayments/p2'), { tenantId: 't', period: '2026-10', amount: 500 });
  await setDoc(doc(db, 'organizations/A/reportLocks/2026-10'), { locked: true });
  await setDoc(doc(db, 'organizations/A/deletedRentPayments/old'), { tenantId: 't', period: '2026-09', amount: 1, deletedBy: 'host', restoredAt: null });
  await setDoc(doc(db, 'organizations/A/history/h0'), { by: 'host', action: 'Added' });
  await setDoc(doc(db, 'meta/backup'), { ok: true });
  // Second organization with approval limit + two-person check.
  await setDoc(doc(db, 'users/admine'), { role: 'admin', email: 'admine@x.com', adminAccess: 'edit', adminOrgIds: ['A', 'B'] });
  await setDoc(doc(db, 'users/aud'), { role: 'admin', email: 'aud@x.com', adminAccess: 'audit', adminOrgIds: ['A'] });
  await setDoc(doc(db, 'users/old'), { role: 'user', email: 'old@x.com', orgAccess: { A: { create: true, update: true, delete: true } }, accessUntil: Timestamp.fromDate(new Date(2020, 0, 1)) });
  await setDoc(doc(db, 'users/temp'), { role: 'user', email: 'temp@x.com', orgAccess: { A: { create: true, update: false, delete: false } }, accessUntil: Timestamp.fromDate(new Date(2099, 0, 1)) });
  await setDoc(doc(db, 'users/memb'), { role: 'user', email: 'memb@x.com', orgAccess: { B: { create: true, update: true, delete: false } } });
  await setDoc(doc(db, 'users/deller'), { role: 'user', email: 'deller@x.com', orgAccess: { A: { create: true, update: false, delete: true } } });
  await setDoc(doc(db, 'organizations/A/transactions/d1'), { type: 'debit', amount: 300, note: 'x', deleted: false, createdBy: 'deller', verified: false, date: Timestamp.fromDate(new Date(2026, 11, 15)) });
  await setDoc(doc(db, 'organizations/B'), { name: 'Guest', deleted: false, balanceCredit: 0, balanceDebit: 0, approvalLimit: 1000, twoPerson: true });
  await setDoc(doc(db, 'organizations/B/transactions/pend'), { type: 'debit', amount: 5000, note: 'x', deleted: false, pending: true, createdBy: 'memb' });
  await setDoc(doc(db, 'organizations/B/tenants/gone'), { name: 'Gone', active: false, deleted: false });
  await setDoc(doc(db, 'invites/late@x.com'), { email: 'late@x.com', role: 'user', orgId: 'A', adminAccess: null, adminOrgIds: [], permissions: { create: true, update: false, delete: false },
    orgAccess: { A: { create: true, update: false, delete: false } }, accessUntil: Timestamp.fromDate(new Date(2099, 0, 1)), status: 'pending' });
});

const as = u => env.authenticatedContext(u.uid, { email: u.email }).firestore();
let n = 0;
const t = async (name, p) => { await p; n++; console.log('  ok', name); };
const tx = (uid, extra = {}) => ({ type: 'debit', amount: 10, date: Timestamp.fromDate(new Date(2026, 11, 15)), note: 'x', createdBy: uid, deleted: false, verified: false, ...extra });

// Entry + history (+ totals for managers) in one transaction (what the web app does).
const addWithHistory = (db, uid, id, name, totals = true) => runTransaction(db, async tr => {
  tr.set(doc(db, `organizations/A/transactions/${id}`), tx(uid));
  if (totals) tr.update(doc(db, 'organizations/A'), { balanceCredit: increment(0), balanceDebit: increment(10) });
  tr.set(doc(db, `organizations/A/history/${id}-h`), { kind: 'entry', refId: id, action: 'Added', by: uid, byName: name, at: serverTimestamp(), changes: [] });
});

await t('host adds entry + history', assertSucceeds(addWithHistory(as(HOST), 'host', 'e1', 'Host')));
await t('member with add permission adds entry + history', assertSucceeds(addWithHistory(as(MEMBER), 'mem', 'e2', 'mem@x.com', false)));
await t('member cannot change the organization totals', assertFails(addWithHistory(as(MEMBER), 'mem', 'e3', 'mem@x.com')));
await t('history must carry the writer\'s own name', assertFails(addWithHistory(as(MEMBER), 'mem', 'e4', 'Host', false)));
await t('member cannot read devotees', assertFails(getDoc(doc(as(MEMBER), 'organizations/A/tenants/x'))));
await t('member cannot read rent payments', assertFails(getDoc(doc(as(MEMBER), 'organizations/A/rentPayments/p1'))));
await t('org admin reads rent payments', assertSucceeds(getDoc(doc(as(ADMIN_VIEW), 'organizations/A/rentPayments/p1'))));
await t('view-only member cannot write history', assertFails(setDoc(doc(as(VIEWER), 'organizations/A/history/x'), { by: 'view', action: 'Added' })));
await t('history cannot be written in someone else\'s name', assertFails(setDoc(doc(as(MEMBER), 'organizations/A/history/y'), { by: 'host', action: 'Added' })));
await t('history cannot be edited', assertFails(updateDoc(doc(as(HOST), 'organizations/A/history/h0'), { action: 'x' })));
await t('history cannot be deleted', assertFails(deleteDoc(doc(as(HOST), 'organizations/A/history/h0'))));
await t('member can read history', assertSucceeds(getDoc(doc(as(MEMBER), 'organizations/A/history/h0'))));

await t('rent payment cannot be deleted without keeping a copy', assertFails(deleteDoc(doc(as(HOST), 'organizations/A/rentPayments/p1'))));
await t('rent payment can be removed when archived in the same batch', (async () => {
  const db = as(HOST); const b = writeBatch(db);
  b.set(doc(db, 'organizations/A/deletedRentPayments/p1'), { tenantId: 't', period: '2026-11', amount: 500, deletedBy: 'host', restoredAt: null });
  b.delete(doc(db, 'organizations/A/rentPayments/p1'));
  await assertSucceeds(b.commit());
})());
await t('archive copy cannot be deleted', assertFails(deleteDoc(doc(as(HOST), 'organizations/A/deletedRentPayments/old'))));
await t('archive copy: only restoredAt/restoredBy can change', assertSucceeds(updateDoc(doc(as(HOST), 'organizations/A/deletedRentPayments/old'), { restoredAt: serverTimestamp(), restoredBy: 'host' })));
await t('archive copy: amount cannot change', assertFails(updateDoc(doc(as(HOST), 'organizations/A/deletedRentPayments/old'), { amount: 999 })));
await t('archive must name the remover', assertFails(setDoc(doc(as(HOST), 'organizations/A/deletedRentPayments/z'), { deletedBy: 'someone' })));
await t('payment in a closed month cannot be removed', (async () => {
  const db = as(HOST); const b = writeBatch(db);
  b.set(doc(db, 'organizations/A/deletedRentPayments/p2'), { tenantId: 't', period: '2026-10', amount: 500, deletedBy: 'host', restoredAt: null });
  b.delete(doc(db, 'organizations/A/rentPayments/p2'));
  await assertFails(b.commit());
})());
await t('late rent can be added to a closed month', assertSucceeds(setDoc(doc(as(HOST), 'organizations/A/rentPayments/late'), { tenantId: 't2', period: '2026-10', amount: 500 })));
await t('member cannot add rent payments', assertFails(setDoc(doc(as(MEMBER), 'organizations/A/rentPayments/m'), { tenantId: 't', period: '2026-12', amount: 1 })));

await t('Site Admin can read backup status', assertSucceeds(getDoc(doc(as(HOST), 'meta/backup'))));
await t('org admin cannot read backup status', assertFails(getDoc(doc(as(ADMIN_VIEW), 'meta/backup'))));
await t('nobody can write backup status from the app', assertFails(setDoc(doc(as(HOST), 'meta/backup'), { ok: false })));

// Receipt numbers: counter only counts up by one; a payment gets its number once, even in a closed month.
const stamp = (db, pid, n, no) => runTransaction(db, async tr => {
  tr.set(doc(db, 'receiptCounters/2026'), { n, last: no });
  tr.update(doc(db, `organizations/A/rentPayments/${pid}`), { receiptNo: no });
});
await t('first receipt number can be issued', assertSucceeds(stamp(as(HOST), 'p2', 1, 'SAN-2026-0001')));
await t('a payment keeps its receipt number', assertFails(updateDoc(doc(as(HOST), 'organizations/A/rentPayments/p2'), { receiptNo: 'SAN-2026-0099' })));
await t('counter cannot skip numbers', assertFails(stamp(as(HOST), 'late', 5, 'SAN-2026-0005')));
await t('next receipt number can be issued', assertSucceeds(stamp(as(HOST), 'late', 2, 'SAN-2026-0002')));
await t('counter cannot go back', assertFails(setDoc(doc(as(HOST), 'receiptCounters/2026'), { n: 1 })));
await t('stamping cannot change the amount', assertFails(updateDoc(doc(as(HOST), 'organizations/A/rentPayments/p2'), { amount: 1 })));
await t('view-only org admin cannot issue numbers', assertFails(setDoc(doc(as(ADMIN_VIEW), 'receiptCounters/2030'), { n: 1 })));
await t('member cannot read counters', assertFails(getDoc(doc(as(MEMBER), 'receiptCounters/2026'))));

// Access expiry
const OLD = { uid: 'old', email: 'old@x.com' }, TEMP = { uid: 'temp', email: 'temp@x.com' };
await t('expired member cannot read', assertFails(getDoc(doc(as(OLD), 'organizations/A'))));
await t('temporary member before expiry can read', assertSucceeds(getDoc(doc(as(TEMP), 'organizations/A'))));
const LATE = { uid: 'late', email: 'late@x.com' };
const inviteCopy = { role: 'user', email: 'late@x.com', orgId: 'A', adminAccess: null, adminOrgIds: [], permissions: { create: true, update: false, delete: false },
  orgAccess: { A: { create: true, update: false, delete: false } } };
await t('invite with expiry cannot be copied without it', assertFails(setDoc(doc(as(LATE), 'users/late'), inviteCopy)));
await t('invite with expiry is copied with it', assertSucceeds(setDoc(doc(as(LATE), 'users/late'), { ...inviteCopy, accessUntil: Timestamp.fromDate(new Date(2099, 0, 1)) })));

// Auditor: view only, only listed organizations
const AUD = { uid: 'aud', email: 'aud@x.com' };
await t('auditor reads a listed organization', assertSucceeds(getDoc(doc(as(AUD), 'organizations/A'))));
await t('auditor cannot read other organizations', assertFails(getDoc(doc(as(AUD), 'organizations/B'))));
await t('auditor cannot add entries', assertFails(setDoc(doc(as(AUD), 'organizations/A/transactions/au'), tx('aud'))));
await t('auditor cannot read the member list', assertFails(getDoc(doc(as(AUD), 'users/mem'))));

// Presence, audit log, settings
await t('a user stamps own last-active', assertSucceeds(setDoc(doc(as(MEMBER), 'presence/mem'), { at: serverTimestamp(), name: 'M', email: 'mem@x.com' })));
await t('cannot stamp someone else', assertFails(setDoc(doc(as(MEMBER), 'presence/host'), { at: serverTimestamp(), name: 'M', email: 'x' })));
await t('members cannot read last-active', assertFails(getDoc(doc(as(MEMBER), 'presence/mem'))));
await t('Site Admin reads last-active', assertSucceeds(getDoc(doc(as(HOST), 'presence/mem'))));
await t('Site Admin writes access log', assertSucceeds(setDoc(doc(as(HOST), 'auditLog/a1'), { by: 'host', action: 'x' })));
await t('access log cannot be edited', assertFails(updateDoc(doc(as(HOST), 'auditLog/a1'), { action: 'y' })));
await t('org admin cannot write access log', assertFails(setDoc(doc(as({ uid: 'admine', email: 'admine@x.com' }), 'auditLog/a2'), { by: 'admine' })));
await t('only Site Admin reads settings', assertFails(getDoc(doc(as(MEMBER), 'settings/notify'))));

// Entry approval (org B limit 1000)
const MB = { uid: 'memb', email: 'memb@x.com' };
const txB = (extra = {}) => ({ type: 'debit', amount: 500, date: Timestamp.fromDate(new Date(2026, 11, 15)), note: 'x', createdBy: 'memb', deleted: false, verified: false, ...extra });
await t('member adds a small entry', assertSucceeds(setDoc(doc(as(MB), 'organizations/B/transactions/s1'), txB())));
await t('member adds a big entry directly (approval limit off)', assertSucceeds(setDoc(doc(as(MB), 'organizations/B/transactions/b1'), txB({ amount: 5000 }))));
await t('member adds a big entry as pending', assertSucceeds(setDoc(doc(as(MB), 'organizations/B/transactions/b2'), txB({ amount: 5000, pending: true }))));
await t('member cannot approve own entry', assertFails(updateDoc(doc(as(MB), 'organizations/B/transactions/pend'), { pending: false })));
await t('member can raise an entry (approval limit off)', assertSucceeds(updateDoc(doc(as(MB), 'organizations/B/transactions/s1'), { amount: 9000, verified: false })));
const ADM = { uid: 'admine', email: 'admine@x.com' };
await t('manager approves', assertSucceeds(updateDoc(doc(as(ADM), 'organizations/B/transactions/pend'), { pending: false })));

// Two-person check (org B)
const closeB = (db, who) => { const b = writeBatch(db);
  b.set(doc(db, 'organizations/B/reportLocks/2026-11'), { locked: true });
  b.update(doc(db, 'organizations/B/requests/lock_2026-11_close'), { status: 'done', doneBy: who, doneByName: 'n', doneAt: serverTimestamp() });
  return b.commit(); };
await t('closing alone is refused', assertFails(setDoc(doc(as(HOST), 'organizations/B/reportLocks/2026-11'), { locked: true })));
await t('manager asks for closing', assertSucceeds(setDoc(doc(as(ADM), 'organizations/B/requests/lock_2026-11_close'), { by: 'admine', status: 'pending', type: 'close' })));
await t('requester cannot approve own request', assertFails(closeB(as(ADM), 'admine')));
await t('second manager approves and closes', assertSucceeds(closeB(as(HOST), 'host')));
await t('edit admin cannot switch off two-person check', assertFails(updateDoc(doc(as(ADM), 'organizations/B'), { twoPerson: false })));
await t('restore needs a second person', assertFails(updateDoc(doc(as(HOST), 'organizations/B/tenants/gone'), { active: true })));
await t('ask again after done', assertSucceeds(setDoc(doc(as(ADM), 'organizations/B/requests/lock_2026-11_close'), { by: 'admine', status: 'pending', type: 'close' })));
await t('requester cancels', assertSucceeds(updateDoc(doc(as(ADM), 'organizations/B/requests/lock_2026-11_close'), { status: 'cancelled' })));
await t('org A without the check closes normally', assertSucceeds(setDoc(doc(as(HOST), 'organizations/A/reportLocks/2026-09'), { locked: true })));

// Profiles can't be edited by their owner after creation (no copying an old invite back)
await t('a member cannot edit their own profile', assertFails(updateDoc(doc(as(MEMBER), 'users/mem'), { orgAccess: { A: { create: true, update: true, delete: true } } })));
await t('a member cannot re-enable themselves', assertFails(setDoc(doc(as(MEMBER), 'users/mem'), { role: 'unassigned', disabled: false })));
await t('a member cannot delete their own profile', assertFails(deleteDoc(doc(as(MEMBER), 'users/mem'))));
await setDoc(doc(as(HOST), 'users/nobody'), { role: 'unassigned', disabled: false, email: 'nobody@x.com' });
await setDoc(doc(as(HOST), 'users/offd'), { role: 'unassigned', disabled: true, email: 'offd@x.com' });
await t('a sign-in without access removes its own leftover profile', assertSucceeds(deleteDoc(doc(as({ uid: 'nobody', email: 'nobody@x.com' }), 'users/nobody'))));
await t('a disabled account cannot remove its record', assertFails(deleteDoc(doc(as({ uid: 'offd', email: 'offd@x.com' }), 'users/offd'))));
await t('nobody removes someone else\'s profile', assertFails(deleteDoc(doc(as({ uid: 'nobody', email: 'nobody@x.com' }), 'users/offd'))));

// Entry author + verification
const MB2 = { uid: 'memb', email: 'memb@x.com' };
const txV = (extra = {}) => ({ type: 'debit', amount: 100, date: Timestamp.fromDate(new Date(2026, 11, 16)), note: 'v', createdBy: 'memb', deleted: false, ...extra });
await t('member cannot add an entry in someone else\'s name', assertFails(setDoc(doc(as(MB2), 'organizations/B/transactions/v0'), txV({ createdBy: 'host' }))));
await t('member cannot mark own entry verified', assertFails(setDoc(doc(as(MB2), 'organizations/B/transactions/v1'), txV({ verified: true }))));
await t('older app without the verified field is refused for members', assertFails(setDoc(doc(as(MB2), 'organizations/B/transactions/v9'), { type: 'debit', amount: 5, date: Timestamp.fromDate(new Date(2026, 11, 16)), note: 'old', createdBy: 'memb', deleted: false })));
await t('member adds an unverified entry', assertSucceeds(setDoc(doc(as(MB2), 'organizations/B/transactions/v2'), txV({ verified: false }))));
await t('manager verifies it', assertSucceeds(updateDoc(doc(as(ADM), 'organizations/B/transactions/v2'), { verified: true, verifiedBy: 'admine' })));
await t('member edit cannot keep it verified', assertFails(updateDoc(doc(as(MB2), 'organizations/B/transactions/v2'), { amount: 120 })));
await t('member edit sends it back to unverified', assertSucceeds(updateDoc(doc(as(MB2), 'organizations/B/transactions/v2'), { amount: 120, verified: false })));

// Deleting entries
const DEL = { uid: 'deller', email: 'deller@x.com' };
const softDel = extra => updateDoc(doc(as(DEL), 'organizations/A/transactions/d1'), { deleted: true, deletedBy: 'deller', deletedByName: 'D', deleteReason: 'Entered twice', ...extra });
await t('a deletion cannot also change the amount', assertFails(softDel({ amount: 1 })));
await t('member with delete right deletes with a reason', assertSucceeds(softDel({})));

// Categories
await t('manager adds a category', assertSucceeds(setDoc(doc(as(ADM), 'organizations/B/categories/c1'), { name: 'Grocery', deleted: false })));
await t('member cannot add categories', assertFails(setDoc(doc(as(MB2), 'organizations/B/categories/c2'), { name: 'X', deleted: false })));
await t('member reads categories', assertSucceeds(getDoc(doc(as(MB2), 'organizations/B/categories/c1'))));
await t('categories cannot be hard-deleted', assertFails(deleteDoc(doc(as(ADM), 'organizations/B/categories/c1'))));
await t('category name must not be empty', assertFails(setDoc(doc(as(ADM), 'organizations/B/categories/c3'), { name: '', deleted: false })));
await t('Site Admin creates an organization with its first categories in one go', assertSucceeds((() => {
  const db = as(HOST); const b = writeBatch(db);
  b.set(doc(db, 'organizations/N'), { name: 'New', createdBy: 'host', deleted: false });
  b.set(doc(db, 'organizations/N/categories/n1'), { name: 'Grocery', deleted: false, createdBy: 'host' });
  return b.commit();
})()));

// Organization removal needs the Site Admin
await t('org admin asks to remove an org they edit', assertSucceeds(setDoc(doc(as(ADM), 'orgRemovals/A'), { by: 'admine', status: 'pending', orgId: 'A' })));
await t('org admin cannot remove the org directly', assertFails(updateDoc(doc(as(ADM), 'organizations/A'), { deleted: true })));
await t('cannot ask for an org they do not edit', assertFails(setDoc(doc(as(ADM), 'orgRemovals/Z'), { by: 'admine', status: 'pending' })));
await t('member cannot see removal requests', assertFails(getDoc(doc(as(MEMBER), 'orgRemovals/A'))));
await t('Site Admin approves', assertSucceeds(updateDoc(doc(as(HOST), 'orgRemovals/A'), { status: 'done' })));

// More than one Site Admin
await env.withSecurityRulesDisabled(async c => {
  await setDoc(doc(c.firestore(), 'users/h2'), { role: 'host', email: 'h2@x.com', displayName: 'H2' });
  await setDoc(doc(c.firestore(), 'users/h3'), { role: 'host', email: 'h3@x.com', disabled: true });
});
const H2 = { uid: 'h2', email: 'h2@x.com' }, H3 = { uid: 'h3', email: 'h3@x.com' };
await t('second Site Admin reads backup status', assertSucceeds(getDoc(doc(as(H2), 'meta/backup'))));
await t('second Site Admin changes a member', assertSucceeds(updateDoc(doc(as(H2), 'users/mem'), { disabled: false })));
await t('second Site Admin cannot change the primary Site Admin', assertFails(updateDoc(doc(as(H2), 'users/host'), { role: 'unassigned' })));
await t('second Site Admin cannot remove the primary Site Admin', assertFails(deleteDoc(doc(as(H2), 'users/host'))));
await t('primary Site Admin can change a second Site Admin', assertSucceeds(updateDoc(doc(as(HOST), 'users/h2'), { displayName: 'H2' })));
await t('disabled Site Admin has no access', assertFails(getDoc(doc(as(H3), 'meta/backup'))));
await t('nobody makes themselves Site Admin without an invite', assertFails(setDoc(doc(as({ uid: 'zz', email: 'zz@x.com' }), 'users/zz'), { role: 'host', email: 'zz@x.com' })));
await t('a member cannot read other profiles', assertFails(getDoc(doc(as(MEMBER), 'users/h2'))));

// Removing a devotee who left: only 30+ days after leaving, final, and their payments stay.
await env.withSecurityRulesDisabled(async c => {
  const db = c.firestore();
  await setDoc(doc(db, 'organizations/A/tenants/recent'), { name: 'Recent', active: false, deleted: false, endDate: Timestamp.fromDate(new Date(Date.now() - 10 * 864e5)) });
  await setDoc(doc(db, 'organizations/A/tenants/oldleft'), { name: 'Old', active: false, deleted: false, endDate: Timestamp.fromDate(new Date(Date.now() - 45 * 864e5)) });
  await setDoc(doc(db, 'organizations/A/tenants/stay'), { name: 'Stay', active: true, deleted: false });
  await setDoc(doc(db, 'organizations/A/rentPayments/p3'), { tenantId: 'oldleft', period: '2026-08', amount: 700 });
});
const rm = { removed: true, removedAt: serverTimestamp(), removedBy: 'host' };
await t('devotee who left 10 days ago cannot be removed', assertFails(updateDoc(doc(as(HOST), 'organizations/A/tenants/recent'), rm)));
await t('active devotee cannot be removed', assertFails(updateDoc(doc(as(HOST), 'organizations/A/tenants/stay'), rm)));
await t('member cannot remove a devotee', assertFails(updateDoc(doc(as(MEMBER), 'organizations/A/tenants/oldleft'), rm)));
await t('devotee who left 45 days ago can be removed', assertSucceeds(updateDoc(doc(as(HOST), 'organizations/A/tenants/oldleft'), rm)));
await t('removal cannot be undone', assertFails(updateDoc(doc(as(HOST), 'organizations/A/tenants/oldleft'), { removed: false })));
await t('removed devotee cannot be restored', assertFails(updateDoc(doc(as(HOST), 'organizations/A/tenants/oldleft'), { active: true })));
await t('new devotee cannot start as removed', assertFails(setDoc(doc(as(HOST), 'organizations/A/tenants/newr'), { name: 'N', active: true, removed: true })));
await t('rent of a removed devotee cannot be changed', assertFails(updateDoc(doc(as(HOST), 'organizations/A/rentPayments/p3'), { amount: 1 })));
await t('rent of a removed devotee cannot be removed', assertFails((() => {
  const db = as(HOST), b = writeBatch(db);
  b.set(doc(db, 'organizations/A/deletedRentPayments/p3'), { tenantId: 'oldleft', period: '2026-08', amount: 700, deletedBy: 'host', restoredAt: null });
  b.delete(doc(db, 'organizations/A/rentPayments/p3'));
  return b.commit();
})()));
await t('a receipt number can still be stamped on it', assertSucceeds(updateDoc(doc(as(HOST), 'organizations/A/rentPayments/p3'), { receiptNo: 'R-9' })));

await env.cleanup();
console.log(`\n${n} rules tests passed`);
