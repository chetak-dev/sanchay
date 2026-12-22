import { useMemo, useState, type CSSProperties } from 'react';
import {
  catColor, currentPeriod, expectedRent, collectedRent, ledgerOnly, money, MON, periodOf, smoney, sumType,
} from '../model';
import { Icon, InstallCard, Skeleton, useUI } from '../ui';
import { alertsFor, detailColor, openBulkReminder, openRemovals, openRequests, orgColor, OrgsSheet, type Scope } from '../App';
import { catNameOf, RecordRow, openRecord, openVerify } from './Records';

export default function Home({ s }: { s: Scope }) {
  const ui = useUI();
  const cur = currentPeriod();
  const ledger = useMemo(() => ledgerOnly(s.txs ?? []), [s.txs]);
  const month = useMemo(() => ledger.filter(t => periodOf(t.date) === cur), [ledger, cur]);
  const inn = sumType(month, 'credit'), out = sumType(month, 'debit');
  const balance = ledger.reduce((a, t) => a + (t.type === 'credit' ? t.amount : -t.amount), 0);
  const alerts = alertsFor(s);
  const mon = MON[new Date().getMonth()];
  const showRent = s.admin && !!s.tenants && !!s.payments;

  const hasCats = s.cats.length > 0;
  const parts = useMemo(() => {
    // By category; organizations without categories fall back to entry names.
    const catName = new Map(s.cats.map(c => [c.id, c.name]));
    const key = (t: (typeof month)[number]) => hasCats ? (t.categoryId && catName.get(t.categoryId)) || 'No category' : t.note || 'Cash out';
    const by = new Map<string, number>();
    month.filter(t => t.type === 'debit').forEach(t => by.set(key(t), (by.get(key(t)) ?? 0) + t.amount));
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, v]) => ({ n, v, c: n === 'No category' ? '#9AA3B2' : hasCats ? catColor(n) : detailColor(n) }));
    const rest = out - top.reduce((a, p) => a + p.v, 0);
    return rest > 0.5 ? [...top, { n: 'Others', v: rest, c: '#C5CBD5' }] : top;
  }, [month, out, s.cats, hasCats]);

  return (<>
    <div className="hero" />
    <div className="over card">
      <div className="sum">
        <div><div className="lbl">Cash in hand</div><div className={`v num ${balance < 0 ? 'out' : ''}`}>{s.txs ? smoney(balance) : '…'}</div><div className="faint small">All-time balance</div></div>
        <div>
          <div className="row between"><span className="lbl">In · {mon}</span><b className="num in">{money(inn)}</b></div>
          <div className="row between mt8"><span className="lbl">Out · {mon}</span><b className="num out">{money(out)}</b></div>
        </div>
      </div>
      <div className="sumfoot">
        <button onClick={() => s.go('records')}><Icon n="book" s={15} />Open cashbook</button>
        {s.admin && <button onClick={() => s.go('stats', 'monthly')}><Icon n="file" s={15} />View report</button>}
      </div>
    </div>
    {s.orgs.length > 1 || s.user.role === 'host' ? <OrgGrid s={s} balance={balance} /> : null}
    {alerts.map(a => <button key={a.text} className={`alert ${a.remind ? 'remind' : ''}`} onClick={() => a.remind ? openBulkReminder(ui, s) : a.requests ? openRequests(ui, s)
      : a.verify ? openVerify(ui, s) : a.removals ? openRemovals(ui, s) : s.go(a.tab, a.report)}>
      <Icon n={a.remind ? 'wa' : 'alert'} s={18} /><span className="grow"><b>{a.text}</b></span><Icon n="right" s={18} /></button>)}
    {!s.txs ? <Skeleton kind="home" /> : <div className="wrap mt12">
      <div className={showRent ? 'grid2' : ''}>
        {showRent && <div><RentCard s={s} /></div>}
        <div>
          <div className="card">
            <div className="card-h"><h2>Where money went</h2><span className="faint small">{hasCats ? 'By category · ' : ''}{mon}</span></div>
            <div className="card-b">{parts.length ? <div className="donut"><Donut parts={parts} total={out} />
              <div className="legend">{parts.map(p => <span key={p.n} className="ell"><i style={{ background: p.c }} />{p.n} · {money(p.v)}</span>)}</div></div>
              : <span className="muted">No expenses this month.</span>}
              {!hasCats && s.manages && <button className="link-btn mt10" onClick={() => s.go('account')}><Icon n="tag" s={14} /> Add categories to see spending by category</button>}</div>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card-h"><h2>Recent entries</h2></div>
        {ledger.length ? ledger.slice(0, 5).map(t => <RecordRow key={t.id} t={t} org={s.org.name} cat={catNameOf(s, t.categoryId)} onClick={() => openRecord(ui, s, t)} />)
          : <div className="card-b muted">No entries yet. Tap <b>+ New</b> to add the first one.</div>}
        {ledger.length > 0 && <button className="more" onClick={() => s.go('records')}>Open cashbook</button>}
      </div>
      <InstallCard />
    </div>}
  </>);
}

/** All organizations as compact colour tiles (current one first) with each one's share of the total cash. */
function OrgGrid({ s, balance }: { s: Scope; balance: number }) {
  const ui = useUI();
  const [all, setAll] = useState(false);
  const host = s.user.role === 'host';
  const bal = (o: Scope['orgs'][number]) => (o.id === s.org.id && s.txs ? balance : o.balance);
  const list = s.orgs;
  const FOLD = 4;
  // Fixed order so tiles never jump; when folded, the current organization takes the last visible slot if needed.
  const curIdx = list.findIndex(o => o.id === s.org.id);
  const shown = all ? list : curIdx < FOLD ? list.slice(0, FOLD) : [...list.slice(0, FOLD - 1), list[curIdx]];
  const total = s.orgs.reduce((a, o) => a + (bal(o) ?? 0), 0);
  // Shares are of the positive balances, so an overdrawn organization shows 0%.
  const pos = s.orgs.reduce((a, o) => a + Math.max(0, bal(o) ?? 0), 0);
  const pct = (o: Scope['orgs'][number]) => (pos ? Math.round(Math.max(0, bal(o) ?? 0) / pos * 100) : 0);
  const byShare = [...s.orgs].sort((a, b) => (bal(b) ?? 0) - (bal(a) ?? 0));
  return (<div className="wrap orgs-wrap"><div className="card orgcard">
    <div className="card-h"><h2>Organizations <span className="faint">· {s.orgs.length}</span></h2>
      <span className="ototal"><small>Cash in hand, all</small><b className="num">{smoney(total)}</b></span></div>
    {pos > 0 && <div className="ostack" role="img" aria-label="Share of cash by organization">
      {byShare.filter(o => pct(o) > 0).map(o => <i key={o.id} style={{ flexGrow: Math.max(0, bal(o) ?? 0), background: orgColor(o.id) }} title={`${o.name}: ${pct(o)}%`} />)}</div>}
    <div className="orggrid">
      {shown.map(o => {
        const v = bal(o), p = pct(o);
        return (<button key={o.id} className={`ogt ${o.id === s.org.id ? 'on' : ''}`} style={{ '--oc': orgColor(o.id) } as CSSProperties}
          onClick={() => s.pickOrg(o.id)} title={o.name}>
          <span className="oring" aria-label={`${p}% of all cash`}>
            <svg viewBox="0 0 36 36"><circle className="tr" cx="18" cy="18" r="15.5" /><circle className="vl" cx="18" cy="18" r="15.5" pathLength="100" strokeDasharray={`${p} 100`} /></svg>
            <b>{p}<small>%</small></b></span>
          <span className="grow"><span className="on2">{o.name}</span>
            <span className="ov num">{v === null ? '\u2014' : smoney(v)}</span></span>
          {o.id === s.org.id && <span className="ocur" title="Current organization"><Icon n="check" s={12} /></span>}
        </button>);
      })}
      {host && (all || list.length <= FOLD) && <button className="ogt add" onClick={() => ui.open(<OrgsSheet user={s.user} orgs={s.orgs} />)}>
        <Icon n="plus" s={16} />Add organization</button>}
    </div>
    {list.length > FOLD && <button className="more" onClick={() => setAll(v => !v)}>{all ? 'Show less' : `Show all ${list.length} organizations`}
      <Icon n={all ? 'up' : 'down'} s={16} /></button>}
  </div></div>);
}

function RentCard({ s }: { s: Scope }) {
  const cur = currentPeriod();
  const exp = expectedRent(s.tenants!, cur), got = collectedRent(s.payments!, cur);
  const due = s.tenants!.filter(t => t.active && !t.deleted && cur >= t.startPeriod && !s.payments!.some(p => p.tenantId === t.id && p.period === cur)).length;
  return (<div className="card">
    <div className="card-h"><h2>Rent this month</h2><span className="faint small">{due ? `${due} pending` : 'All paid'}</span></div>
    <div className="card-b">
      <div className="row between"><span className="big num">{money(got)}</span><span className="muted">of {money(exp)}</span></div>
      <div className="prog mt10"><i style={{ width: `${exp ? Math.min(100, got / exp * 100) : 0}%`, background: 'var(--in)' }} /></div>
    </div>
    <button className="more" onClick={() => s.go('rent')}>Collect rent</button>
  </div>);
}

function Donut({ parts, total }: { parts: { n: string; v: number; c: string }[]; total: number }) {
  const r = 50, c = 2 * Math.PI * r, sum = parts.reduce((a, p) => a + p.v, 0) || 1;
  let off = 0;
  return (<svg viewBox="0 0 140 140" role="img" aria-label="Expenses by details">
    <g transform="rotate(-90 70 70)">{parts.map(p => {
      const len = p.v / sum * c;
      const el = <circle key={p.n} cx={70} cy={70} r={r} fill="none" stroke={p.c} strokeWidth={18} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-off} />;
      off += len; return el;
    })}</g>
    <text x={70} y={66} textAnchor="middle" fontSize={11} className="t1">Spent</text>
    <text x={70} y={84} textAnchor="middle" fontSize={14} fontWeight={600} className="t2">{money(total)}</text>
  </svg>);
}
