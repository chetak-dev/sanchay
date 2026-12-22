import type { DocumentData, DocumentSnapshot, Timestamp } from 'firebase/firestore';

export type Role = 'host' | 'admin' | 'user' | 'unassigned';
export type AdminAccess = 'view' | 'edit' | 'audit';
export interface Perms { create: boolean; update: boolean; delete: boolean }
export const NO_PERMS: Perms = { create: false, update: false, delete: false };
export const ALL_PERMS: Perms = { create: true, update: true, delete: true };

export interface AppUser {
  uid: string; email: string; displayName: string; role: Role;
  adminAccess: AdminAccess | null; adminOrgIds: string[];
  orgAccess: Record<string, Perms>; disabled: boolean;
  /** Temporary access ends at this moment (null = no end). */
  accessUntil: Date | null;
}
export interface Org {
  id: string; name: string; deleted: boolean; balance: number | null;
  /** Members' entries above this amount wait for a manager's approval (0 = off). */
  approvalLimit: number;
  /** Closing/reopening months and restoring devotees need a second manager. */
  twoPerson: boolean;
  /** Collects rent from devotees (Rent tab, rent cards and reports). Missing = on, for organizations made before the switch. */
  rentOn: boolean;
}
export type TxType = 'credit' | 'debit';
export type MonthlyKind = 'house_rent' | 'elec_bill';
export interface Tx {
  id: string; type: TxType; amount: number; date: Date; createdBy: string;
  period: string | null; monthlyKind: MonthlyKind | null; note: string; deleted: boolean;
  /** Waiting for a manager's approval; not counted anywhere until approved. */
  pending: boolean;
  categoryId: string | null;
  /** false = added/changed by a member and not yet checked by a manager; null = older entry (treated as verified). */
  verified: boolean | null;
  verifiedByName: string;
}
export interface Category { id: string; name: string; deleted: boolean }
const CAT_COLORS = ['#4F46E5', '#0D9488', '#D97706', '#DB2777', '#7C3AED', '#0284C7', '#EA580C', '#65A30D', '#C026D3', '#0891B2', '#B45309', '#E11D48'];
/** Same category name gives the same colour in every organization and on every screen. */
export const catColor = (name: string) => {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CAT_COLORS[h % CAT_COLORS.length];
};
// Switched off for now (Dec 2026); set to true to bring back "To verify" checks / approval limits.
export const VERIFY_ON: boolean = false;
export const APPROVALS_ON: boolean = false;
export const needsVerify = (t: Tx) => VERIFY_ON && t.verified === false && !t.pending && !t.deleted;
export interface Tenant {
  id: string; name: string; monthlyRent: number; startDate: Date; startPeriod: string;
  active: boolean; endDate: Date | null; deleted: boolean; phone: string;
  /** Left 30+ days ago and taken off the lists; their months and payments still count everywhere. */
  removed: boolean;
}
/** Days a devotee stays in "Past devotees" after leaving before they can be removed. */
export const REMOVE_AFTER_DAYS = 30;
/** Date from which an offboarded devotee may be removed (null while active). */
export const removableFrom = (t: Tenant) => t.active || !t.endDate ? null : new Date(t.endDate.getTime() + REMOVE_AFTER_DAYS * 864e5);
export interface Payment {
  id: string; tenantId: string; period: string; amount: number; date: Date;
  createdBy: string; mode: string; note: string; receiptNo: string;
}
export interface Invite {
  id: string; email: string; role: Role; status: string;
  adminAccess: AdminAccess | null; adminOrgIds: string[]; orgAccess: Record<string, Perms>; accessUntil: Date | null;
}

const toDate = (v: unknown): Date => (v && typeof (v as Timestamp).toDate === 'function' ? (v as Timestamp).toDate() : new Date());
const dateOrNull = (v: unknown): Date | null => (v && typeof (v as Timestamp).toDate === 'function' ? (v as Timestamp).toDate() : null);
const adminAccessOf = (v: unknown): AdminAccess | null => (v === 'edit' || v === 'view' || v === 'audit' ? v : null);
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const num = (v: unknown) => (typeof v === 'number' ? v : 0);
const bool = (v: unknown, d = false) => (typeof v === 'boolean' ? v : d);

export function parsePerms(v: unknown): Perms {
  const m = (v ?? {}) as Record<string, unknown>;
  return { create: m.create === true, update: m.update === true, delete: m.delete === true };
}

/** `orgAccess` map; older profiles only carry a single `orgId` + `permissions`. */
export function parseOrgAccess(d: DocumentData): Record<string, Perms> {
  const raw = d.orgAccess as Record<string, unknown> | undefined;
  if (raw && Object.keys(raw).length) {
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, parsePerms(v)]));
  }
  return typeof d.orgId === 'string' ? { [d.orgId]: parsePerms(d.permissions) } : {};
}

export function parseUser(s: DocumentSnapshot): AppUser {
  const d = s.data() ?? {};
  const role = (['host', 'admin', 'user'].includes(d.role) ? d.role : 'unassigned') as Role;
  return {
    uid: s.id, email: str(d.email), displayName: str(d.displayName), role,
    adminAccess: adminAccessOf(d.adminAccess),
    adminOrgIds: Array.isArray(d.adminOrgIds) ? d.adminOrgIds : [],
    orgAccess: parseOrgAccess(d), disabled: bool(d.disabled), accessUntil: dateOrNull(d.accessUntil),
  };
}

export function parseOrg(s: DocumentSnapshot): Org {
  const d = s.data() ?? {};
  const c = d.balanceCredit, b = d.balanceDebit;
  return { id: s.id, name: str(d.name), deleted: bool(d.deleted),
    balance: typeof c === 'number' && typeof b === 'number' ? c - b : null,
    approvalLimit: num(d.approvalLimit), twoPerson: d.twoPerson === true, rentOn: d.rentOn !== false };
}

export function parseTx(s: DocumentSnapshot): Tx {
  const d = s.data() ?? {};
  return {
    id: s.id, type: d.type === 'credit' ? 'credit' : 'debit', amount: num(d.amount), date: toDate(d.date),
    createdBy: str(d.createdBy), period: typeof d.period === 'string' ? d.period : null,
    monthlyKind: d.monthlyKind === 'house_rent' || d.monthlyKind === 'elec_bill' ? d.monthlyKind : null,
    note: str(d.note), deleted: bool(d.deleted), pending: d.pending === true,
    categoryId: typeof d.categoryId === 'string' && d.categoryId ? d.categoryId : null,
    verified: typeof d.verified === 'boolean' ? d.verified : null, verifiedByName: str(d.verifiedByName),
  };
}

export function parseTenant(s: DocumentSnapshot): Tenant {
  const d = s.data() ?? {};
  let start = d.startDate ? toDate(d.startDate) : null;
  if (!start && typeof d.startPeriod === 'string') {
    const [y, m] = d.startPeriod.split('-').map(Number);
    start = new Date(y, m - 1, 1);
  }
  start ??= new Date();
  return {
    id: s.id, name: str(d.name), monthlyRent: num(d.monthlyRent), startDate: start,
    startPeriod: periodOf(start), active: bool(d.active, true), endDate: d.endDate ? toDate(d.endDate) : null,
    deleted: bool(d.deleted), phone: str(d.phone), removed: d.removed === true,
  };
}

export function parsePayment(s: DocumentSnapshot): Payment {
  const d = s.data() ?? {};
  return { id: s.id, tenantId: str(d.tenantId), period: str(d.period), amount: num(d.amount), date: toDate(d.date),
    createdBy: str(d.createdBy), mode: str(d.mode), note: str(d.note), receiptNo: str(d.receiptNo) };
}

export function parseInvite(s: DocumentSnapshot): Invite {
  const d = s.data() ?? {};
  const role = (['host', 'admin', 'user'].includes(d.role) ? d.role : 'unassigned') as Role;
  return { id: s.id, email: str(d.email), role, status: str(d.status, 'pending'),
    adminAccess: adminAccessOf(d.adminAccess),
    adminOrgIds: Array.isArray(d.adminOrgIds) ? d.adminOrgIds : [], orgAccess: parseOrgAccess(d), accessUntil: dateOrNull(d.accessUntil) };
}

/* ---------- Roles ---------- */
export const isHost = (u: AppUser) => u.role === 'host';
export const isAdmin = (u: AppUser) => u.role === 'admin';
export const isAuditor = (u: AppUser) => u.role === 'admin' && u.adminAccess === 'audit';
export const isExpired = (u: { accessUntil: Date | null }) => !!u.accessUntil && u.accessUntil.getTime() <= Date.now();
export const canViewReports = (u: AppUser) => isHost(u) || isAdmin(u);
export const managesOrg = (u: AppUser, orgId: string) =>
  isHost(u) || (isAdmin(u) && u.adminAccess === 'edit' && u.adminOrgIds.includes(orgId));
export const permsIn = (u: AppUser, orgId: string): Perms =>
  managesOrg(u, orgId) ? ALL_PERMS : u.role === 'user' ? u.orgAccess[orgId] ?? NO_PERMS : NO_PERMS;

/* ---------- Periods (YYYY-MM) ---------- */
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const periodOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const currentPeriod = () => periodOf(new Date());
export const shift = (p: string, n: number) => { const [y, m] = p.split('-').map(Number); return periodOf(new Date(y, m - 1 + n, 1)); };
export const periodLabel = (p: string) => { const [y, m] = p.split('-').map(Number); return `${MONL[m - 1]} ${y}`; };
export const periodShort = (p: string) => { const [y, m] = p.split('-').map(Number); return `${MON[m - 1]} ${y}`; };
export const periodStart = (p: string) => { const [y, m] = p.split('-').map(Number); return new Date(y, m - 1, 1); };
/** Reports never go earlier than January 2026 (same floor as the Android app). */
export const REPORT_FLOOR = '2026-01';
/** Indian financial year (April–March), identified by the year it starts in. */
export const fyOf = (p: string) => { const [y, m] = p.split('-').map(Number); return m >= 4 ? y : y - 1; };
export const fyLabel = (fy: number) => `FY ${fy}–${String(fy + 1).slice(2)}`;
export const fyMonths = (fy: number) => Array.from({ length: 12 }, (_, i) => shift(`${fy}-04`, i));

/* ---------- Formatting ---------- */
// Whole rupees everywhere: amounts are shown rounded, never with paise.
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 });
export const money = (v: number) => inr.format(Math.abs(v)).replace('₹', '₹ ');
export const smoney = (v: number) => (Math.round(v) < 0 ? '\u2212' : '') + money(v);
export const dayLabel = (d: Date) => `${String(d.getDate()).padStart(2, '0')} ${MON[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
export const dayKey = (d: Date) => `${periodOf(d)}-${String(d.getDate()).padStart(2, '0')}`;
export const timeLabel = (d: Date) => d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
export const isoDate = (d: Date) => dayKey(d);
export const initials = (s: string) => s.trim().split(/\s+/).map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase() || '?';

/* ---------- Ledger ---------- */
export const ledgerOnly = (txs: Tx[]) => txs.filter(t => !t.monthlyKind && !t.deleted && !t.pending);
export const sumType = (txs: Tx[], type: TxType) => txs.filter(t => t.type === type).reduce((s, t) => s + t.amount, 0);
export const signed = (t: Tx) => (t.type === 'credit' ? t.amount : -t.amount);

/* ---------- Rent (mirrors RentCalc.kt) ---------- */
export const paidFor = (payments: Payment[], tenantId: string, p: string) =>
  payments.filter(x => x.tenantId === tenantId && x.period === p).reduce((s, x) => s + x.amount, 0);
export function duePeriods(t: Tenant, payments: Payment[], upto: string): string[] {
  const out: string[] = [];
  let p = t.startPeriod, guard = 0;
  while (p <= upto && guard++ < 600) { if (paidFor(payments, t.id, p) <= 0) out.push(p); p = shift(p, 1); }
  return out;
}
export const expectedRent = (tenants: Tenant[], p: string) =>
  tenants.filter(t => t.active && !t.deleted && p >= t.startPeriod).reduce((s, t) => s + t.monthlyRent, 0);
export const collectedRent = (payments: Payment[], p: string) =>
  payments.filter(x => x.period === p).reduce((s, x) => s + x.amount, 0);

/** Monthly statement, same maths as the Android Reports screen. */
export function monthReport(p: string, txs: Tx[], tenants: Tenant[], overrides: Record<string, number>) {
  const inMonth = txs.filter(t => !t.deleted && !t.pending && periodOf(t.date) === p);
  const ledger = inMonth.filter(t => !t.monthlyKind);
  const house = inMonth.filter(t => t.monthlyKind === 'house_rent');
  const elec = inMonth.filter(t => t.monthlyKind === 'elec_bill');
  const expected = expectedRent(tenants, p);
  const rentTotal = overrides[p] ?? expected;
  const expenses = sumType(ledger, 'debit');
  const houseRent = house.reduce((s, t) => s + t.amount, 0);
  const elecBill = elec.reduce((s, t) => s + t.amount, 0);
  return {
    period: p, expected, rentTotal, hasOverride: overrides[p] !== undefined, expenses,
    otherIn: sumType(ledger, 'credit'), houseRent, elecBill, houseTxs: house, elecTxs: elec,
    final: rentTotal - expenses - houseRent - elecBill,
  };
}
