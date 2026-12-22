import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { syncOrgTotals, touchPresence, useBackupStatus, useCategories, useLocks, useOrgRemovals, useOverrides, usePayments, useRequests, useTenants, useTxs, useVisibleOrgs, type BackupStatus, type OrgRemoval, type OrgRequest } from './data';
import {
  canViewReports, currentPeriod, duePeriods, initials, ledgerOnly, managesOrg, MON, needsVerify, permsIn, shift, smoney, sumType,
  type AppUser, type Category, type Org, type Payment, type Perms, type Tenant, type Tx,
} from './model';
import { Empty, Icon, Logo, MadeWith, Skeleton, Splash, ThemePicker, useOnline, useUI } from './ui';
import { AppLockSheet, appLockOn } from './lock';
import { PullToRefresh, SyncTag } from './sync';
import Home from './pages/Home';
import Records, { openRecord } from './pages/Records';

// Loaded on first use (and prefetched when idle) so the first screen appears sooner.
const loadRent = () => import('./pages/Rent');
const loadReports = () => import('./pages/Reports');
const loadMore = () => import('./pages/More');
const Rent = lazy(loadRent);
const Reports = lazy(loadReports);
const Activity = lazy(() => import('./pages/Activity'));
const Account = lazy(() => loadMore().then(m => ({ default: m.Account })));
export const OrgsSheet = lazy(() => loadMore().then(m => ({ default: m.OrgsSheet })));
const CategoriesSheet = lazy(() => loadMore().then(m => ({ default: m.CategoriesSheet })));
const OrgSettingsSheet = lazy(() => loadMore().then(m => ({ default: m.OrgSettingsSheet })));
export const openBulkReminder = (ui: ReturnType<typeof useUI>, s: Scope) => void loadRent().then(m => m.openBulkReminder(ui, s));
export const openRequests = (ui: ReturnType<typeof useUI>, s: Scope) => void loadReports().then(m => m.openRequests(ui, s));
export const openRemovals = (ui: ReturnType<typeof useUI>, s: Scope) => void loadMore().then(m => m.openRemovals(ui, s));

export type Tab = 'home' | 'records' | 'rent' | 'stats' | 'members' | 'account' | 'activity';
export interface Scope {
  user: AppUser; org: Org; orgs: Org[];
  txs: Tx[] | null; tenants: Tenant[] | null; payments: Payment[] | null;
  locks: Set<string>; overrides: Record<string, number>;
  perms: Perms; manages: boolean; admin: boolean;
  go: (t: Tab, report?: string) => void; report: string;
  pickOrg: (id: string) => void;
  /** Daily Drive backup status; Site Admin only, null otherwise or while loading. */
  backup: BackupStatus | null;
  /** Pending two-person requests (managers only). */
  requests: OrgRequest[];
  /** This organization's categories, including removed ones (old entries keep their names). */
  cats: Category[];
  /** Organization removals waiting for the Site Admin (Site Admin only). */
  removals: OrgRemoval[];
}

// Always an even number of tabs, so the New button (when shown) sits exactly in the middle.
// Account lives in the avatar menu (top right) for everyone.
const NAV: { id: Tab; label: string; icon: string; admin?: boolean }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'records', label: 'Cashbook', icon: 'book' },
  { id: 'rent', label: 'Rent', icon: 'key', admin: true },
  { id: 'stats', label: 'Reports', icon: 'chart', admin: true },
];
const TITLES: Record<Tab, string> = { home: 'Home', records: 'Cashbook', rent: 'Rent', stats: 'Reports', members: 'Account & members', account: 'Account', activity: 'Activity log' };
const TABS: Tab[] = ['home', 'records', 'rent', 'stats', 'members', 'account', 'activity'];
const readHash = (): Tab => {
  const h = location.hash.replace('#', '').split('/')[0] as Tab;
  return TABS.includes(h) ? h : 'home';
};

// Sheets are rendered outside App, so they read the newest data from here.
let latestScope: Scope | null = null;
const scopeListeners = new Set<() => void>();
const subscribeScope = (l: () => void) => { scopeListeners.add(l); return () => { scopeListeners.delete(l); }; };
export function useLatestScope(fallback: Scope): Scope {
  const v = useSyncExternalStore(subscribeScope, () => latestScope);
  return v && v.org.id === fallback.org.id ? v : fallback;
}

export default function App({ user }: { user: AppUser }) {
  const ui = useUI();
  const online = useOnline();
  const admin = canViewReports(user);
  const orgsLive = useVisibleOrgs(user);
  const orgs = orgsLive.data ?? [];
  assignOrgColors(orgs.map(o => o.id));
  const [orgId, setOrgId] = useState<string | null>(() => localStorage.getItem('orgId'));
  const org = orgs.find(o => o.id === orgId) ?? orgs[0] ?? null;
  const [tab, setTab] = useState<Tab>(readHash);
  const [report, setReport] = useState('monthly');

  useEffect(() => {
    const on = () => setTab(readHash());
    addEventListener('hashchange', on); return () => removeEventListener('hashchange', on);
  }, []);
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump(x => x + 1);
    addEventListener('reminded', on); return () => removeEventListener('reminded', on);
  }, []);
  useEffect(() => { if (org) localStorage.setItem('orgId', org.id); }, [org]);
  useEffect(() => { touchPresence(user); }, [user.uid]);
  // Temporary access: reload when it ends so the "Access ended" screen shows.
  useEffect(() => {
    const ms = user.accessUntil ? user.accessUntil.getTime() - Date.now() : 0;
    if (ms <= 0 || ms > 2 ** 31 - 1) return;
    const t = setTimeout(() => location.reload(), ms + 1000);
    return () => clearTimeout(t);
  }, [user.accessUntil]);
  useEffect(() => {
    const t = setTimeout(() => { void loadMore(); if (admin) { void loadRent(); void loadReports(); } }, 2000);
    return () => clearTimeout(t);
  }, [admin]);

  const id = org?.id ?? null;
  const txs = useTxs(id);
  const tenants = useTenants(admin ? id : null);
  const payments = usePayments(admin ? id : null);
  const locks = useLocks(id);
  const overrides = useOverrides(admin ? id : null);
  const backup = useBackupStatus(user.role === 'host');
  const requests = useRequests(org && managesOrg(user, org.id) ? id : null);
  const cats = useCategories(id);
  const removals = useOrgRemovals(user.role === 'host');
  // Managers keep the stored totals (shown on organization tiles) equal to the entries.
  const canSync = !!org && managesOrg(user, org.id) && !!txs.data;
  useEffect(() => {
    if (!canSync || !org || !txs.data) return;
    const l = ledgerOnly(txs.data);
    const c = Math.round(sumType(l, 'credit') * 100) / 100, d = Math.round(sumType(l, 'debit') * 100) / 100;
    if (org.balance !== null && Math.abs(c - d - org.balance) < 0.005) return;
    const t = setTimeout(() => { void syncOrgTotals(org.id, c, d).catch(() => undefined); }, 1500);
    return () => clearTimeout(t);
  }, [canSync, org?.id, org?.balance, txs.data]);

  const nav = NAV.filter(n => (!n.admin || admin) && (n.id !== 'rent' || org?.rentOn !== false));
  // Without Rent the bar would have three tabs; "More" takes Rent's place so New stays in the middle.
  const showMore = admin && org?.rentOn === false;
  const allowed: Tab[] = [...nav.map(n => n.id), 'account', ...(user.role === 'host' ? ['members', 'activity'] as Tab[] : [])];
  const active: Tab = allowed.includes(tab) ? tab : 'home';
  const go = (t: Tab, r?: string) => { if (r) setReport(r); ui.close(); location.hash = t; scrollTo(0, 0); };
  const pickOrg = (oid: string) => { setOrgId(oid); ui.close(); };

  const scope: Scope | null = org && {
    user, org, orgs, txs: txs.data, tenants: tenants.data, payments: payments.data,
    locks: locks.data ?? new Set(), overrides: overrides.data ?? {},
    perms: permsIn(user, org.id), manages: managesOrg(user, org.id), admin, go, report, pickOrg, backup: backup.data, requests: requests.data ?? [],
    cats: cats.data ?? [], removals: removals.data ?? [],
  };
  useEffect(() => { latestScope = scope; scopeListeners.forEach(l => l()); });

  if (orgsLive.error) return <div className="center-page"><Empty icon="alert" title="Couldn't load your organizations" text="Check your connection and reload the page." /></div>;
  if (!orgsLive.data) return <Splash />;

  const openOrgs = () => ui.open(<OrgPicker user={user} orgs={orgs} current={org?.id ?? null} admin={admin} pick={pickOrg} />);

  const row = (icon: string, title: string, onClick: () => void, sub?: string, tone = '') => (
    <button key={title} className="rec" onClick={onClick}><span className={`ico soft ${tone}`}><Icon n={icon} s={20} /></span>
      <span className="grow"><span className="t">{title}</span>{sub && <span className="s">{sub}</span>}</span>{!tone && <Icon n="right" s={18} />}</button>);
  // Shared by the avatar menu and the More tab.
  const menuRows = <>
    {row('building', 'Organizations', () => ui.open(<OrgsSheet user={user} orgs={orgs} />))}
    {user.role === 'host' && row('history', 'Activity log', () => go('activity'))}
    {row('person', user.role === 'host' ? 'Account & members' : 'Account', () => go('account'), user.role === 'host' ? 'Your account, members and access, backups' : undefined)}
    <div className="rec static"><span className="ico soft"><Icon n="sun" s={20} /></span><span className="grow t">Appearance</span></div>
    <ThemePicker />
    {row('lock', 'App lock', () => ui.open(<AppLockSheet user={user} />), appLockOn(user.uid) ? 'On · PIN needed to open Sanchay' : 'Off · lock with a PIN or fingerprint')}
    {row('logout', 'Sign out', () => void loadMore().then(m => m.confirmSignOut(ui)), undefined, 'red')}
    <MadeWith />
    <div className="verline">Sanchay version {String(import.meta.env.VITE_APP_VERSION ?? 'dev')}{import.meta.env.VITE_APP_BUILT ? ` · updated ${String(import.meta.env.VITE_APP_BUILT)}` : ''}</div>
  </>;
  const openMe = () => ui.open(<>
    <div className="sh"><span className="ico" style={{ background: 'var(--brand)' }}>{initials(user.displayName || user.email)}</span>
      <span className="grow">{user.displayName || user.email}<span className="sub">{roleName(user)}</span></span>
      <button className="x" onClick={ui.close} aria-label="Close"><Icon n="x" /></button></div>
    {menuRows}
  </>);
  const openMoreMenu = () => {
    const back = () => openMoreMenu();
    ui.open(<>
      <div className="sh"><span className="grow">More</span><button className="x" onClick={ui.close} aria-label="Close"><Icon n="x" /></button></div>
      {scope?.manages && <>
        <div className="lbl menuhead">{scope.org.name}</div>
        {row('tag', 'Categories', () => ui.open(<CategoriesSheet org={scope.org} user={user} orgs={orgs} onBack={back} />), 'Expense categories for entries')}
        {row('gear', 'Organization settings', () => ui.open(<OrgSettingsSheet org={scope.org} user={user} orgs={orgs} onBack={back} />), 'Rent collection and other options')}
        <div className="lbl menuhead">You</div>
      </>}
      {menuRows}
    </>);
  };

  const openNew = () => {
    if (!scope) return;
    const canCash = scope.perms.create && !!scope.txs;
    ui.open(<>
      <div className="sh"><span className="grow">What do you want to add?</span><button className="x" onClick={ui.close} aria-label="Close"><Icon n="x" /></button></div>
      <div className="qa">
        {canCash && <button onClick={() => openRecord(ui, scope, undefined, 'debit')}><span className="q" style={{ background: 'var(--out)' }}><Icon n="cout" s={28} /></span>Cash out<small>Money paid / spent</small></button>}
        {canCash && <button onClick={() => openRecord(ui, scope, undefined, 'credit')}><span className="q" style={{ background: 'var(--in)' }}><Icon n="cin" s={28} /></span>Cash in<small>Money received</small></button>}
        {scope.manages && scope.tenants && scope.org.rentOn && <button onClick={() => void loadRent().then(m => m.openRentPicker(ui, scope))}><span className="q" style={{ background: 'var(--warn)' }}><Icon n="key" s={24} /></span>Rent received<small>From a devotee</small></button>}
      </div>
      {!canCash && !scope.manages && <div className="sh-body muted">You can view {scope.org.name}, but adding is not allowed for your account.</div>}
    </>);
  };

  const dues = scope ? dueThisMonth(scope) : 0;
  const canNew = !!scope && (scope.perms.create || scope.manages);
  const half = (nav.length + (showMore ? 1 : 0)) / 2;
  const tabBtn = (n: typeof NAV[number]) => (
    <button key={n.id} className={active === n.id ? 'on' : ''} onClick={() => go(n.id)}>
      <span className="nico"><Icon n={n.icon} />{n.id === 'rent' && dues > 0 && <span className="cnt">{dues}</span>}</span>{n.label}
    </button>);
  const moreBtn = <button key="more" className="moretab" onClick={openMoreMenu} aria-haspopup="dialog"><span className="nico"><Icon n="grid" /></span>More</button>;
  const tabs = showMore ? [...nav.map(tabBtn), moreBtn] : nav.map(tabBtn);

  return (<>
    <header className="appbar">
      <div className="bar">
        {org ? <button className="biz" onClick={openOrgs}>
          <span className="lg" style={{ background: orgColor(org.id) }}>{initials(org.name)}</span>
          <span className="grow"><span className="n"><span className="ell">{org.name}</span>{orgs.length > 1 && <Icon n="down" s={18} />}</span>
            <span className="s">{TITLES[active]}{scope && <> · <SyncTag /></>}</span></span>
        </button> : <span className="biz"><span className="n">Sanchay</span></span>}
        <button className="me" onClick={openMe} aria-label="Account">{initials(user.displayName || user.email)}</button>
      </div>
      {!online && <div className="offline" role="status"><Icon n="alert" s={15} />You're offline. Changes are kept on this device and sync when you're back online.</div>}
    </header>
    {scope && <PullToRefresh />}
    <main><Suspense fallback={<Skeleton kind={active === 'stats' ? 'report' : active === 'rent' ? 'rent' : 'list'} />}>
      {active === 'members' ? <Account user={user} orgs={orgs} s={scope} tab="members" />
        : active === 'account' ? <Account user={user} orgs={orgs} s={scope} />
        : !scope ? <Empty icon="building" title="No organization yet" text={user.role === 'host' ? 'Create your first organization from your account menu (top right).' : 'Ask the Site Admin to give you access to an organization.'} />
        : active === 'home' ? <Home s={scope} />
        : active === 'activity' ? <Activity s={scope} key={scope.org.id} />
        : active === 'records' ? <Records s={scope} />
        : active === 'rent' ? <Rent s={scope} />
        : <Reports s={scope} key={`${scope.org.id}|${report}`} />}
    </Suspense><MadeWith className="foot" /></main>
    <nav className="bnav">
      <div className="brandrow"><Logo size={30} />Sanchay</div>
      {tabs.slice(0, half)}
      {canNew && <button className="plus" onClick={openNew} aria-label="Add new"><span className="c"><Icon n="plus" /></span><span className="l">New</span></button>}
      {tabs.slice(half)}
      <MadeWith className="rail" />
    </nav>
  </>);
}

/** Organization switcher; a search box appears once there are many. */
function OrgPicker({ user, orgs, current, admin, pick }: { user: AppUser; orgs: Org[]; current: string | null; admin: boolean; pick: (id: string) => void }) {
  const ui = useUI();
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const list = needle ? orgs.filter(o => o.name.toLowerCase().includes(needle)) : orgs;
  return (<>
    <div className="sh"><span className="grow">Organizations</span><button className="x" onClick={ui.close} aria-label="Close"><Icon n="x" /></button></div>
    {orgs.length > 8 && <label className="search orgsearch"><Icon n="search" s={17} /><input placeholder={`Search ${orgs.length} organizations`} value={q} onChange={e => setQ(e.target.value)} />
      {q && <button onClick={() => setQ('')} aria-label="Clear search"><Icon n="x" s={16} /></button>}</label>}
    {list.map(o => (
      <button key={o.id} className="rec" onClick={() => pick(o.id)}>
        <span className="ico sq" style={{ background: orgColor(o.id) }}>{initials(o.name)}</span>
        <span className="grow"><span className="t ell">{o.name}</span>
          <span className="s">{managesOrg(user, o.id) ? 'You manage this' : admin ? 'View only' : describePerms(permsIn(user, o.id))}</span></span>
        {o.balance !== null && <span className="a num">{smoney(o.balance)}</span>}
        {o.id === current && <span className="tick"><Icon n="check" s={18} /></span>}
      </button>))}
    {!list.length && <div className="sh-body muted">No organization matches “{q.trim()}”.</div>}
    {user.role === 'host' && <button className="more" onClick={() => ui.open(<OrgsSheet user={user} orgs={orgs} />)}>Manage organizations</button>}
  </>);
}

// Ordered so that any first N colours are clearly different from each other.
const ORG_COLORS = ['#6366F1', '#D97706', '#10B981', '#F43F5E', '#0EA5E9', '#65A30D', '#A855F7', '#64748B', '#EC4899', '#0D9488',
  '#F97316', '#1D4ED8', '#A16207'];
const idHash = (id: string) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
let orgPalette = new Map<string, string>();
let paletteKey = '';
/** Gives every organization its own colour, in a fixed order of organizations. */
export function assignOrgColors(ids: string[]) {
  const sorted = [...ids].sort(), key = sorted.join('|');
  if (key === paletteKey) return;
  paletteKey = key;
  orgPalette = new Map(sorted.map((id, i) => [id, ORG_COLORS[i] ?? `hsl(${(i * 137.508) % 360} 60% 45%)`]));
}
/** Stable per-organization colour. */
export const orgColor = (id: string) => orgPalette.get(id) ?? ORG_COLORS[idHash(id) % ORG_COLORS.length];
const DETAIL_COLORS = ['#E5372B', '#1877F2', '#F39C12', '#29B6F6', '#8E44AD', '#16A085', '#D35400', '#2C3E50', '#C2185B', '#00897B', '#5D4037', '#3949AB'];
/** Stable colour for a record's round icon, keyed on its details text. */
export const detailColor = (s: string) => DETAIL_COLORS[[...s.toLowerCase()].reduce((a, c) => a + c.charCodeAt(0), 0) % DETAIL_COLORS.length];

export const roleName = (u: AppUser) =>
  u.role === 'host' ? 'Site Admin' : u.role === 'admin' ? (u.adminAccess === 'audit' ? 'Auditor' : `Org Admin (${u.adminAccess === 'edit' ? 'edit' : 'view'})`) : u.role === 'user' ? 'Member' : 'No access';

export function describePerms(p: Perms) {
  const l = [p.create && 'add', p.update && 'edit', p.delete && 'delete'].filter(Boolean);
  return l.length ? `Can ${l.join(', ')}` : 'View only';
}

/** The signed-in person, as recorded in change history. */
export const whoOf = (s: Scope) => ({ uid: s.user.uid, name: s.user.displayName || s.user.email, manages: s.manages });

export function dueThisMonth(s: Scope) {
  const cur = currentPeriod();
  if (!s.tenants || !s.payments) return 0;
  return s.tenants.filter(t => t.active && !t.deleted && cur >= t.startPeriod && !s.payments!.some(p => p.tenantId === t.id && p.period === cur)).length;
}

export const remindKey = (orgId: string) => `reminded:${orgId}:${currentPeriod()}`;
export const requestText = (r: OrgRequest) => r.type === 'restore' ? `restore devotee ${r.label}` : `${r.type === 'close' ? 'close' : 'reopen'} ${r.label}`;
/** Devotees reminded from this device this month. */
export function remindedThisMonth(orgId: string): string[] {
  try { const v = JSON.parse(localStorage.getItem(remindKey(orgId)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

export type Alert = { text: string; tab: Tab; report?: string; remind?: boolean; requests?: boolean; verify?: boolean; removals?: boolean };
/** Alerts for managers: approvals, second-person requests, rent reminders (from the 5th), unpaid rent, an unclosed previous month, backups. */
export function alertsFor(s: Scope): Alert[] {
  if (!s.admin) return [];
  const out: Alert[] = [];
  const waiting = s.manages ? (s.txs ?? []).filter(t => t.pending && !t.deleted).length : 0;
  if (waiting) out.push({ text: `${waiting} entr${waiting > 1 ? 'ies' : 'y'} awaiting your approval`, tab: 'records' });
  const asks = s.requests.filter(r => r.by !== s.user.uid);
  if (asks.length) out.push({ text: asks.length > 1 ? `${asks.length} requests need your confirmation` : `${asks[0].byName} asks you to confirm: ${requestText(asks[0])}`, tab: 'stats', requests: true });
  const toVerify = s.manages ? (s.txs ?? []).filter(needsVerify).length : 0;
  if (toVerify) out.push({ text: `${toVerify} entr${toVerify > 1 ? 'ies' : 'y'} added by members to verify`, tab: 'records', verify: true });
  if (s.removals.length) out.push({ text: s.removals.length > 1 ? `${s.removals.length} organizations asked to be removed` : `${s.removals[0].byName} asks to remove ${s.removals[0].orgName}`, tab: 'account', removals: true });
  const prev = shift(currentPeriod(), -1);
  const due = dueThisMonth(s);
  const unpaid = s.tenants && s.payments ? s.tenants.filter(t => t.active && !t.deleted && duePeriods(t, s.payments!, currentPeriod()).length) : [];
  const reminded = remindedThisMonth(s.org.id);
  const toRemind = unpaid.filter(t => !reminded.includes(t.id)).length;
  if (new Date().getDate() >= 5 && s.manages && toRemind) {
    out.push({ text: `Rent reminder: ${toRemind} devotee${toRemind > 1 ? 's' : ''} still to pay — send WhatsApp reminders`, tab: 'rent', remind: true });
  } else if (due) out.push({ text: `${due} devotee${due > 1 ? 's' : ''} yet to pay ${MON[new Date().getMonth()]} rent`, tab: 'rent' });
  if (s.txs && s.txs.length && !s.locks.has(prev)) out.push({ text: `${MON[+prev.slice(5) - 1]} report not closed`, tab: 'stats', report: 'close' });
  if (s.user.role === 'host' && s.backup) {
    const b = s.backup, days = b.at ? Math.floor((Date.now() - b.at.getTime()) / 864e5) : null;
    if (days === null) out.push({ text: 'Automatic backup is not set up yet', tab: 'account' });
    else if (!b.ok) out.push({ text: 'Last automatic backup failed', tab: 'account' });
    else if (days >= 2) out.push({ text: `No automatic backup for ${days} days`, tab: 'account' });
  }
  return out;
}
