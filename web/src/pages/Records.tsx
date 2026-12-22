import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from 'react';
import { addCategory, addTx, approveTx, deleteTx, rejectTx, restoreTx, updateTx, useDeletedTxs, useUsers, verifyTxs, type DeletedTx } from '../data';
import {
  currentPeriod, dayKey, dayLabel, isoDate, ledgerOnly, money, MON, needsVerify, periodLabel, periodOf, periodShort, APPROVALS_ON, VERIFY_ON, catColor,
  periodStart, shift, smoney, sumType, timeLabel, type Tx, type TxType,
} from '../model';
import { downloadCsv, Empty, Field, Icon, SheetBar, Skeleton, useUI, whatsapp } from '../ui';
import { useLatestScope, whoOf, type Scope } from '../App';
import { HistoryList } from '../History';

type UIApi = ReturnType<typeof useUI>;
type Range = 'month' | '6m' | '12m' | 'all';
const RANGES: [Range, string][] = [['month', 'Month'], ['6m', '6 months'], ['12m', '12 months'], ['all', 'All']];
export const openRecord = (ui: UIApi, s: Scope, t?: Tx, type: TxType = 'debit', bal?: number) => t
  ? ui.open(<EntryView s={s} tx={t} bal={bal} />)
  : ui.open(<RecordEditor s={s} initialType={type} />);

/** Entry icon: arrow in (cash in) or out (cash out), in the category's colour when it has one. */
const TypeIcon = ({ t, cat }: { t: Tx; cat?: string }) => (
  <span className={`ico tico ${t.type === 'credit' ? 'in' : 'out'}${cat ? ' cc' : ''}`} style={cat ? { '--cc': catColor(cat) } as CSSProperties : undefined}
    title={`${t.type === 'credit' ? 'Cash in' : 'Cash out'}${cat ? ` · ${cat}` : ''}`}>
    <Icon n={t.type === 'credit' ? 'cin' : 'cout'} s={20} /></span>);
export const CatLabel = ({ name }: { name: string }) => name ? <span className="cat" style={{ '--cc': catColor(name) } as CSSProperties}>{name}</span> : null;
/** Status label: amber "To verify" until a manager checks a member's entry; nothing for verified ones. */
export const VerifyTag = ({ t }: { t: Tx }) => needsVerify(t) ? <span className="vtag" title="Not verified by an admin yet">To verify</span> : null;
export const catNameOf = (s: Scope, id: string | null) => (id && s.cats.find(c => c.id === id)?.name) || '';

export const openVerify = (ui: UIApi, s: Scope, period?: string) => ui.open(<VerifySheet s={s} period={period} />);

/** Cash out or cash in? Opened by the Cashbook's floating New entry button. */
const openAddEntry = (ui: UIApi, s: Scope) => ui.open(<>
  <div className="sh"><span className="grow">New entry</span><button className="x" onClick={ui.close} aria-label="Close"><Icon n="x" /></button></div>
  <div className="qa">
    <button onClick={() => openRecord(ui, s, undefined, 'debit')}><span className="q" style={{ background: 'var(--out)' }}><Icon n="cout" s={28} /></span>Cash out<small>Money paid / spent</small></button>
    <button onClick={() => openRecord(ui, s, undefined, 'credit')}><span className="q" style={{ background: 'var(--in)' }}><Icon n="cin" s={28} /></span>Cash in<small>Money received</small></button>
  </div>
</>);

/** Entry as plain text, shared through the phone's share menu (or WhatsApp when there is none). */
function shareEntry(s: Scope, t: Tx, bal?: number) {
  const cat = catNameOf(s, t.categoryId);
  const text = [`*${s.org.name}*`, `${t.type === 'credit' ? 'Cash in' : 'Cash out'}: ${money(t.amount)}`, t.note, cat && `Category: ${cat}`,
    `Date: ${dayLabel(t.date)}, ${timeLabel(t.date)}`, bal !== undefined && `Balance after: ${smoney(bal)}`, '— Sanchay'].filter(Boolean).join('\n');
  if (navigator.share) void navigator.share({ text }).catch(() => undefined);
  else whatsapp('', text);
}

const SWIPE_GO = 76;
const ROW_LIMIT = 150;
const TIP_KEY = 'swipeTipSeen';
/** Touch screens: swipe an entry right to share it, left to edit it. A tap still opens it. */
function SwipeRow({ children, onShare, onEdit }: { children: ReactNode; onShare: () => void; onEdit?: () => void }) {
  const st = useRef<{ x: number; y: number; on: boolean | null; d: number } | null>(null);
  const dragged = useRef(false);
  const [dx, setDx] = useState(0);
  const [side, setSide] = useState<'l' | 'r' | null>(null);
  const start = (e: TouchEvent) => { dragged.current = false; st.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, on: null, d: 0 }; };
  const move = (e: TouchEvent) => {
    const s = st.current;
    if (!s) return;
    const mx = e.touches[0].clientX - s.x, my = e.touches[0].clientY - s.y;
    if (s.on === null) {
      if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
      s.on = Math.abs(mx) > Math.abs(my) * 1.3;
      if (!s.on) { st.current = null; return; }
      dragged.current = true;
    }
    const d = Math.max(onEdit ? -120 : 0, Math.min(120, mx));
    if ((Math.abs(d) >= SWIPE_GO) !== (Math.abs(s.d) >= SWIPE_GO)) navigator.vibrate?.(8);
    s.d = d;
    setDx(d);
    if (d) setSide(d > 0 ? 'l' : 'r');
  };
  const end = () => {
    const s = st.current;
    st.current = null;
    if (!s?.on) return;
    setDx(0);
    if (s.d >= SWIPE_GO || s.d <= -SWIPE_GO) localStorage.setItem(TIP_KEY, '1');
    if (s.d >= SWIPE_GO) onShare();
    else if (s.d <= -SWIPE_GO) onEdit?.();
  };
  const go = Math.abs(dx) >= SWIPE_GO;
  return (<div className={`swr ${dx ? 'drag' : ''}`} onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={end}
    onClickCapture={e => { if (dragged.current) { e.stopPropagation(); e.preventDefault(); dragged.current = false; } }}>
    {side && <div className={`swa ${side} ${go ? 'go' : ''}`} aria-hidden="true">
      <Icon n={side === 'l' ? 'share' : 'edit'} s={20} />{side === 'l' ? 'Share' : 'Edit'}</div>}
    <div className="swc" style={dx ? { transform: `translateX(${dx}px)` } : undefined}>{children}</div>
  </div>);
}

/** Managers tick member entries as checked (all ticked to start). Unticked ones simply stay unverified. */
function VerifySheet({ s: initial, period }: { s: Scope; period?: string }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const list = (s.txs ?? []).filter(t => needsVerify(t) && (!period || periodOf(t.date) === period)).sort((a, b) => a.date.getTime() - b.date.getTime());
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const picked = list.filter(t => !off.has(t.id));
  const locked = (t: Tx) => s.locks.has(periodOf(t.date));
  const toggle = (id: string) => setOff(o => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const verify = async () => {
    const ok = picked.filter(t => !locked(t));
    if (!ok.length) return;
    if (!await ui.confirm({ title: `Verify ${ok.length} entr${ok.length > 1 ? 'ies' : 'y'}?`, action: 'Verify', tone: 'g',
      message: <>You confirm these entries are correct. Balances don't change.{list.length - ok.length > 0 && <> {list.length - ok.length} unticked entr{list.length - ok.length > 1 ? 'ies stay' : 'y stays'} unverified.</>}</> })) return;
    setBusy(true);
    const done = await ui.run(() => verifyTxs(s.org.id, ok, whoOf(s)), `${ok.length} verified`);
    setBusy(false);
    if (done) { setOff(new Set()); if (ok.length === list.length) ui.close(); }
  };
  return (<>
    <SheetBar title="Verify entries" sub={`${s.org.name}${period ? ' · ' + periodLabel(period) : ''}`} onClose={ui.close} />
    <div className="sh-body">
      {!list.length ? <Empty icon="check" title="Everything is verified" text="Entries added by members appear here until an admin checks them." /> : <>
        <div className="row between mb10"><span className="faint small">{picked.length} of {list.length} ticked</span>
          <span><button className="link-btn" onClick={() => setOff(new Set())}>Tick all</button>
            <button className="link-btn" onClick={() => setOff(new Set(list.map(t => t.id)))}>Untick all</button></span></div>
        {list.map(t => <label key={t.id} className={`vrow ${off.has(t.id) ? '' : 'on'}`}>
          <input type="checkbox" checked={!off.has(t.id)} disabled={locked(t)} onChange={() => toggle(t.id)} />
          <span className="grow"><span className="t ell">{t.note || (t.type === 'credit' ? 'Cash in' : 'Cash out')}</span>
            <span className="s">{dayLabel(t.date)}{catNameOf(s, t.categoryId) ? ` · ${catNameOf(s, t.categoryId)}` : ''}{locked(t) ? ' · month closed' : ''}</span></span>
          <b className={`num ${t.type === 'credit' ? 'in' : 'out'}`}>{t.type === 'credit' ? '+' : '\u2212'}{money(t.amount)}</b>
        </label>)}
      </>}
    </div>
    {list.length > 0 && <div className="sh-acts one sticky"><button className="btn g" disabled={busy || !picked.length} onClick={() => void verify()}>
      <Icon n="check" s={16} />Verify {picked.length} selected</button></div>}
  </>);
}

export function RecordRow({ t, org, cat, onClick, bal }: { t: Tx; org: string; cat?: string; onClick: () => void; bal?: number }) {
  const label = t.note || (t.type === 'credit' ? 'Cash in' : 'Cash out');
  return (<button className="rec" onClick={onClick}>
    <TypeIcon t={t} cat={cat} />
    <span className="grow"><span className="t tl"><span className="ell">{label}</span><VerifyTag t={t} /></span><span className="s ell">{cat && <><CatLabel name={cat} /> · </>}{org} · {timeLabel(t.date)}</span></span>
    <span className={`a num ${t.type === 'credit' ? 'in' : 'out'}`}>{t.type === 'credit' ? '' : '\u2212'}{money(t.amount)}
      <small>{bal !== undefined ? `Bal ${smoney(bal)}` : dayLabel(t.date)}</small></span>
  </button>);
}

export default function Records({ s }: { s: Scope }) {
  const ui = useUI();
  const cur = currentPeriod();
  const [month, setMonth] = useState(cur);
  const [range, setRange] = useState<Range>('month');
  const [filter, setFilter] = useState<'all' | TxType>('all');
  const [q, setQ] = useState('');
  // Typing stays responsive; the list catches up when the device is free.
  const dq = useDeferredValue(q);
  const [limit, setLimit] = useState(ROW_LIMIT);
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const [dir, setDir] = useState(0);
  const [showAdv, setShowAdv] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const showSearch = searchOpen || !!q;
  const [tip, setTip] = useState(() => matchMedia('(pointer: coarse)').matches && !localStorage.getItem(TIP_KEY));
  const [adv, setAdv] = useState({ min: '', max: '', from: '', to: '', by: '', cat: '', status: '' });
  // Names for "Entered by": admins can read the member list; members only see themselves.
  const people = useUsers(s.admin && s.user.adminAccess !== 'audit');
  const names = useMemo(() => {
    const m = new Map<string, string>([[s.user.uid, 'Me']]);
    (people.data ?? []).forEach(u => { if (u.uid !== s.user.uid) m.set(u.uid, u.displayName || u.email); });
    return m;
  }, [people.data, s.user.uid]);
  const advCount = Object.values(adv).filter(Boolean).length;
  const ledger = useMemo(() => ledgerOnly(s.txs ?? []), [s.txs]);
  // Members see their own entries awaiting approval; managers see everyone's.
  const waiting = useMemo(() => (s.txs ?? []).filter(t => t.pending && !t.deleted && (s.manages || t.createdBy === s.user.uid)), [s.txs, s.manages, s.user.uid]);
  const first = useMemo(() => ledger.reduce((m, t) => (periodOf(t.date) < m ? periodOf(t.date) : m), cur), [ledger, cur]);
  const toVerify = useMemo(() => (s.txs ?? []).filter(needsVerify).length, [s.txs]);

  const searching = !!dq.trim() || advCount > 0;
  // A search or filter always looks through every month.
  const multi = (s.admin && range !== 'month') || searching;
  const from = searching || (multi && range === 'all') ? first : !multi ? month : [first, shift(cur, range === '6m' ? -5 : -11)].sort()[1];
  const to = multi ? cur : month;
  const view = useMemo(() => {
    const start = periodStart(from);
    const opening = ledger.filter(t => t.date < start).reduce((a, t) => a + (t.type === 'credit' ? t.amount : -t.amount), 0);
    const inMonth = ledger.filter(t => { const p = periodOf(t.date); return p >= from && p <= to; }).sort((a, b) => a.date.getTime() - b.date.getTime());
    let run = opening;
    const rows = inMonth.map(t => ({ t, bal: (run += t.type === 'credit' ? t.amount : -t.amount) }));
    const needle = dq.trim().toLowerCase();
    const min = parseFloat(adv.min), max = parseFloat(adv.max);
    const match = (t: Tx) => (filter === 'all' || t.type === filter) && (!needle || t.note.toLowerCase().includes(needle))
      && (!(min >= 0) || t.amount >= min) && (!(max >= 0) || t.amount <= max)
      && (!adv.from || isoDate(t.date) >= adv.from) && (!adv.to || isoDate(t.date) <= adv.to) && (!adv.by || t.createdBy === adv.by)
      && (!adv.cat || (adv.cat === '-' ? !t.categoryId : t.categoryId === adv.cat))
      && (!adv.status || (adv.status === 'todo' ? needsVerify(t) : !needsVerify(t)));
    const shown = rows.filter(r => match(r.t)).reverse();
    const found = { inn: sumType(shown.map(r => r.t), 'credit'), out: sumType(shown.map(r => r.t), 'debit') };
    return { opening, closing: run, inn: sumType(inMonth, 'credit'), out: sumType(inMonth, 'debit'), shown, rows, found };
  }, [ledger, from, to, filter, dq, adv]);
  useEffect(() => { setLimit(ROW_LIMIT); }, [from, to, filter, dq, adv]);
  const groups = useMemo(() => {
    const g: { p: string; rows: typeof view.shown; inn: number; out: number }[] = [];
    for (const r of view.shown) {
      const p = periodOf(r.t.date);
      let last = g[g.length - 1];
      if (!last || last.p !== p) g.push(last = { p, rows: [], inn: 0, out: 0 });
      last.rows.push(r);
      if (r.t.type === 'credit') last.inn += r.t.amount; else last.out += r.t.amount;
    }
    return g;
  }, [view.shown]);

  const swipe = useRef<{ x: number; y: number } | null>(null);
  if (!s.txs) return <Skeleton kind="cashbook" />;
  const locked = !multi && s.locks.has(month);
  const canPrev = month > first, canNext = month < cur;
  const goMonth = (n: number) => { setDir(n); setMonth(shift(month, n)); };
  // Horizontal swipe on the list changes month (only in single-month view, not while searching).
  const onTouchStart = (e: TouchEvent) => { swipe.current = multi || (e.target as Element).closest('.swr') ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e: TouchEvent) => {
    const st = swipe.current; swipe.current = null;
    if (!st) return;
    const dx = e.changedTouches[0].clientX - st.x, dy = e.changedTouches[0].clientY - st.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx > 0 && canPrev) goMonth(-1);
    else if (dx < 0 && canNext) goMonth(1);
  };
  const canAdd = s.perms.create;
  const spanLabel = searching ? 'all months' : multi ? `${periodShort(from)} – ${periodShort(to)}` : periodLabel(month);
  const spanShort = !multi ? periodShort(month) : searching || range === 'all' ? 'All' : range === '6m' ? '6 months' : '12 months';
  // Always the all-time balance, whichever month is being viewed.
  const total = ledger.reduce((a, t) => a + (t.type === 'credit' ? t.amount : -t.amount), 0);
  const csv = () => downloadCsv(`${s.org.name} cashbook ${multi ? `${periodShort(from)} to ${periodShort(to)}` : periodShort(month)}.csv`, [
    ['Date', 'Time', 'Details', 'Category', 'Cash in', 'Cash out', 'Balance', ...(VERIFY_ON ? ['Status'] : [])],
    ...view.rows.map(r => [dayLabel(r.t.date), timeLabel(r.t.date), r.t.note, catNameOf(s, r.t.categoryId), r.t.type === 'credit' ? r.t.amount : '', r.t.type === 'debit' ? r.t.amount : '',
      Math.round(r.bal * 100) / 100, ...(VERIFY_ON ? [needsVerify(r.t) ? 'To verify' : 'Verified'] : [])]),
  ]);

  // Newest two months start open; searching opens everything.
  const isOpen = (p: string, i: number) => !multi || searching || (openMap[p] ?? i < 2);
  const anyOpen = groups.some((g, i) => isOpen(g.p, i));
  // Very long lists (searches, many months) are drawn in pages so phones stay fast.
  const openRows = !multi ? view.shown.length : groups.reduce((a, g, i) => a + (isOpen(g.p, i) ? g.rows.length : 0), 0);
  const hidden = openRows - Math.min(limit, openRows);
  let budget = limit;
  const take = <T,>(rows: T[]) => { const r = rows.slice(0, Math.max(0, budget)); budget -= r.length; return r; };
  const toggleAll = () => setOpenMap(Object.fromEntries(groups.map(g => [g.p, !anyOpen])));
  const rowEl = ({ t, bal }: (typeof view.shown)[number]) => {
    const label = t.note || (t.type === 'credit' ? 'Cash in' : 'Cash out');
    const credit = t.type === 'credit';
    const editable = s.perms.update && !s.locks.has(periodOf(t.date));
    return (<SwipeRow key={t.id} onShare={() => shareEntry(s, t, bal)}
      onEdit={editable ? async () => {
        if (await ui.confirm({ title: 'Edit this entry?', action: 'Edit', cancel: 'Cancel',
          message: <>{credit ? 'Cash in' : 'Cash out'} <b>{money(t.amount)}</b> · {label} · {dayLabel(t.date)}</> })) ui.open(<RecordEditor s={s} tx={t} initialType={t.type} />);
      } : undefined}>
      <button className="erow" onClick={() => openRecord(ui, s, t, t.type, bal)}>
      <span className="e">
        <span className="grow"><span className="tl"><span className="nm">{label}</span><VerifyTag t={t} /></span>
          <span className="t"><span>{timeLabel(t.date)}</span><CatLabel name={catNameOf(s, t.categoryId)} /></span></span></span>
      <span className="amt num"><b className={credit ? 'in' : 'out'}>{credit ? '+' : '\u2212'}{money(t.amount)}</b><small>Bal {smoney(bal)}</small></span>
      <span className="c o num">{credit ? '' : money(t.amount)}</span>
      <span className="c i num">{credit ? money(t.amount) : ''}</span>
      <span className="bc num">{smoney(bal)}</span>
    </button></SwipeRow>);
  };
  // Entries of one day share a card; the date sits in a calendar-style rail on its left instead of a header.
  const today = dayKey(new Date());
  const days = (rows: typeof view.shown) => {
    const out: { d: string; date: Date; rows: typeof view.shown }[] = [];
    rows.forEach(r => { const d = dayKey(r.t.date), last = out[out.length - 1]; if (last && last.d === d) last.rows.push(r); else out.push({ d, date: r.t.date, rows: [r] }); });
    return out.map(b => (<div key={b.d + b.rows[0].t.id} className="dayblk">
      <div className={`dgut ${b.d === today ? 'today' : ''}`} title={dayLabel(b.date)}>
        <span className="dg"><small>{b.d === today ? 'Today' : b.date.toLocaleDateString('en-IN', { weekday: 'short' })}</small>
          <b>{b.date.getDate()}</b><small>{MON[b.date.getMonth()]}</small></span></div>
      <div className="drows">{b.rows.map(rowEl)}</div>
    </div>));
  };
  return (<>
    <div className="hero" />
    <div className="over card">
      <div className="sum">
        <div><div className="lbl">Current balance</div>
          <div className={`v num ${total < 0 ? 'out' : ''}`}>{smoney(total)}</div><div className="faint small">Till today</div></div>
        <div>
          <div className="row between"><span className="lbl">In · {spanShort}</span><b className="num in">{money(view.inn)}</b></div>
          <div className="row between mt8"><span className="lbl">Out · {spanShort}</span><b className="num out">{money(view.out)}</b></div>
        </div>
      </div>
      <div className="sumfoot">
        {s.admin && <button onClick={() => s.go('stats', 'cash')}><Icon n="file" s={15} />Report</button>}
        <button onClick={csv} disabled={!view.rows.length}><Icon n="dl" s={15} />Download</button>
        {s.manages && <button onClick={() => ui.open(<RecycleBin s={s} />)}><Icon n="archive" s={15} />Archived</button>}
      </div>
    </div>
    <div className="wrap">
      {/* Row 1: month (or search box), period, search, filters. Row 2: All / Cash in / Cash out. */}
      {showSearch ? <div className="cbtb">
        <button className="tbi" onClick={() => { setQ(''); setSearchOpen(false); }} aria-label="Close search"><Icon n="left" s={20} /></button>
        <label className="tbsearch"><Icon n="search" s={17} /><input autoFocus placeholder="Search all months" value={q} onChange={e => setQ(e.target.value)} />
          {q && <button onClick={() => setQ('')} aria-label="Clear search"><Icon n="x" s={16} /></button>}</label>
      </div> : <div className="cbtb">
        {searching ? <div className="tbmonth"><b>Filtering all months<small>{view.shown.length} match{view.shown.length === 1 ? '' : 'es'}</small></b></div>
          : multi ? <div className="tbmonth"><b>{spanLabel}<small>{view.rows.length} entries</small></b></div>
          : <div className="tbmonth">
            <button onClick={() => goMonth(-1)} disabled={!canPrev} aria-label="Previous month"><Icon n="left" s={20} /></button>
            <b>{periodShort(month)}{locked && <span className="faint"> <Icon n="lock" s={13} /></span>}</b>
            <button onClick={() => goMonth(1)} disabled={!canNext} aria-label="Next month"><Icon n="right" s={20} /></button>
          </div>}
        {s.admin && <label className="tbpill" title="Period"><select value={range} onChange={e => setRange(e.target.value as Range)} aria-label="Period">
          {RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><Icon n="down" s={14} /></label>}
        <button className="tbi" onClick={() => setSearchOpen(true)} aria-label="Search"><Icon n="search" s={19} /></button>
        <button className={`tbi ${advCount || showAdv ? 'on' : ''}`} onClick={() => setShowAdv(v => !v)} aria-expanded={showAdv} aria-label="Filters">
          <Icon n="filter" s={19} />{advCount > 0 && <span className="tbcnt">{advCount}</span>}</button>
      </div>}
      {showSearch && !q.trim() && <div className="tbnote">Type a name to search every month</div>}
      <div className="tbtype">
        {([['all', 'All'], ['credit', 'Cash in'], ['debit', 'Cash out']] as const).map(([v, l]) =>
          <button key={v} className={filter === v ? 'on' : ''} onClick={() => setFilter(v)}>{l}</button>)}
        {s.manages && (toVerify > 0 || adv.status === 'todo') && <button className={`vt ${adv.status === 'todo' ? 'on' : ''}`}
          onClick={() => setAdv(a => ({ ...a, status: a.status === 'todo' ? '' : 'todo' }))}>To verify · {toVerify}</button>}
      </div>
      {showAdv && <div className="card advf">
        <div className="advgrid">
          <div className="fld nomb"><label>Amount from (₹)</label><input inputMode="numeric" value={adv.min} placeholder="0" onChange={e => setAdv(a => ({ ...a, min: e.target.value.replace(/\D/g, '') }))} /></div>
          <div className="fld nomb"><label>Amount up to (₹)</label><input inputMode="numeric" value={adv.max} placeholder="any" onChange={e => setAdv(a => ({ ...a, max: e.target.value.replace(/\D/g, '') }))} /></div>
          <div className="fld nomb"><label>Date from</label><input type="date" value={adv.from} max={adv.to || undefined} onChange={e => setAdv(a => ({ ...a, from: e.target.value }))} /></div>
          <div className="fld nomb"><label>Date to</label><input type="date" value={adv.to} min={adv.from || undefined} onChange={e => setAdv(a => ({ ...a, to: e.target.value }))} /></div>
          <div className="fld nomb span2"><label>Entered by</label><select value={adv.by} onChange={e => setAdv(a => ({ ...a, by: e.target.value }))}>
            <option value="">Anyone</option>{[...names].map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></div>
          <div className="fld nomb"><label>Category</label><select value={adv.cat} onChange={e => setAdv(a => ({ ...a, cat: e.target.value }))}>
            <option value="">Any</option><option value="-">No category</option>{s.cats.map(c => <option key={c.id} value={c.id}>{c.name}{c.deleted ? ' (removed)' : ''}</option>)}</select></div>
          {VERIFY_ON && <div className="fld nomb"><label>Status</label><select value={adv.status} onChange={e => setAdv(a => ({ ...a, status: e.target.value }))}>
            <option value="">Any</option><option value="todo">To verify</option><option value="ok">Verified</option></select></div>}
        </div>
        <div className="row between mt10"><span className="faint small">Filters look through every month.</span>
          <button className="link-btn" disabled={!advCount} onClick={() => setAdv({ min: '', max: '', from: '', to: '', by: '', cat: '', status: '' })}>Clear filters</button></div>
      </div>}
      {s.manages && toVerify > 0 && adv.status !== 'todo' && <button className="alert vbar" onClick={() => setAdv(a => ({ ...a, status: 'todo' }))}><Icon n="check" s={18} />
        <span className="grow"><b>{toVerify} entr{toVerify > 1 ? 'ies' : 'y'} by members to verify</b></span><span className="link-btn">Show</span></button>}
      {s.manages && adv.status === 'todo' && (() => {
        const pick = view.shown.map(r => r.t).filter(t => needsVerify(t) && !s.locks.has(periodOf(t.date)));
        return <div className="card vsel">
          <div className="row between wrapflex gap8"><span><b>{pick.length}</b> entr{pick.length === 1 ? 'y' : 'ies'} not verified{advCount > 1 ? ' (with your other filters)' : ''}</span>
            <span className="row gap8"><button className="btn o sm" onClick={() => openVerify(ui, s)}>Choose…</button>
              <button className="btn g sm" disabled={!pick.length} onClick={async () => {
                if (!await ui.confirm({ title: `Verify all ${pick.length}?`, action: 'Verify all', tone: 'g',
                  message: 'You confirm every entry in this list is correct. Balances don’t change.' })) return;
                await ui.run(() => verifyTxs(s.org.id, pick, whoOf(s)), `${pick.length} verified`);
              }}><Icon n="check" s={15} />Select all & verify</button></span></div>
        </div>;
      })()}
      {locked && <div className="note"><Icon n="lock" s={16} /><span>{periodLabel(month)} is closed. No new entries can be added to it and its entries can't be changed.</span></div>}
      {waiting.length > 0 && <div className="card waitcard">
        <div className="card-h"><h2><Icon n="history" s={16} /> Awaiting approval</h2><span className="faint small">{waiting.length} · not counted yet</span></div>
        {waiting.map(t => <RecordRow key={t.id} t={t} org={s.manages ? 'Tap to approve or reject' : 'Waiting for a manager'} onClick={() => openRecord(ui, s, t)} />)}
      </div>}
      {searching && view.shown.length > 0 && <div className="note"><Icon n="search" s={16} /><span>{view.shown.length} matching entr{view.shown.length === 1 ? 'y' : 'ies'}: in <b className="in">{money(view.found.inn)}</b> · out <b className="out">{money(view.found.out)}</b></span></div>}
      {tip && view.shown.length > 0 && <div className="note tipnote"><Icon n="share" s={16} />
        <span className="grow">Tip: swipe an entry <b>right to share</b> it{s.perms.update ? <>, <b>left to edit</b> it</> : ''}.</span>
        <button className="x" onClick={() => { localStorage.setItem(TIP_KEY, '1'); setTip(false); }} aria-label="Hide tip"><Icon n="x" s={16} /></button></div>}
      <div className={`swipe ${dir > 0 ? 'from-r' : dir < 0 ? 'from-l' : ''}`} key={multi ? 'multi' : month} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="lhead ledger"><span>Entries{multi && !searching && groups.length > 1 && <button className="link-btn" onClick={toggleAll}>{anyOpen ? 'Collapse all' : 'Expand all'}</button>}</span>
        <span className="r">Cash out</span><span className="r">Cash in</span><span className="r bh">Balance</span></div>
      {!view.shown.length ? <div className="card"><Empty icon="book" title={searching || filter !== 'all' ? 'Nothing matches' : `No entries in ${spanLabel}`}
        text={searching || filter !== 'all' ? 'Try another word or clear the filters.' : canAdd && !locked ? 'Tap New entry at the bottom right to add one.' : undefined} /></div>
        : !multi ? days(take(view.shown))
        : groups.map((g, i) => {
          const o = isOpen(g.p, i);
          return (<div key={g.p} className="mgroup">
            <button className={`mhead ${o ? 'on' : ''}`} onClick={() => setOpenMap(m => ({ ...m, [g.p]: !o }))} aria-expanded={o}>
              <Icon n={o ? 'down' : 'right'} s={18} />
              <span className="grow"><b>{periodLabel(g.p)}</b>
                <small>{g.rows.length} entr{g.rows.length === 1 ? 'y' : 'ies'}{s.locks.has(g.p) ? ' · closed' : ''}</small></span>
              <span className="mt"><span className="num out">−{money(g.out)}</span><span className="num in">+{money(g.inn)}</span></span>
            </button>
            {o && budget > 0 && days(take(g.rows))}
          </div>);
        })}
      {hidden > 0 && <button className="btn o morerows" onClick={() => setLimit(l => l + ROW_LIMIT)}>Show more entries · {hidden} left</button>}
      </div>
    </div>
    {canAdd && <><div className="fabspace" /><button className="fab" onClick={() => openAddEntry(ui, s)} aria-label="New entry"><Icon n="plus" s={22} /><span>New entry</span></button></>}
  </>);
}

/** Recycle bin (managers): deleted and rejected entries, restorable any time unless their month is closed. */
function RecycleBin({ s: initial }: { s: Scope }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const bin = useDeletedTxs(s.org.id);
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const list = (bin.data ?? []).filter(t => !t.monthlyKind && (!needle || t.note.toLowerCase().includes(needle)));
  const restore = async (t: DeletedTx) => {
    if (!await ui.confirm({ title: 'Restore this entry?', action: 'Restore',
      message: <>{t.note || 'Entry'} · <b>{money(t.amount)}</b> on {dayLabel(t.date)} {t.pending ? 'goes back to Awaiting approval.' : 'counts in the cashbook and balance again.'}</> })) return;
    await ui.run(() => restoreTx(s.org.id, t.id, whoOf(s)), 'Entry restored');
  };
  return (<>
    <SheetBar title="Archived entries" sub={s.org.name} onClose={ui.close} />
    <div className="sh-body">
      <div className="note"><Icon n="archive" s={16} /><span>Deleted entries are archived here and never erased. Restore one to count it again.</span></div>
      <label className="search mb10"><Icon n="search" s={17} /><input placeholder="Search archived entries" value={q} onChange={e => setQ(e.target.value)} /></label>
      {bin.error ? <div className="muted">Couldn't load archived entries.</div>
        : !bin.data ? <div className="muted">Hare Krishna, please wait…</div>
        : !list.length ? <Empty icon="archive" title={needle ? 'Nothing matches' : 'Nothing archived'} />
        : list.slice(0, 300).map(t => {
          const locked = s.locks.has(periodOf(t.date));
          return (<div key={t.id} className="rec static boxed mb6">
            <span className={`ico tico ${t.type === 'credit' ? 'in' : 'out'}`}><Icon n={t.type === 'credit' ? 'cin' : 'cout'} s={18} /></span>
            <span className="grow"><span className="t ell">{t.note || (t.type === 'credit' ? 'Cash in' : 'Cash out')} · {money(t.amount)}</span>
              <span className="s">{dayLabel(t.date)} · {t.rejected ? 'Rejected' : 'Deleted'}{t.deletedAt ? ` ${dayLabel(t.deletedAt)}` : ''}{t.deletedByName ? ` by ${t.deletedByName}` : ''}</span></span>
            {locked ? <span className="faint small" title="Reopen the month to restore"><Icon n="lock" s={14} /></span>
              : <button className="btn o sm" onClick={() => void restore(t)}>Restore</button>}
          </div>);
        })}
    </div>
  </>);
}

/** Most-used details of this type, so frequent records are one tap. */
function suggestions(ledger: Tx[], type: TxType): string[] {
  const count = new Map<string, number>();
  ledger.filter(t => t.type === type && t.note.trim()).forEach(t => count.set(t.note.trim(), (count.get(t.note.trim()) ?? 0) + 1));
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => n);
}

const DELETE_REASONS = ['Entered twice', 'Wrong amount', 'Wrong date', 'Wrong organization'];

/** Deleting is deliberately slow: pick a reason and type the amount. It still goes to Archived and can be restored. */
function DeleteEntrySheet({ s, tx }: { s: Scope; tx: Tx }) {
  const ui = useUI();
  const [why, setWhy] = useState('');
  const [other, setOther] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const reason = why === 'Other' ? other.trim() : why;
  const amountText = String(Math.round(tx.amount));
  const amountOk = typed.replace(/[,\s₹]/g, '') === amountText;
  const label = tx.note || (tx.type === 'credit' ? 'Cash in' : 'Cash out');
  const go = async () => {
    setBusy(true);
    const ok = await ui.run(() => deleteTx(s.org.id, tx.id, whoOf(s), reason));
    setBusy(false);
    if (!ok) return;
    ui.guard(null); ui.close();
    ui.toast('Entry deleted', () => { void ui.run(() => restoreTx(s.org.id, tx.id, whoOf(s)), 'Entry restored'); });
  };
  return (<>
    <SheetBar title="Delete entry" sub={s.org.name} tone="o" onClose={() => ui.open(<EntryView s={s} tx={tx} />)} />
    <div className="sh-body">
      <div className="delsum"><b>{label}</b><span className={`num ${tx.type === 'credit' ? 'in' : 'out'}`}>{tx.type === 'credit' ? '+' : '\u2212'}{money(tx.amount)}</span>
        <small>{dayLabel(tx.date)} · {timeLabel(tx.date)}{catNameOf(s, tx.categoryId) ? ` · ${catNameOf(s, tx.categoryId)}` : ''}</small></div>
      <div className="lbl">1 · Why are you deleting it? <span className="red">*</span></div>
      <div className="sugg">{[...DELETE_REASONS, 'Other'].map(r => <button key={r} className={why === r ? 'on' : ''} onClick={() => setWhy(r)}>{why === r && '✓ '}{r}</button>)}</div>
      {why === 'Other' && <Field label="Reason"><input value={other} maxLength={120} autoFocus onChange={e => setOther(e.target.value)} placeholder="e.g. Added by mistake" /></Field>}
      <div className="lbl mt12">2 · Type the amount <b>{amountText}</b> to confirm <span className="red">*</span></div>
      <div className="fld big"><span className="rs">₹</span><input inputMode="numeric" value={typed} placeholder="Type the amount" onChange={e => setTyped(e.target.value)} /></div>
      <div className="note"><Icon n="trash" s={16} /><span>The entry leaves the cashbook and the balance changes. It is kept in <b>Archived</b> in the Cashbook, where a manager can restore it, and the reason is saved in its history.</span></div>
    </div>
    <div className="sh-acts">
      <button className="btn o" onClick={() => ui.open(<EntryView s={s} tx={tx} />)}>Keep entry</button>
      <button className="btn r" disabled={busy || !reason || !amountOk} onClick={() => void go()}><Icon n="trash" s={16} />{busy ? 'Deleting…' : 'Delete'}</button>
    </div>
  </>);
}

/** Read-only entry details; people allowed to change entries get Edit / Delete. */
function EntryView({ s: initial, tx: t0, bal }: { s: Scope; tx: Tx; bal?: number }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const tx = s.txs?.find(x => x.id === t0.id) ?? t0;
  const locked = s.locks.has(periodOf(tx.date));
  const canEdit = s.perms.update && !locked, canDelete = s.perms.delete && !locked;
  const credit = tx.type === 'credit';
  const changed = tx.amount !== t0.amount || tx.type !== t0.type || tx.date.getTime() !== t0.date.getTime();
  const review = tx.pending && s.manages && !locked;
  const decide = async (ok: boolean) => {
    if (!await ui.confirm(ok
      ? { title: 'Approve this entry?', action: 'Approve', tone: 'g', message: <>{tx.note} · <b>{money(tx.amount)}</b> starts counting in the cashbook and balance.</> }
      : { title: 'Reject this entry?', action: 'Reject', tone: 'r', message: <>{tx.note} · <b>{money(tx.amount)}</b> will not be counted. It stays in the activity log.</> })) return;
    if (await ui.run(() => ok ? approveTx(s.org.id, tx.id, whoOf(s)) : rejectTx(s.org.id, tx.id, whoOf(s), tx.note, tx.amount), ok ? 'Entry approved' : 'Entry rejected')) ui.close();
  };
  return (<>
    <SheetBar title={credit ? 'Cash in' : 'Cash out'} sub={s.org.name} tone={credit ? 'i' : 'o'} onClose={ui.close} />
    <div className="sh-body">
      <div className={`tpill ${credit ? 'in' : 'out'}`}><Icon n={credit ? 'cin' : 'cout'} s={16} />{credit ? 'Cash in · money received' : 'Cash out · money paid'}</div>
      {tx.pending && <div className="note warn"><Icon n="history" s={16} /><span><b>Awaiting approval.</b> Above the approval limit of {money(s.org.approvalLimit)}, so it isn't counted until a manager approves it.</span></div>}
      <div className={`entry-amt num ${credit ? 'in' : 'out'}`}>{credit ? '+' : '\u2212'} {money(tx.amount)}</div>
      <div className="kv"><span>Details</span><b>{tx.note || '—'}</b></div>
      {(tx.categoryId || s.cats.some(c => !c.deleted)) && <div className="kv"><span>Category</span><b>{catNameOf(s, tx.categoryId) || '—'}</b></div>}
      {(tx.pending || VERIFY_ON) && <div className="kv"><span>Status</span><b>{tx.pending ? 'Awaiting approval' : needsVerify(tx) ? <span className="vtag">To verify</span>
        : tx.verifiedByName ? <span className="green">Verified by {tx.verifiedByName}</span> : <span className="green">Verified</span>}</b></div>}
      <div className="kv"><span>Date</span><b>{dayLabel(tx.date)} · {timeLabel(tx.date)}</b></div>
      {bal !== undefined && !changed && <div className="kv"><span>Balance after</span><b className="num">{smoney(bal)}</b></div>}
      <div className="kv"><span>Organization</span><b>{s.org.name}</b></div>
      {locked && <div className="note mt12 nomb"><Icon n="lock" s={16} /><span>{periodLabel(periodOf(tx.date))} is closed. Reopen it in Reports to change this entry.</span></div>}
      {!locked && !canEdit && !canDelete && <div className="faint small mt12">View only. Ask an admin if this needs to change.</div>}
      <HistoryList orgId={s.org.id} refId={tx.id} />
      {canDelete && <button className="link-btn red mt16 delink" onClick={() => ui.open(<DeleteEntrySheet s={s} tx={tx} />)}><Icon n="trash" s={15} />Delete this entry…</button>}
    </div>
    {review && <div className="sh-acts">
      <button className="btn o danger" onClick={() => void decide(false)}>Reject</button>
      <button className="btn g" onClick={() => void decide(true)}><Icon n="check" s={16} />Approve</button>
    </div>}
    {s.manages && needsVerify(tx) && !locked && <div className="sh-acts one">
      <button className="btn g" onClick={async () => { if (await ui.run(() => verifyTxs(s.org.id, [tx], whoOf(s)), 'Entry verified')) ui.close(); }}>
        <Icon n="check" s={16} />Mark as verified</button></div>}
    {canEdit && <div className="sh-acts one">
      <button className="btn b" onClick={() => ui.open(<RecordEditor s={s} tx={tx} initialType={tx.type} />)}><Icon n="edit" s={16} />Edit</button>
    </div>}
  </>);
}

/** Simple add / edit form for a cashbook entry. */
function RecordEditor({ s: initial, tx, initialType }: { s: Scope; tx?: Tx; initialType: TxType }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const [type, setType] = useState<TxType>(tx?.type ?? initialType);
  const [amount, setAmount] = useState(tx ? String(Math.round(tx.amount)) : '');
  const [note, setNote] = useState(tx?.note ?? '');
  const [date, setDate] = useState(isoDate(tx?.date ?? new Date()));
  const [cat, setCat] = useState<string | null>(tx?.categoryId ?? null);
  const cats = s.cats.filter(c => !c.deleted || c.id === cat);
  const hasCats = s.cats.some(c => !c.deleted);
  const [newCat, setNewCat] = useState<string | null>(null);
  const addNewCat = async () => {
    const v = (newCat ?? '').trim();
    if (!v) return;
    const dup = s.cats.find(c => !c.deleted && c.name.toLowerCase() === v.toLowerCase());
    if (dup) { setCat(dup.id); setNewCat(null); return; }
    let ids: string[] = [];
    if (await ui.run(async () => { ids = await addCategory([s.org.id], v, whoOf(s)); }, `Category "${v}" added`)) { setCat(ids[0]); setNewCat(null); }
  };
  const [busy, setBusy] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const ledger = useMemo(() => ledgerOnly(s.txs ?? []), [s.txs]);
  const sugg = useMemo(() => suggestions(ledger, type), [ledger, type]);

  const dateLocked = s.locks.has(date.slice(0, 7));
  const today = isoDate(new Date()), yesterday = isoDate(new Date(Date.now() - 864e5));
  const origDate = tx ? isoDate(tx.date) : today;
  const changedMoney = !!tx && (parseFloat(amount) !== tx.amount || type !== tx.type || date !== origDate);
  const dirty = tx ? changedMoney || note !== tx.note || cat !== (tx.categoryId ?? null) : amount !== '' || note.trim() !== '';
  useEffect(() => { ui.guard(dirty ? (tx ? 'Discard your changes?' : 'Discard this entry?') : null); }, [dirty]);
  useEffect(() => () => ui.guard(null), []);

  // Whole rupees only.
  const onAmount = (v: string) => setAmount(v.replace(/\D/g, '').slice(0, 9));

  const resolveDate = () => {
    if (tx && date === isoDate(tx.date)) return tx.date;
    if (date === today) return new Date();
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  };

  async function save(again: boolean) {
    const value = parseFloat(amount);
    if (!note.trim()) { ui.toast('Enter the entry name'); return; }
    if (!cat) { ui.toast(hasCats || s.manages ? 'Choose a category' : 'Ask an admin to add a category first'); return; }
    if (!(value > 0)) { ui.toast('Enter an amount'); amountRef.current?.focus(); return; }
    const when = resolveDate();
    if (s.locks.has(periodOf(when))) { ui.toast(`${periodLabel(periodOf(when))} is closed. Pick another date.`); return; }
    // Same type, amount and name on the same day is most likely entered twice.
    const twin = !tx && (s.txs ?? []).find(t => !t.deleted && t.type === type && t.amount === value
      && t.note.trim().toLowerCase() === note.trim().toLowerCase() && dayKey(t.date) === dayKey(when));
    if (twin && !await ui.confirm({ title: 'Possible duplicate', action: 'Add anyway', cancel: 'Don\'t add',
      message: <>{type === 'credit' ? 'Cash in' : 'Cash out'} <b>{money(value)}</b> · {twin.note} was already added on {dayLabel(twin.date)} at {timeLabel(twin.date)}{twin.pending ? ' (awaiting approval)' : ''}. Add it again?</> })) return;
    if (tx && !dirty) { ui.toast('Nothing was changed'); back(); return; }
    if (tx) {
      const kind = (t: TxType) => t === 'credit' ? 'Cash in' : 'Cash out';
      const changes: [string, string, string][] = [];
      if (type !== tx.type) changes.push(['Type', kind(tx.type), kind(type)]);
      if (value !== tx.amount) changes.push(['Amount', money(tx.amount), money(value)]);
      if (date !== origDate) changes.push(['Date', dayLabel(tx.date), dayLabel(when)]);
      if (note.trim() !== tx.note) changes.push(['Name', tx.note || '—', note.trim()]);
      if (cat !== (tx.categoryId ?? null)) changes.push(['Category', catNameOf(s, tx.categoryId) || '—', catNameOf(s, cat) || '—']);
      if (!await ui.confirm({
        title: 'Save changes to this entry?', action: 'Save changes',
        message: <><div className="chglist">{changes.map(([k, a, b]) => <div key={k}><span>{k}</span><s>{a}</s><b>{b}</b></div>)}</div>
          {changedMoney && <div className="mt8">Balances after this entry change too.</div>}</>,
      })) return;
    }
    setBusy(true);
    const limit = s.org.approvalLimit;
    const pending = (APPROVALS_ON && !s.manages && limit > 0 && value > limit) || !!tx?.pending;
    const input = { type, amount: value, date: when, note: note.trim(), pending, categoryId: cat, verified: s.manages };
    const ok = await ui.run(() => tx ? updateTx(s.org.id, tx.id, input, whoOf(s), id => catNameOf(s, id) || 'none') : addTx(s.org.id, input, whoOf(s)),
      pending ? 'Saved — waiting for a manager to approve' : tx ? 'Entry updated' : `${type === 'credit' ? 'Cash in' : 'Cash out'} ${money(value)} saved`);
    setBusy(false);
    if (!ok) return;
    if (again) { setAmount(''); setNote(''); setCat(null); } else { ui.guard(null); back(); }
  }

  const back = () => tx ? ui.open(<EntryView s={s} tx={tx} />) : ui.close();
  const out = type === 'debit';

  return (<>
    <SheetBar title={tx ? 'Edit entry' : out ? 'New cash out' : 'New cash in'} sub={s.org.name} tone={out ? 'o' : 'i'} onClose={back} />
    <div className="sh-body">
      <div className="typeseg">
        <button className={out ? 'on out' : ''} onClick={() => setType('debit')}><Icon n="cout" s={18} />Cash out</button>
        <button className={!out ? 'on in' : ''} onClick={() => setType('credit')}><Icon n="cin" s={18} />Cash in</button>
      </div>
      <Field label="Entry name"><input value={note} onChange={e => setNote(e.target.value)} maxLength={120} autoFocus={!tx} enterKeyHint="next"
        placeholder={out ? 'e.g. Groceries' : 'e.g. Donation'} onKeyDown={e => { if (e.key === 'Enter') amountRef.current?.focus(); }} /></Field>
      {sugg.length > 0 && <div className="sugg">{sugg.map(n => <button key={n} className={note === n ? 'on' : ''} onClick={() => { setNote(n); amountRef.current?.focus(); }}>{n}</button>)}</div>}
      <div className="lbl">Category <span className="red">*</span></div>
      {(hasCats || cats.length > 0) && <div className="sugg catpick">{cats.map(c => <button key={c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>{cat === c.id && '✓ '}{c.name}</button>)}
        {s.manages && newCat === null && <button onClick={() => setNewCat('')}><Icon n="plus" s={12} /> New</button>}</div>}
      {s.manages && (newCat !== null || !hasCats) && <div className="row gap8 mb10"><div className="fld grow nomb"><label>{hasCats ? 'New category' : 'No categories yet — add the first one'}</label>
        <input value={newCat ?? ''} maxLength={60} placeholder="e.g. Grocery" autoFocus={newCat !== null} onChange={e => setNewCat(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') void addNewCat(); }} /></div>
        <button className="btn o" disabled={!(newCat ?? '').trim()} onClick={() => void addNewCat()}>Add</button></div>}
      {!s.manages && !hasCats && <div className="note warn mb10"><Icon n="tag" s={16} /><span>{s.org.name} has no categories yet. Ask an admin to add one — every entry needs a category.</span></div>}
      <div className="fld big"><label>Amount</label><span className="rs">₹</span>
        <input ref={amountRef} inputMode="numeric" placeholder="0" value={amount} enterKeyHint="done"
          onChange={e => onAmount(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void save(false); }} /></div>
      {APPROVALS_ON && !s.manages && s.org.approvalLimit > 0 && parseFloat(amount) > s.org.approvalLimit && <div className="note warn mb16"><Icon n="history" s={16} />
        <span>Above {money(s.org.approvalLimit)} — a manager must approve this entry before it counts.</span></div>}
      <div className="row gap8 datefld">
        <div className="fld grow nomb"><label>Date</label><input type="date" value={date} max={today} onChange={e => setDate(e.target.value)} /></div>
        <button className={`mini ${date === today ? 'on' : ''}`} onClick={() => setDate(today)}>Today</button>
        <button className={`mini ${date === yesterday ? 'on' : ''}`} onClick={() => setDate(yesterday)} disabled={s.locks.has(yesterday.slice(0, 7))}>Yesterday</button>
      </div>
      {dateLocked && <div className="note warn mt12 nomb"><Icon n="lock" s={16} /><span>{periodLabel(date.slice(0, 7))} is closed. Entries can't be added or moved there — pick a date in an open month.</span></div>}
    </div>
    <div className={`sh-acts sticky ${tx ? 'one' : ''}`}>
      {!tx && <button className="btn o" onClick={() => save(true)} disabled={busy || dateLocked}>Save & add more</button>}
      <button className={`btn ${out ? 'r' : 'g'}`} onClick={() => save(false)} disabled={busy || dateLocked}>{busy ? 'Saving…' : 'Save'}</button>
    </div>
  </>);
}
