import { useEffect, useState } from 'react';
import {
  collection, deleteDoc, doc, getDoc, getDocs, increment, limit, onSnapshot, orderBy, query, runTransaction,
  serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch,
  type CollectionReference, type DocumentSnapshot, type QueryDocumentSnapshot, type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { noteSnapshot } from './sync';
import {
  parseInvite, parseOrg, parsePayment, parseTenant, parseTx, parseUser, periodOf,
  type AdminAccess, type AppUser, type Category, type Invite, type MonthlyKind, type Org, type Payment, type Perms,
  type Role, type Tenant, type Tx, type TxType,
} from './model';

/* ---------- Live subscriptions ---------- */
export interface Live<T> { data: T | null; error: string | null }

function useLive<T>(key: string | null, subscribe: (set: (v: T) => void, fail: (e: Error) => void) => Unsubscribe): Live<T> {
  const [state, setState] = useState<Live<T>>({ data: null, error: null });
  useEffect(() => {
    setState({ data: null, error: null });
    if (!key) return;
    return subscribe(v => setState({ data: v, error: null }), e => setState({ data: null, error: e.message }));
    // `key` captures every input of `subscribe`.
  }, [key]);
  return state;
}

const org = (orgId: string) => doc(db, 'organizations', orgId);
const sub = (orgId: string, name: string) => collection(db, 'organizations', orgId, name);

/* ---------- Backup (Site Admin) ---------- */
export interface BackupStatus { ok: boolean; at: Date | null; file: string; count: number; error: string; folderUrl: string; sheetUrl: string; xlsx: string; sheetError: string }
/** Status written by the daily Google Drive backup script (meta/backup). `at` is null until it first runs. */
export const useBackupStatus = (enabled: boolean) => useLive<BackupStatus>(enabled ? 'meta/backup' : null, (set, fail) =>
  onSnapshot(doc(db, 'meta', 'backup'), s => {
    const d = s.data() ?? {};
    set({ ok: d.ok === true, at: d.at instanceof Timestamp ? d.at.toDate() : null, file: String(d.file ?? ''), count: Number(d.count ?? 0), error: String(d.error ?? ''),
      folderUrl: typeof d.folderUrl === 'string' && d.folderUrl.startsWith('https://drive.google.com/') ? d.folderUrl : '',
      sheetUrl: typeof d.sheetUrl === 'string' && d.sheetUrl.startsWith('https://docs.google.com/spreadsheets/') ? d.sheetUrl : '',
      xlsx: String(d.xlsx ?? ''), sheetError: String(d.sheetError ?? '') });
  }, fail));
const ORG_SUBS = ['transactions', 'tenants', 'rentPayments', 'deletedRentPayments', 'history', 'reportLocks', 'reportOverrides'] as const;
// Timestamps become {"__time": ISO} so a restore script can turn them back into Firestore timestamps.
const toPlain = (v: unknown): unknown =>
  v instanceof Timestamp ? { __time: v.toDate().toISOString() }
    : Array.isArray(v) ? v.map(toPlain)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toPlain(x)])) : v;
const dump = async (ref: CollectionReference) => (await getDocs(ref)).docs.map(d => ({ id: d.id, ...(toPlain(d.data()) as object) }));

/** Every organization (including removed ones) with all sub-collections, plus users and invites. */
export async function exportBackup() {
  const orgs = await getDocs(collection(db, 'organizations'));
  const organizations = [];
  let records = 0;
  for (const o of orgs.docs) {
    const subs: Record<string, unknown[]> = {};
    for (const n of ORG_SUBS) { subs[n] = await dump(sub(o.id, n)); records += subs[n].length; }
    organizations.push({ id: o.id, ...(toPlain(o.data()) as object), ...subs });
  }
  const users = await dump(collection(db, 'users')), invites = await dump(collection(db, 'invites'));
  const receiptCounters = await dump(collection(db, 'receiptCounters'));
  const data = { app: 'Sanchay', format: 1, project: 'bam-accounts-app', exportedAt: new Date().toISOString(), organizations, users, invites, receiptCounters };
  return { blob: new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), orgs: organizations.length, records };
}

export function useVisibleOrgs(u: AppUser): Live<Org[]> {
  // Auditors may only read their listed organizations, so they can't run the all-organizations query.
  const audit = u.role === 'admin' && u.adminAccess === 'audit';
  const ids = (audit ? u.adminOrgIds : Object.keys(u.orgAccess)).slice().sort();
  const all = !audit && (u.role === 'host' || u.role === 'admin');
  return useLive<Org[]>(`${u.uid}|${u.role}|${all ? '*' : ids.join(',')}`, (set, fail) => {
    const sort = (l: Org[]) => l.filter(o => !o.deleted).sort((a, b) => a.name.localeCompare(b.name));
    if (all) return onSnapshot(query(collection(db, 'organizations'), where('deleted', '==', false)),
      s => set(sort(s.docs.map(parseOrg))), fail);
    if (!ids.length) { set([]); return () => {}; }
    const found = new Map<string, Org | null>();
    const unsubs = ids.map(id => onSnapshot(org(id), s => {
      found.set(id, s.exists() ? parseOrg(s) : null);
      if (found.size === ids.length) set(sort([...found.values()].filter((o): o is Org => !!o)));
    }, fail));
    return () => unsubs.forEach(f => f());
  });
}

export const useTxs = (orgId: string | null) => useLive<Tx[]>(orgId && `tx|${orgId}`, (set, fail) => {
  let first = true;
  // Metadata changes too, so the sync status knows when the entries match the server.
  return onSnapshot(query(sub(orgId!, 'transactions'), orderBy('date', 'desc')), { includeMetadataChanges: true }, s => {
    noteSnapshot(s.metadata.fromCache);
    if (first || s.docChanges().length) set(s.docs.map(parseTx).filter(t => !t.deleted));
    first = false;
  }, fail);
});
/** Recycle bin: deleted (and rejected) entries, newest deletion first. */
export interface DeletedTx extends Tx { deletedAt: Date | null; deletedByName: string; rejected: boolean }
export const useDeletedTxs = (orgId: string | null) => useLive<DeletedTx[]>(orgId && `txd|${orgId}`, (set, fail) =>
  onSnapshot(query(sub(orgId!, 'transactions'), where('deleted', '==', true)), s => set(s.docs.map(d => {
    const x = d.data();
    const at = x.deletedAt ?? x.rejectedAt;
    return { ...parseTx(d), deletedAt: at instanceof Timestamp ? at.toDate() : null, deletedByName: String(x.deletedByName ?? ''), rejected: !!x.rejectedBy };
  }).sort((a, b) => (b.deletedAt?.getTime() ?? 0) - (a.deletedAt?.getTime() ?? 0) || b.date.getTime() - a.date.getTime())), fail));
export const useTenants = (orgId: string | null) => useLive<Tenant[]>(orgId && `tn|${orgId}`, (set, fail) =>
  onSnapshot(sub(orgId!, 'tenants'), s => set(s.docs.map(parseTenant).sort((a, b) => a.name.localeCompare(b.name))), fail));
export const usePayments = (orgId: string | null) => useLive<Payment[]>(orgId && `rp|${orgId}`, (set, fail) =>
  onSnapshot(sub(orgId!, 'rentPayments'), s => set(s.docs.map(parsePayment)), fail));
export const useLocks = (orgId: string | null) => useLive<Set<string>>(orgId && `lk|${orgId}`, (set, fail) =>
  onSnapshot(sub(orgId!, 'reportLocks'), s => set(new Set(s.docs.filter(d => d.get('locked') === true).map(d => d.id))), fail));
export const useOverrides = (orgId: string | null) => useLive<Record<string, number>>(orgId && `ov|${orgId}`, (set, fail) =>
  onSnapshot(sub(orgId!, 'reportOverrides'), s => set(Object.fromEntries(s.docs
    .filter(d => typeof d.get('rentTotal') === 'number').map(d => [d.id, d.get('rentTotal') as number]))), fail));
export const useUsers = (on: boolean) => useLive<AppUser[]>(on ? 'users' : null, (set, fail) =>
  onSnapshot(collection(db, 'users'), s => set(s.docs.map(parseUser).sort((a, b) => (a.displayName || a.email).localeCompare(b.displayName || b.email))), fail));
export const useInvites = (on: boolean) => useLive<Invite[]>(on ? 'invites' : null, (set, fail) =>
  onSnapshot(collection(db, 'invites'), s => set(s.docs.map(parseInvite).sort((a, b) => a.email.localeCompare(b.email))), fail));

/* ---------- Change history (organizations/{org}/history, append-only) ---------- */
export interface Who { uid: string; name: string; /** Only managers keep the organization's running totals. */ manages?: boolean }
export type HistKind = 'entry' | 'payment' | 'devotee' | 'month';
export interface HistoryItem {
  id: string; at: Date; by: string; byName: string; action: string; changes: { field: string; from: string; to: string }[];
  kind: HistKind; refId: string; label: string;
}
type Change = { field: string; from: string; to: string };
const histRef = (orgId: string) => doc(sub(orgId, 'history'));
/** `label` names the record (entry name, "Rent · devotee · month" ...) so the activity log reads well after it changes. */
const histDoc = (who: Who, kind: HistKind, refId: string, action: string, changes: Change[] = [], label = '') =>
  ({ kind, refId, action, changes, label, by: who.uid, byName: who.name, at: serverTimestamp() });
const parseHist = (d: QueryDocumentSnapshot): HistoryItem => {
  const x = d.data();
  return { id: d.id, at: x.at instanceof Timestamp ? x.at.toDate() : new Date(), by: String(x.by ?? ''), byName: String(x.byName ?? ''),
    action: String(x.action ?? ''), changes: Array.isArray(x.changes) ? x.changes : [],
    kind: (['entry', 'payment', 'devotee', 'month'].includes(x.kind) ? x.kind : 'entry') as HistKind, refId: String(x.refId ?? ''), label: String(x.label ?? '') };
};
export const useHistory = (orgId: string, refId: string) => useLive<HistoryItem[]>(`h/${orgId}/${refId}`, (set, fail) =>
  onSnapshot(query(sub(orgId, 'history'), where('refId', '==', refId)), s => set(s.docs.map(parseHist)
    .sort((a, b) => b.at.getTime() - a.at.getTime())), fail));
/** Every change in an organization, newest first (Site Admin activity log). `since` = null for all time. */
export const useActivity = (orgId: string, since: Date | null) => useLive<HistoryItem[]>(`act/${orgId}/${since?.getTime() ?? 'all'}`, (set, fail) =>
  onSnapshot(query(sub(orgId, 'history'), ...(since ? [where('at', '>=', Timestamp.fromDate(since))] : []), orderBy('at', 'desc'), limit(2000)),
    s => set(s.docs.map(parseHist)), fail));
const rs = (v: number) => '₹ ' + Math.round(v).toLocaleString('en-IN');
const ds = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
function txChanges(old: Tx, t: TxInput, catName: (id: string | null) => string): Change[] {
  const out: Change[] = [];
  if (old.type !== t.type) out.push({ field: 'Type', from: old.type === 'credit' ? 'Cash in' : 'Cash out', to: t.type === 'credit' ? 'Cash in' : 'Cash out' });
  if (old.amount !== t.amount) out.push({ field: 'Amount', from: rs(old.amount), to: rs(t.amount) });
  if (old.note !== t.note.trim()) out.push({ field: 'Name', from: old.note, to: t.note.trim() });
  if (ds(old.date) !== ds(t.date)) out.push({ field: 'Date', from: ds(old.date), to: ds(t.date) });
  if (t.categoryId !== undefined && (old.categoryId ?? null) !== (t.categoryId ?? null)) out.push({ field: 'Category', from: catName(old.categoryId), to: catName(t.categoryId ?? null) });
  return out;
}

/* ---------- Ledger writes (keep org running totals in step, like TransactionRepository.kt) ---------- */
export interface TxInput {
  type: TxType; amount: number; date: Date; note: string; period?: string | null; monthlyKind?: MonthlyKind | null; pending?: boolean;
  categoryId?: string | null;
  /** Managers' entries are verified straight away; members' wait for a manager. */
  verified?: boolean;
}

const txMap = (t: TxInput, uid: string) => ({
  type: t.type, amount: t.amount, date: Timestamp.fromDate(t.date), note: t.note.trim(),
  categoryId: t.categoryId ?? null, tenantId: null, rentPeriod: null, period: t.period ?? null, monthlyKind: t.monthlyKind ?? null,
  createdBy: uid, deleted: false, pending: t.pending ?? false, verified: t.verified ?? false,
});
const delta = (t: { type: TxType; amount: number; monthlyKind?: MonthlyKind | null; deleted?: boolean; pending?: boolean }, sign: number) =>
  t.monthlyKind || t.deleted || t.pending ? [0, 0] : t.type === 'credit' ? [sign * t.amount, 0] : [0, sign * t.amount];
const parseRaw = (s: DocumentSnapshot) => parseTx(s);

export async function addTx(orgId: string, t: TxInput, who: Who) {
  const ref = doc(sub(orgId, 'transactions'));
  const [c, d] = delta(t, 1);
  await runTransaction(db, async tr => {
    tr.set(ref, { ...txMap(t, who.uid), createdAt: serverTimestamp() });
    if ((c || d) && who.manages !== false) tr.update(org(orgId), { balanceCredit: increment(c), balanceDebit: increment(d) });
    tr.set(histRef(orgId), histDoc(who, 'entry', ref.id, t.pending ? 'Sent for approval' : 'Added', [{ field: 'Amount', from: '', to: rs(t.amount) }], t.note.trim()));
  });
}

export async function updateTx(orgId: string, id: string, t: TxInput, who: Who, catName: (id: string | null) => string = () => '') {
  const ref = doc(sub(orgId, 'transactions'), id);
  await runTransaction(db, async tr => {
    const snap = await tr.get(ref);
    const old = snap.exists() ? parseRaw(snap) : null;
    const [oc, od] = old ? delta(old, -1) : [0, 0];
    const [nc, nd] = delta(t, 1);
    tr.update(ref, {
      type: t.type, amount: t.amount, date: Timestamp.fromDate(t.date), note: t.note.trim(),
      period: t.period ?? null, monthlyKind: t.monthlyKind ?? null, pending: t.pending ?? false, updatedAt: serverTimestamp(),
      ...(t.categoryId !== undefined ? { categoryId: t.categoryId } : {}),
      ...(t.verified !== undefined ? { verified: t.verified, ...(t.verified ? { verifiedBy: who.uid, verifiedByName: who.name, verifiedAt: serverTimestamp() } : {}) } : {}),
    });
    if ((oc + nc || od + nd) && who.manages !== false) tr.update(org(orgId), { balanceCredit: increment(oc + nc), balanceDebit: increment(od + nd) });
    const changes = old ? txChanges(old, t, catName) : [];
    if (changes.length) tr.set(histRef(orgId), histDoc(who, 'entry', id, 'Edited', changes, t.note.trim()));
  });
}

export async function deleteTx(orgId: string, id: string, who: Who, reason = '') {
  const ref = doc(sub(orgId, 'transactions'), id);
  await runTransaction(db, async tr => {
    const snap = await tr.get(ref);
    const old = snap.exists() ? parseRaw(snap) : null;
    const [c, d] = old ? delta(old, -1) : [0, 0];
    tr.update(ref, { deleted: true, deletedAt: serverTimestamp(), deletedBy: who.uid, deletedByName: who.name, ...(reason ? { deleteReason: reason } : {}) });
    if ((c || d) && who.manages !== false) tr.update(org(orgId), { balanceCredit: increment(c), balanceDebit: increment(d) });
    tr.set(histRef(orgId), histDoc(who, 'entry', id, 'Deleted', [
      ...(old ? [{ field: 'Amount', from: rs(old.amount), to: '' }] : []), ...(reason ? [{ field: 'Reason', from: '', to: reason }] : [])], old?.note ?? ''));
  });
}

export async function restoreTx(orgId: string, id: string, who: Who) {
  const ref = doc(sub(orgId, 'transactions'), id);
  await runTransaction(db, async tr => {
    const snap = await tr.get(ref);
    if (!snap.exists()) return;
    const t = parseRaw(snap);
    const [c, d] = delta({ ...t, deleted: false }, 1);
    tr.update(ref, { deleted: false, restoredAt: serverTimestamp(), updatedAt: serverTimestamp() });
    if ((c || d) && who.manages !== false) tr.update(org(orgId), { balanceCredit: increment(c), balanceDebit: increment(d) });
    tr.set(histRef(orgId), histDoc(who, 'entry', id, 'Restored', [{ field: 'Amount', from: '', to: rs(t.amount) }], t.note));
  });
}

/** Manager approves a member's entry: it starts counting in the cashbook and balance. */
export async function approveTx(orgId: string, id: string, who: Who) {
  const ref = doc(sub(orgId, 'transactions'), id);
  await runTransaction(db, async tr => {
    const snap = await tr.get(ref);
    if (!snap.exists()) throw new Error('missing');
    const t = parseRaw(snap);
    const [c, d] = delta({ ...t, pending: false }, 1);
    tr.update(ref, { pending: false, approvedBy: who.uid, approvedAt: serverTimestamp() });
    if (c || d) tr.update(org(orgId), { balanceCredit: increment(c), balanceDebit: increment(d) });
    tr.set(histRef(orgId), histDoc(who, 'entry', id, 'Approved', [{ field: 'Amount', from: '', to: rs(t.amount) }], t.note));
  });
}
/** Rejected entries are soft-deleted (kept, never counted). */
export async function rejectTx(orgId: string, id: string, who: Who, note: string, amount: number) {
  const b = writeBatch(db);
  b.update(doc(sub(orgId, 'transactions'), id), { deleted: true, rejectedBy: who.uid, rejectedAt: serverTimestamp() });
  b.set(histRef(orgId), histDoc(who, 'entry', id, 'Rejected', [{ field: 'Amount', from: rs(amount), to: '' }], note));
  await b.commit();
}

export const saveOrgSettings = (orgId: string, s: { approvalLimit?: number; twoPerson?: boolean; rentOn?: boolean }) => updateDoc(org(orgId), s);
/** Managers repair the organization's running totals from its entries (members' entries don't touch them). */
export const syncOrgTotals = (orgId: string, credit: number, debit: number) =>
  updateDoc(org(orgId), { balanceCredit: credit, balanceDebit: debit });

/** Manager marks entries as checked. Has no effect on balances; one history line per entry. */
export async function verifyTxs(orgId: string, txs: Tx[], who: Who) {
  for (let i = 0; i < txs.length; i += 200) {
    const b = writeBatch(db);
    txs.slice(i, i + 200).forEach(t => {
      b.update(doc(sub(orgId, 'transactions'), t.id), { verified: true, verifiedBy: who.uid, verifiedByName: who.name, verifiedAt: serverTimestamp() });
      b.set(histRef(orgId), histDoc(who, 'entry', t.id, 'Verified', [], t.note));
    });
    await b.commit();
  }
}

/* ---------- Categories (organizations/{org}/categories; removed ones are kept for old entries) ---------- */
export const useCategories = (orgId: string | null) => useLive<Category[]>(orgId && `cat|${orgId}`, (set, fail) =>
  onSnapshot(sub(orgId!, 'categories'), s => set(s.docs.map(d => ({ id: d.id, name: String(d.get('name') ?? ''), deleted: d.get('deleted') === true }))
    .sort((a, b) => a.name.localeCompare(b.name))), fail));
/** Adds the same category to several organizations at once. */
export async function addCategory(orgIds: string[], name: string, who: Who) {
  const b = writeBatch(db);
  const ids = orgIds.map(id => {
    const ref = doc(sub(id, 'categories'));
    b.set(ref, { name: name.trim(), deleted: false, createdBy: who.uid, createdAt: serverTimestamp() });
    return ref.id;
  });
  await b.commit();
  return ids;
}
export const renameCategory = (orgId: string, id: string, name: string) => updateDoc(doc(sub(orgId, 'categories'), id), { name: name.trim(), updatedAt: serverTimestamp() });
export const setCategoryRemoved = (orgId: string, id: string, removed: boolean) => updateDoc(doc(sub(orgId, 'categories'), id), { deleted: removed, updatedAt: serverTimestamp() });

/* ---------- Removing an organization (Org Admin asks, Site Admin decides) ---------- */
export interface OrgRemoval { orgId: string; orgName: string; by: string; byName: string; at: Date; status: string; reason: string }
const parseRemoval = (d: DocumentSnapshot): OrgRemoval => {
  const x = d.data() ?? {};
  return { orgId: d.id, orgName: String(x.orgName ?? ''), by: String(x.by ?? ''), byName: String(x.byName ?? ''),
    at: x.at instanceof Timestamp ? x.at.toDate() : new Date(), status: String(x.status ?? ''), reason: String(x.reason ?? '') };
};
export const useOrgRemovals = (on: boolean) => useLive<OrgRemoval[]>(on ? 'orgRemovals' : null, (set, fail) =>
  onSnapshot(query(collection(db, 'orgRemovals'), where('status', '==', 'pending')), s => set(s.docs.map(parseRemoval)), fail));
export const useOrgRemoval = (orgId: string | null) => useLive<OrgRemoval | null>(orgId && `orgRemoval|${orgId}`, (set, fail) =>
  onSnapshot(doc(db, 'orgRemovals', orgId!), s => set(s.exists() ? parseRemoval(s) : null), fail));
export const askOrgRemoval = (o: Org, reason: string, who: Who) =>
  setDoc(doc(db, 'orgRemovals', o.id), { orgId: o.id, orgName: o.name, reason: reason.trim(), by: who.uid, byName: who.name, at: serverTimestamp(), status: 'pending' });
export const cancelOrgRemoval = (orgId: string, who: Who) => updateDoc(doc(db, 'orgRemovals', orgId), { status: 'cancelled', by: who.uid });
export async function decideOrgRemoval(r: OrgRemoval, approve: boolean, who: Who) {
  const b = writeBatch(db);
  if (approve) b.update(org(r.orgId), { deleted: true, deletedAt: serverTimestamp(), deletedBy: who.uid });
  b.update(doc(db, 'orgRemovals', r.orgId), { status: approve ? 'done' : 'rejected', decidedBy: who.uid, decidedByName: who.name, decidedAt: serverTimestamp() });
  b.set(doc(collection(db, 'auditLog')), auditDoc(who, approve ? 'Removed organization' : 'Kept organization', r.orgName, `Asked by ${r.byName}${r.reason ? ': ' + r.reason : ''}`));
  await b.commit();
}

/** House rent / electricity: one entry per kind per month, dated the 1st at noon. */
export async function setMonthlyBill(orgId: string, period: string, kind: MonthlyKind, amount: number, existing: Tx[], who: Who) {
  const [y, m] = period.split('-').map(Number);
  const note = kind === 'house_rent' ? 'House rent' : 'Electricity bill';
  const input: TxInput = { type: 'debit', amount, date: new Date(y, m - 1, 1, 12), note, period, monthlyKind: kind, verified: true };
  if (!existing.length) return addTx(orgId, input, who);
  await updateTx(orgId, existing[0].id, { ...input, note: existing[0].note || note }, who);
  for (const extra of existing.slice(1)) await deleteTx(orgId, extra.id, who);
}

/* ---------- Rent ---------- */
export interface TenantInput { name: string; monthlyRent: number; startDate: Date; phone: string }
const tenantMap = (t: TenantInput) => ({
  name: t.name.trim(), monthlyRent: t.monthlyRent, startDate: Timestamp.fromDate(t.startDate),
  startPeriod: periodOf(t.startDate), phone: t.phone.trim(),
});
const tenantRef = (orgId: string, id?: string) => (id ? doc(sub(orgId, 'tenants'), id) : doc(sub(orgId, 'tenants')));
/** Devotee change plus its history line, in one batch. */
async function tenantWrite(orgId: string, id: string | undefined, data: Record<string, unknown>, who: Who, action: string, label: string, changes: Change[] = []) {
  const ref = tenantRef(orgId, id);
  const b = writeBatch(db);
  if (id) b.update(ref, data); else b.set(ref, data);
  b.set(histRef(orgId), histDoc(who, 'devotee', ref.id, action, changes, label));
  await b.commit();
}
export const addTenant = (orgId: string, t: TenantInput, who: Who) =>
  tenantWrite(orgId, undefined, { ...tenantMap(t), active: true, createdAt: serverTimestamp() }, who, 'Added', t.name.trim(),
    [{ field: 'Monthly rent', from: '', to: rs(t.monthlyRent) }]);
export const updateTenant = (orgId: string, old: Tenant, t: TenantInput, who: Who) => {
  const changes: Change[] = [];
  if (old.name !== t.name.trim()) changes.push({ field: 'Name', from: old.name, to: t.name.trim() });
  if (old.monthlyRent !== t.monthlyRent) changes.push({ field: 'Monthly rent', from: rs(old.monthlyRent), to: rs(t.monthlyRent) });
  if (old.startPeriod !== periodOf(t.startDate)) changes.push({ field: 'Starts from', from: old.startPeriod, to: periodOf(t.startDate) });
  if (old.phone !== t.phone.trim()) changes.push({ field: 'Phone', from: old.phone, to: t.phone.trim() });
  return tenantWrite(orgId, old.id, tenantMap(t), who, 'Edited', t.name.trim(), changes);
};
export const offboardTenant = (orgId: string, t: Tenant, end: Date, who: Who) =>
  tenantWrite(orgId, t.id, { active: false, endDate: Timestamp.fromDate(end), endPeriod: periodOf(end) }, who, 'Offboarded', t.name,
    [{ field: 'Left on', from: '', to: ds(end) }]);
export const softDeleteTenant = (orgId: string, t: Tenant, who: Who) =>
  tenantWrite(orgId, t.id, { active: false, deleted: true, deletedAt: serverTimestamp(), deletedBy: who.uid }, who, 'Deleted', t.name);
export const restoreTenant = (orgId: string, t: Tenant, who: Who) =>
  tenantWrite(orgId, t.id, { active: true, deleted: false, endDate: null, endPeriod: null }, who, 'Restored', t.name);
/** Takes a devotee who left 30+ days ago off every list. The record stays, so their rent keeps counting in totals and reports. */
export const removeTenant = (orgId: string, t: Tenant, who: Who) =>
  tenantWrite(orgId, t.id, { removed: true, removedAt: serverTimestamp(), removedBy: who.uid }, who, 'Removed', t.name);

export interface PaymentInput { tenantId: string; period: string; amount: number; date: Date; mode: string; note: string }
const payMap = (p: PaymentInput) => ({ tenantId: p.tenantId, period: p.period, amount: p.amount,
  date: Timestamp.fromDate(p.date), mode: p.mode, note: p.note.trim() });
export const addPayment = async (orgId: string, p: PaymentInput, who: Who, label: string) => {
  const ref = doc(sub(orgId, 'rentPayments'));
  const b = writeBatch(db);
  b.set(ref, { ...payMap(p), createdBy: who.uid, createdAt: serverTimestamp() });
  b.set(histRef(orgId), histDoc(who, 'payment', ref.id, 'Received', [{ field: 'Amount', from: '', to: rs(p.amount) }], label));
  await b.commit();
  return ref.id;
};
export const updatePayment = async (orgId: string, id: string, p: PaymentInput, old: Payment, who: Who, label: string) => {
  const b = writeBatch(db);
  b.update(doc(sub(orgId, 'rentPayments'), id), { ...payMap(p), updatedAt: serverTimestamp() });
  const changes: Change[] = [];
  if (old.amount !== p.amount) changes.push({ field: 'Amount', from: rs(old.amount), to: rs(p.amount) });
  if (old.mode !== p.mode) changes.push({ field: 'Paid by', from: old.mode, to: p.mode });
  if (ds(old.date) !== ds(p.date)) changes.push({ field: 'Date', from: ds(old.date), to: ds(p.date) });
  if (changes.length) b.set(histRef(orgId), histDoc(who, 'payment', id, 'Edited', changes, label));
  await b.commit();
};
/** Never erased: the payment moves to deletedRentPayments (rules require that copy) and can be restored. */
export async function removePayment(orgId: string, p: Payment, who: Who, label: string, reason = '') {
  const b = writeBatch(db);
  const { id, ...rest } = p;
  b.set(doc(sub(orgId, 'deletedRentPayments'), id), {
    ...rest, date: Timestamp.fromDate(p.date), deletedAt: serverTimestamp(), deletedBy: who.uid, deletedByName: who.name, restoredAt: null, reason: reason.trim(),
  });
  b.delete(doc(sub(orgId, 'rentPayments'), id));
  b.set(histRef(orgId), histDoc(who, 'payment', id, 'Removed', [{ field: 'Amount', from: rs(p.amount), to: '' },
    ...(reason.trim() ? [{ field: 'Reason', from: '', to: reason.trim() }] : [])], label));
  await b.commit();
}
export async function restorePayment(orgId: string, r: RemovedPayment, who: Who, label: string) {
  const b = writeBatch(db);
  b.set(doc(sub(orgId, 'rentPayments'), r.id), {
    tenantId: r.tenantId, period: r.period, amount: r.amount, date: Timestamp.fromDate(r.date), mode: r.mode, note: r.note,
    createdBy: r.createdBy, createdAt: serverTimestamp(), restoredFromRemoved: true, receiptNo: r.receiptNo || null,
  });
  b.update(doc(sub(orgId, 'deletedRentPayments'), r.id), { restoredAt: serverTimestamp(), restoredBy: who.uid });
  b.set(histRef(orgId), histDoc(who, 'payment', r.id, 'Restored', [{ field: 'Amount', from: '', to: rs(r.amount) }], label));
  await b.commit();
}
export interface RemovedPayment extends Payment { deletedAt: Date; deletedByName: string; reason: string }

/** Gives a payment its permanent receipt number (SAN-2026-0042), counted per calendar year across all organizations. */
export const assignReceiptNo = (orgId: string, paymentId: string, year: number) => runTransaction(db, async tr => {
  const pref = doc(sub(orgId, 'rentPayments'), paymentId), cref = doc(db, 'receiptCounters', String(year));
  const ps = await tr.get(pref);
  if (!ps.exists()) throw new Error('payment-missing');
  const existing = ps.get('receiptNo');
  if (typeof existing === 'string' && existing) return existing;
  const cs = await tr.get(cref);
  const n = (cs.exists() ? Number(cs.get('n')) || 0 : 0) + 1;
  const no = `SAN-${year}-${String(n).padStart(4, '0')}`;
  tr.set(cref, { n, last: no, updatedAt: serverTimestamp() });
  tr.update(pref, { receiptNo: no });
  return no;
});
export const useRemovedPayments = (orgId: string | null, tenantId: string) => useLive<RemovedPayment[]>(orgId ? `rp/${orgId}/${tenantId}` : null, (set, fail) =>
  onSnapshot(query(sub(orgId!, 'deletedRentPayments'), where('tenantId', '==', tenantId)), s => set(s.docs
    .filter(d => !d.data().restoredAt)
    .map(d => ({ ...parsePayment(d), deletedAt: d.data().deletedAt instanceof Timestamp ? d.data().deletedAt.toDate() : new Date(), deletedByName: String(d.data().deletedByName ?? ''), reason: String(d.data().reason ?? '') }))
    .sort((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime())), fail));

/* ---------- Reports ---------- */
export async function setLocked(orgId: string, period: string, locked: boolean, who: Who) {
  const b = writeBatch(db);
  b.set(doc(sub(orgId, 'reportLocks'), period), { locked, lockedBy: who.uid, lockedAt: serverTimestamp() });
  b.set(histRef(orgId), histDoc(who, 'month', period, locked ? 'Closed' : 'Reopened', [], monthName(period)));
  await b.commit();
}
export async function setOverride(orgId: string, period: string, total: number | null, old: number, who: Who) {
  const b = writeBatch(db);
  const ref = doc(sub(orgId, 'reportOverrides'), period);
  if (total === null) b.delete(ref); else b.set(ref, { rentTotal: total, updatedAt: serverTimestamp() });
  b.set(histRef(orgId), histDoc(who, 'month', period, 'Edited',
    [{ field: 'Total collected', from: rs(old), to: total === null ? 'devotee total' : rs(total) }], monthName(period)));
  await b.commit();
}
const monthName = (p: string) => new Date(+p.slice(0, 4), +p.slice(5) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

/* ---------- Organizations ---------- */
/** A new organization always starts with at least one category. */
export async function createOrg(name: string, uid: string, categories: string[], rentOn: boolean) {
  const b = writeBatch(db);
  const ref = doc(collection(db, 'organizations'));
  b.set(ref, { name: name.trim(), createdBy: uid, deleted: false, rentOn, createdAt: serverTimestamp() });
  categories.forEach(c => b.set(doc(sub(ref.id, 'categories')), { name: c.trim(), deleted: false, createdBy: uid, createdAt: serverTimestamp() }));
  await b.commit();
}
export const renameOrg = (orgId: string, name: string) => updateDoc(org(orgId), { name: name.trim(), updatedAt: serverTimestamp() });
export const softDeleteOrg = (orgId: string) => updateDoc(org(orgId), { deleted: true });

/* ---------- Members (Site Admin) ---------- */
const permsMap = (p: Perms) => ({ create: p.create, update: p.update, delete: p.delete });
const accessMap = (a: Record<string, Perms>) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, permsMap(v)]));
/** Older app versions only read a single orgId + permissions. */
const legacy = (a: Record<string, Perms>) => {
  const first = Object.entries(a)[0];
  return { orgId: first ? first[0] : null, permissions: permsMap(first ? first[1] : { create: false, update: false, delete: false }) };
};

export interface AccessInput { role: Role; adminAccess: AdminAccess; adminOrgIds: string[]; orgAccess: Record<string, Perms>; accessUntil: Date | null }
function accessFields(a: AccessInput) {
  const until = { accessUntil: a.accessUntil && a.role !== 'unassigned' ? Timestamp.fromDate(a.accessUntil) : null };
  if (a.role === 'host') return { role: 'host', adminAccess: null, adminOrgIds: [], orgId: null,
    permissions: permsMap({ create: true, update: true, delete: true }), orgAccess: {}, ...until };
  if (a.role === 'admin') return { role: 'admin', adminAccess: a.adminAccess, adminOrgIds: a.adminOrgIds, orgId: null,
    permissions: permsMap({ create: false, update: false, delete: false }), orgAccess: {}, ...until };
  if (a.role === 'user') return { role: 'user', adminAccess: null, adminOrgIds: [], orgAccess: accessMap(a.orgAccess), ...legacy(a.orgAccess), ...until };
  return { role: 'unassigned', adminAccess: null, adminOrgIds: [], orgId: null,
    permissions: permsMap({ create: false, update: false, delete: false }), orgAccess: {}, accessUntil: null };
}

/* Access change history (auditLog, append-only, Site Admin). */
export interface AuditItem { id: string; at: Date; byName: string; action: string; target: string; detail: string }
const auditDoc = (who: Who, action: string, target: string, detail: string) =>
  ({ by: who.uid, byName: who.name, action, target, detail, at: serverTimestamp() });
export const useAuditLog = (on: boolean) => useLive<AuditItem[]>(on ? 'auditLog' : null, (set, fail) =>
  onSnapshot(query(collection(db, 'auditLog'), orderBy('at', 'desc'), limit(500)), s => set(s.docs.map(d => {
    const x = d.data();
    return { id: d.id, at: x.at instanceof Timestamp ? x.at.toDate() : new Date(), byName: String(x.byName ?? ''),
      action: String(x.action ?? ''), target: String(x.target ?? ''), detail: String(x.detail ?? '') };
  })), fail));

/** Also removes their invite: an old invite must never be usable to restore earlier access. */
export async function saveUserAccess(uid: string, email: string, a: AccessInput, disabled: boolean, who: Who, detail: string) {
  const b = writeBatch(db);
  b.update(doc(db, 'users', uid), { ...accessFields(a), disabled });
  if (email) b.delete(doc(db, 'invites', email.trim().toLowerCase()));
  b.set(doc(collection(db, 'auditLog')), auditDoc(who, disabled ? 'Disabled' : 'Changed access', email, detail));
  await b.commit();
}
export async function createInvite(email: string, a: AccessInput, who: Who, detail: string) {
  const e = email.trim().toLowerCase();
  const b = writeBatch(db);
  b.set(doc(db, 'invites', e), { email: e, ...accessFields(a), status: 'pending', createdBy: who.uid, createdAt: serverTimestamp() });
  b.set(doc(collection(db, 'auditLog')), auditDoc(who, 'Invited', e, detail));
  await b.commit();
}
export async function deleteInvite(id: string, who: Who) {
  const b = writeBatch(db);
  b.delete(doc(db, 'invites', id));
  b.set(doc(collection(db, 'auditLog')), auditDoc(who, 'Cancelled invite', id, ''));
  await b.commit();
}
export async function removeMember(uid: string, email: string, who: Who) {
  const b = writeBatch(db);
  b.delete(doc(db, 'users', uid));
  if (email) b.delete(doc(db, 'invites', email.trim().toLowerCase()));
  b.set(doc(collection(db, 'auditLog')), auditDoc(who, 'Removed member', email, ''));
  await b.commit();
}

/* Last active: each user stamps presence/{uid} at most once an hour. */
export function touchPresence(u: AppUser) {
  const key = `presence:${u.uid}`;
  if (Date.now() - Number(localStorage.getItem(key) ?? 0) < 3600e3) return;
  localStorage.setItem(key, String(Date.now()));
  void setDoc(doc(db, 'presence', u.uid), { at: serverTimestamp(), name: u.displayName || u.email, email: u.email }).catch(() => localStorage.removeItem(key));
}
export const usePresence = (on: boolean) => useLive<Record<string, Date>>(on ? 'presence' : null, (set, fail) =>
  onSnapshot(collection(db, 'presence'), s => set(Object.fromEntries(s.docs
    .filter(d => d.get('at') instanceof Timestamp).map(d => [d.id, (d.get('at') as Timestamp).toDate()]))), fail));

/* Monthly summary email settings (read by the Apps Script). */
export interface NotifySettings { emails: string[]; monthly: boolean }
export const useNotifySettings = (on: boolean) => useLive<NotifySettings>(on ? 'settings/notify' : null, (set, fail) =>
  onSnapshot(doc(db, 'settings', 'notify'), s => set({ emails: Array.isArray(s.get('emails')) ? s.get('emails') : [], monthly: s.get('monthly') === true }), fail));
export const saveNotifySettings = (v: NotifySettings) => setDoc(doc(db, 'settings', 'notify'), { ...v, updatedAt: serverTimestamp() });

/* ---------- Two-person check requests (organizations/{org}/requests) ---------- */
export interface OrgRequest { id: string; type: 'close' | 'reopen' | 'restore'; period: string; tenantId: string; label: string; by: string; byName: string; at: Date; status: string }
export const useRequests = (orgId: string | null) => useLive<OrgRequest[]>(orgId && `rq|${orgId}`, (set, fail) =>
  onSnapshot(query(sub(orgId!, 'requests'), where('status', '==', 'pending')), s => set(s.docs.map(d => {
    const x = d.data();
    return { id: d.id, type: x.type, period: String(x.period ?? ''), tenantId: String(x.tenantId ?? ''), label: String(x.label ?? ''),
      by: String(x.by ?? ''), byName: String(x.byName ?? ''), at: x.at instanceof Timestamp ? x.at.toDate() : new Date(), status: String(x.status) };
  })), fail));
export const lockRequestId = (period: string, close: boolean) => `lock_${period}_${close ? 'close' : 'reopen'}`;
export const askRequest = (orgId: string, id: string, r: { type: OrgRequest['type']; period?: string; tenantId?: string; label: string }, who: Who) =>
  setDoc(doc(sub(orgId, 'requests'), id), { ...r, period: r.period ?? '', tenantId: r.tenantId ?? '', by: who.uid, byName: who.name, at: serverTimestamp(), status: 'pending' });
export const cancelRequest = (orgId: string, id: string) => updateDoc(doc(sub(orgId, 'requests'), id), { status: 'cancelled' });
const doneFields = (who: Who, status: 'done' | 'rejected') => ({ status, doneBy: who.uid, doneByName: who.name, doneAt: serverTimestamp() });
export const rejectRequest = (orgId: string, id: string, who: Who) => updateDoc(doc(sub(orgId, 'requests'), id), doneFields(who, 'rejected'));
/** Second manager confirms: the change and the request update go in one write (rules check both). */
export async function approveRequest(orgId: string, r: OrgRequest, who: Who, tenant?: Tenant) {
  const b = writeBatch(db);
  if (r.type === 'restore') {
    if (!tenant) throw new Error('missing');
    b.update(tenantRef(orgId, tenant.id), { active: true, deleted: false, endDate: null, endPeriod: null });
    b.set(histRef(orgId), histDoc(who, 'devotee', tenant.id, 'Restored', [{ field: 'Asked by', from: '', to: r.byName }], tenant.name));
  } else {
    const locked = r.type === 'close';
    b.set(doc(sub(orgId, 'reportLocks'), r.period), { locked, lockedBy: who.uid, lockedAt: serverTimestamp() });
    b.set(histRef(orgId), histDoc(who, 'month', r.period, locked ? 'Closed' : 'Reopened', [{ field: 'Asked by', from: '', to: r.byName }], monthName(r.period)));
  }
  b.update(doc(sub(orgId, 'requests'), r.id), doneFields(who, 'done'));
  await b.commit();
}

/* ---------- Sign-in bootstrap (mirrors UserRepository.loadOrBootstrap) ---------- */
/** Returns false when this email has no profile and no invite: nothing is written for it. */
export async function bootstrapProfile(uid: string, email: string, displayName: string, hostEmail: string) {
  const ref = doc(db, 'users', uid);
  const mine = await getDoc(ref);
  if (mine.exists()) {
    if (mine.get('role') !== 'unassigned' || mine.get('disabled') === true) return true;
    await deleteDoc(ref);
  }
  const base = { email, displayName: displayName || email, disabled: false, createdAt: serverTimestamp() };
  if (email.toLowerCase() === hostEmail.toLowerCase()) {
    await setDoc(ref, { ...base, role: 'host', adminAccess: null, adminOrgIds: [], orgId: null,
      permissions: { create: true, update: true, delete: true }, orgAccess: {} });
    return true;
  }
  const invRef = doc(db, 'invites', email.toLowerCase());
  const inv = await getDoc(invRef).catch(() => null);
  const d = inv?.exists() ? inv.data() : null;
  if (d && d.role && d.role !== 'unassigned') {
    // Rules require an exact copy of the authorization the Site Admin created.
    await setDoc(ref, { ...base, role: d.role, adminAccess: d.adminAccess ?? null, adminOrgIds: d.adminOrgIds ?? [],
      orgId: d.orgId ?? null, permissions: d.permissions, orgAccess: d.orgAccess ?? {}, accessUntil: d.accessUntil ?? null });
    await updateDoc(invRef, { status: 'accepted', acceptedUid: uid }).catch(() => undefined);
    return true;
  }
  return false;
}
