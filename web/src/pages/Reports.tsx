import { useMemo, useState, type ReactNode } from 'react';
import { approveRequest, askRequest, cancelRequest, lockRequestId, rejectRequest, setLocked, setMonthlyBill, setOverride, type OrgRequest } from '../data';
import {
  catColor, collectedRent, currentPeriod, dayLabel, expectedRent, fyLabel, fyMonths, fyOf, ledgerOnly, money, monthReport, needsVerify, VERIFY_ON, periodLabel, periodOf,
  periodShort, periodStart, REPORT_FLOOR, shift, smoney, sumType, timeLabel, type MonthlyKind,
} from '../model';
import { AmountField, downloadCsv, Icon, SheetBar, Skeleton, useUI, whatsapp } from '../ui';
import { requestText, useLatestScope, whoOf, type Scope } from '../App';
import { reportShare } from '../messages';
import { openCollect } from './Rent';
import { catNameOf, openVerify } from './Records';

const REPORTS = [
  { id: 'monthly', t: 'Statement & close', i: 'file', c: '#0E4DA4' },
  { id: 'cash', t: 'Cashbook by category', i: 'book', c: '#1877F2' },
  { id: 'rent', t: 'Rent collection', i: 'key', c: '#F39C12' },
  { id: 'trend', t: 'Income vs expense', i: 'chart', c: '#1E8E3E' },
  { id: 'year', t: 'Financial year', i: 'cal', c: '#00897B' },
];

export default function Reports({ s }: { s: Scope }) {
  // "close" is the old separate page; it is now part of the monthly statement.
  const [rep, setRep] = useState(s.report === 'close' || (s.report === 'rent' && !s.org.rentOn) ? 'monthly' : s.report);
  return (
    <div className="wrap pt12">
      <div className="rcards">
        {REPORTS.filter(r => r.id !== 'rent' || s.org.rentOn).map(r => (
          <button key={r.id} className={`rcard ${rep === r.id ? 'on' : ''}`} onClick={() => setRep(r.id)}>
            <span className="ri" style={{ background: r.c }}><Icon n={r.i} s={19} /></span><b>{r.t}</b>
          </button>))}
      </div>
      <ReportBody s={s} id={rep} key={rep} />
    </div>
  );
}

function ReportBody({ s: initial, id }: { s: Scope; id: string }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const cur = currentPeriod();
  const txs = s.txs ?? [], tenants = s.tenants ?? [], payments = s.payments ?? [];
  const first = useMemo(() => txs.reduce((m, t) => (periodOf(t.date) < m ? periodOf(t.date) : m), cur), [txs, cur]);
  const minP = first > REPORT_FLOOR ? first : REPORT_FLOOR;
  const [p, setP] = useState(() => {
    if (id !== 'monthly') return cur;
    const prev = shift(cur, -1);
    return prev >= minP && !s.locks.has(prev) ? prev : cur;
  });
  const [fy, setFy] = useState(fyOf(cur));
  if (!s.txs || !s.tenants || !s.payments) return <Skeleton kind="report" />;
  const locked = s.locks.has(p);
  const editable = s.manages && !locked;

  const monthBar = (
    <div className="mpick">
      <button onClick={() => setP(shift(p, -1))} disabled={p <= minP} aria-label="Previous month"><Icon n="left" s={20} /></button>
      <b>{periodLabel(p)}{locked && <span className="faint"> <Icon n="lock" s={14} /></span>}</b>
      <button onClick={() => setP(shift(p, 1))} disabled={p >= cur} aria-label="Next month"><Icon n="right" s={20} /></button>
    </div>);
  const actions = (share: string, csv?: () => void) => (
    <div className="docacts no-print">
      <button onClick={() => window.print()}><span className="ci"><Icon n="print" /></span>Print / PDF</button>
      {csv && <button onClick={csv}><span className="ci"><Icon n="dl" /></span>Excel (CSV)</button>}
      <button onClick={() => whatsapp('', reportShare(share))}><span className="ci wa"><Icon n="wa" /></span>WhatsApp</button>
    </div>);
  const head = (title: string, right?: ReactNode) => (
    <div className="dh"><span><b>{s.org.name}</b><small>{title}</small></span>{right}</div>);

  if (id === 'trend') {
    const ledger = ledgerOnly(txs);
    const months = [5, 4, 3, 2, 1, 0].map(i => shift(cur, -i));
    const data = months.map(m => { const l = ledger.filter(t => periodOf(t.date) === m); return { m, inn: sumType(l, 'credit'), out: sumType(l, 'debit') }; });
    const max = Math.max(1, ...data.map(d => Math.max(d.inn, d.out)));
    const tot = data.reduce((a, d) => ({ inn: a.inn + d.inn, out: a.out + d.out }), { inn: 0, out: 0 });
    return (<>
      <div className="doc printable">
        {head('Income vs expense · last 6 months')}
        <div className="bars">{data.map(d => <div key={d.m} className="bar" title={periodLabel(d.m)}>
          <i className="a" style={{ height: `${d.inn / max * 100}%` }} /><i className="b" style={{ height: `${d.out / max * 100}%` }} /></div>)}</div>
        <div className="blab">{data.map(d => <span key={d.m}>{periodShort(d.m).slice(0, 3)}</span>)}</div>
        <div className="tscroll"><table><thead><tr><th>Month</th><th className="r">Cash in</th><th className="r">Cash out</th><th className="r">Net</th></tr></thead><tbody>
          {data.map(d => <tr key={d.m}><td>{periodLabel(d.m)}</td><td className="r num green">{money(d.inn)}</td><td className="r num red">{money(d.out)}</td><td className="r num strong">{smoney(d.inn - d.out)}</td></tr>)}
          <tr className="total"><td>Total</td><td className="r num">{money(tot.inn)}</td><td className="r num">{money(tot.out)}</td><td className="r num">{smoney(tot.inn - tot.out)}</td></tr>
        </tbody></table></div>
      </div>
      {actions(`${s.org.name} — last 6 months\n` + data.map(d => `${periodShort(d.m)}: in ${money(d.inn)}, out ${money(d.out)}`).join('\n'),
        () => downloadCsv(`${s.org.name} income vs expense.csv`, [['Month', 'Cash in', 'Cash out', 'Net'], ...data.map(d => [periodLabel(d.m), d.inn, d.out, d.inn - d.out])]))}
    </>);
  }

  if (id === 'year') {
    const months = fyMonths(fy).filter(m => m >= minP && m <= cur);
    const ledger = ledgerOnly(txs);
    const fyStart = periodStart(`${fy}-04`);
    const opening = ledger.filter(t => t.date < fyStart).reduce((a, t) => a + (t.type === 'credit' ? t.amount : -t.amount), 0);
    let bal = opening;
    const rows = months.map(m => {
      const r = monthReport(m, txs, tenants, s.overrides);
      bal += r.otherIn - r.expenses;
      return { m, r, got: collectedRent(payments, m), bal, closed: s.locks.has(m) };
    });
    const sum = (f: (x: (typeof rows)[number]) => number) => rows.reduce((a, x) => a + f(x), 0);
    const T = { total: sum(x => x.r.rentTotal), exp: sum(x => x.r.expenses), house: sum(x => x.r.houseRent), elec: sum(x => x.r.elecBill),
      fin: sum(x => x.r.final), inn: sum(x => x.r.otherIn), got: sum(x => x.got), expected: sum(x => x.r.expected) };
    const closedN = rows.filter(x => x.closed).length;
    const ongoing = fy === fyOf(cur);
    const title = `${fyLabel(fy)} (April ${fy} – March ${fy + 1})${ongoing ? ' · to date' : ''}`;
    const kv = (l: string, v: ReactNode, c = '') => <tr><td>{l}</td><td className={`r num ${c}`}>{v}</td></tr>;
    return (<>
      <div className="mpick">
        <button onClick={() => setFy(fy - 1)} disabled={fy <= fyOf(minP)} aria-label="Previous year"><Icon n="left" s={20} /></button>
        <b>{fyLabel(fy)}</b>
        <button onClick={() => setFy(fy + 1)} disabled={fy >= fyOf(cur)} aria-label="Next year"><Icon n="right" s={20} /></button>
      </div>
      {!rows.length ? <div className="card pad16 muted">No records for {fyLabel(fy)}.</div> : <div className="doc printable">
        {head(`Financial year report · ${title}`, <span className="r"><small>Months closed</small><b className="f13">{closedN} of {rows.length}</b></span>)}
        <table><thead><tr><th>Summary</th><th className="r">Amount</th></tr></thead><tbody>
          {kv('Total collected (as in the monthly statements)', money(T.total), 'green')}
          {kv('Expenses (cash out)', `\u2212 ${money(T.exp)}`, 'red')}
          {kv('House rent paid', `\u2212 ${money(T.house)}`, 'red')}
          {kv('Electricity bill', `\u2212 ${money(T.elec)}`, 'red')}
          <tr className="total"><td>Final expenditure</td><td className="r num">{smoney(T.fin)}</td></tr>
          <tr className="sub"><td>Rent actually received — payments recorded from devotees (due {money(T.expected)}{T.expected > T.got ? `, still to come ${money(T.expected - T.got)}` : ''})</td><td className="r num">{money(T.got)}</td></tr>
          <tr className="sub"><td>Cashbook: opening {smoney(opening)} · in {money(T.inn)} · out {money(T.exp)}</td><td className="r num">closing {smoney(bal)}</td></tr>
        </tbody></table>
        <div className="faint small pad16"><b>Total collected</b> is each month's rent figure used in the statement: every active devotee's monthly rent, or the amount an admin entered instead.
          {' '}<b>Rent received</b> is what devotees have actually paid and was recorded in Sanchay for those months. The two match once everyone has paid.</div>
        <div className="dsec">Month-wise statement</div>
        <div className="tscroll"><table className="wide-t"><thead><tr><th>Month</th><th className="r">Total collected</th><th className="r">Expenses</th><th className="r">House rent</th>
          <th className="r">Electricity</th><th className="r">Final</th><th className="r">Rent received</th></tr></thead><tbody>
          {rows.map(x => <tr key={x.m}><td className="nowrap">{periodShort(x.m)}{x.closed && <span className="faint"> <Icon n="lock" s={11} /></span>}</td>
            <td className="r num green">{money(x.r.rentTotal)}</td><td className="r num red">{money(x.r.expenses)}</td><td className="r num red">{money(x.r.houseRent)}</td>
            <td className="r num red">{money(x.r.elecBill)}</td><td className="r num strong">{smoney(x.r.final)}</td><td className="r num">{money(x.got)}</td></tr>)}
          <tr className="total"><td>Total</td><td className="r num">{money(T.total)}</td><td className="r num">{money(T.exp)}</td><td className="r num">{money(T.house)}</td>
            <td className="r num">{money(T.elec)}</td><td className="r num">{smoney(T.fin)}</td><td className="r num">{money(T.got)}</td></tr>
        </tbody></table></div>
        <div className="dsec">Cashbook month by month</div>
        <div className="tscroll"><table><thead><tr><th>Month</th><th className="r">Cash in</th><th className="r">Cash out</th><th className="r">Closing balance</th></tr></thead><tbody>
          <tr className="sub"><td colSpan={3}>Opening balance · 1 Apr {fy}</td><td className="r num">{smoney(opening)}</td></tr>
          {rows.map(x => <tr key={x.m}><td className="nowrap">{periodShort(x.m)}</td><td className="r num green">{money(x.r.otherIn)}</td><td className="r num red">{money(x.r.expenses)}</td>
            <td className="r num">{smoney(x.bal)}</td></tr>)}
          <tr className="total"><td>Total</td><td className="r num">{money(T.inn)}</td><td className="r num">{money(T.exp)}</td><td className="r num">{smoney(bal)}</td></tr>
        </tbody></table></div>
        <div className="faint small pad16">Generated {dayLabel(new Date())} by Sanchay · {s.org.name}. House rent and electricity are monthly bills kept outside the cashbook.</div>
      </div>}
      {rows.length > 0 && actions(`${s.org.name} — ${title}\nTotal collected ${money(T.total)}\nExpenses ${money(T.exp)}\nHouse rent ${money(T.house)}\nElectricity ${money(T.elec)}\nFinal expenditure ${smoney(T.fin)}\nRent received ${money(T.got)}\nCurrent balance ${smoney(bal)}`,
        () => downloadCsv(`${s.org.name} ${fyLabel(fy)}.csv`, [
          [`${s.org.name} — ${title}`],
          [],
          ['Month', 'Total collected', 'Expenses', 'House rent', 'Electricity', 'Final expenditure', 'Rent received', 'Cash in', 'Cash out', 'Closing balance', 'Closed'],
          ['Opening balance', '', '', '', '', '', '', '', '', Math.round(opening * 100) / 100, ''],
          ...rows.map(x => [periodLabel(x.m), x.r.rentTotal, x.r.expenses, x.r.houseRent, x.r.elecBill, x.r.final, x.got, x.r.otherIn, x.r.expenses, Math.round(x.bal * 100) / 100, x.closed ? 'Yes' : 'No']),
          ['Total', T.total, T.exp, T.house, T.elec, T.fin, T.got, T.inn, T.exp, Math.round(bal * 100) / 100, `${closedN} of ${rows.length}`],
        ]))}
    </>);
  }

  if (id === 'rent') {
    const active = tenants.filter(t => t.active && !t.deleted && p >= t.startPeriod);
    const rows = active.map(t => ({ t, ps: payments.filter(x => x.tenantId === t.id && x.period === p) }));
    const got = collectedRent(payments, p), exp = expectedRent(tenants, p);
    return (<>
      {monthBar}
      <div className="doc printable">
        {head(`Rent collection · ${periodLabel(p)}`)}
        <div className="tscroll"><table><thead><tr><th>Devotee</th><th className="r">Rent</th><th>Paid on</th><th className="r">Status</th></tr></thead><tbody>
          {rows.map(({ t, ps }) => <tr key={t.id}><td>{t.name}</td><td className="r num">{money(t.monthlyRent)}</td>
            <td className="muted">{ps.length ? `${dayLabel(ps[0].date)} · ${ps[0].mode}` : '—'}</td>
            <td className={`r strong ${ps.length ? 'green' : 'red'}`}>{ps.length ? 'Paid'
              : <button className="due-btn" onClick={() => openCollect(ui, s, t, p)}>{p < cur ? 'Overdue' : 'Due'}<Icon n="right" s={14} /></button>}</td></tr>)}
          {!rows.length && <tr><td colSpan={4} className="muted">No devotees for this month.</td></tr>}
          <tr className="total"><td>Collected</td><td className="r num" colSpan={3}>{money(got)} of {money(exp)}</td></tr>
        </tbody></table></div>
      </div>
      {actions(`${s.org.name} — rent ${periodShort(p)}\nCollected ${money(got)} of ${money(exp)}\n` +
        rows.map(({ t, ps }) => `${t.name}: ${ps.length ? 'Paid' : 'Due'}`).join('\n'),
        () => downloadCsv(`${s.org.name} rent ${periodShort(p)}.csv`, [['Devotee', 'Rent', 'Paid on', 'Mode', 'Status'],
          ...rows.map(({ t, ps }) => [t.name, t.monthlyRent, ps.length ? dayLabel(ps[0].date) : '', ps[0]?.mode ?? '', ps.length ? 'Paid' : 'Due'])]))}
    </>);
  }

  if (id === 'cash') {
    const ledger = ledgerOnly(txs);
    const open = ledger.filter(t => t.date < periodStart(p)).reduce((a, t) => a + (t.type === 'credit' ? t.amount : -t.amount), 0);
    const list = ledger.filter(t => periodOf(t.date) === p);
    const inn = sumType(list, 'credit'), out = sumType(list, 'debit');
    const group = (type: 'credit' | 'debit', total: number) => {
      const by = new Map<string, { n: number; amt: number }>();
      list.filter(t => t.type === type).forEach(t => {
        const k = catNameOf(s, t.categoryId) || 'No category';
        const g = by.get(k) ?? { n: 0, amt: 0 };
        by.set(k, { n: g.n + 1, amt: g.amt + t.amount });
      });
      return [...by.entries()].map(([name, g]) => ({ name, ...g, pct: total ? Math.round(g.amt / total * 100) : 0 })).sort((a, b) => b.amt - a.amt);
    };
    const cin = group('credit', inn), cout = group('debit', out);
    const section = (label: string, rows: typeof cin, total: number, tone: 'green' | 'red') => (<>
      <tr className="sub"><td colSpan={3}><b>{label}</b></td></tr>
      {rows.length ? rows.map(r => <tr key={label + r.name}><td><span className="cdot" style={{ background: r.name === 'No category' ? '#9AA3B2' : catColor(r.name) }} />{r.name}
        <div className="cbar"><i style={{ width: `${r.pct}%`, background: r.name === 'No category' ? '#9AA3B2' : catColor(r.name) }} /></div></td>
        <td className="r muted nowrap">{r.n} · {r.pct}%</td><td className={`r num ${tone}`}>{money(r.amt)}</td></tr>)
        : <tr><td colSpan={3} className="muted">None this month</td></tr>}
      <tr><td><b>Total {label.toLowerCase()}</b></td><td /><td className={`r num strong ${tone}`}>{money(total)}</td></tr>
    </>);
    return (<>
      {monthBar}
      <div className="doc printable">
        {head(`Cashbook by category · ${periodLabel(p)}`, <span className="r"><small>Entries</small><b className="f13">{list.length}</b></span>)}
        <div className="tscroll"><table><thead><tr><th>Category</th><th className="r">Entries · share</th><th className="r">Amount</th></tr></thead><tbody>
          <tr className="sub"><td colSpan={2}>Opening balance</td><td className="r num">{smoney(open)}</td></tr>
          {section('Cash in', cin, inn, 'green')}
          {section('Cash out', cout, out, 'red')}
          <tr className="total"><td colSpan={2}>Closing balance</td><td className="r num">{smoney(open + inn - out)}</td></tr>
        </tbody></table></div>
        <div className="faint small pad16">Every single entry is in the Cashbook.{' '}
          <button className="link-btn no-print" onClick={() => s.go('records')}>Open cashbook</button></div>
      </div>
      {actions(`${s.org.name} — cashbook ${periodShort(p)}\nOpening ${smoney(open)}\n\nCash in ${money(inn)}\n` + cin.map(r => `• ${r.name}: ${money(r.amt)}`).join('\n')
        + `\n\nCash out ${money(out)}\n` + cout.map(r => `• ${r.name}: ${money(r.amt)}`).join('\n') + `\n\nClosing ${smoney(open + inn - out)}`,
        () => downloadCsv(`${s.org.name} cashbook by category ${periodShort(p)}.csv`, [['Type', 'Category', 'Entries', 'Amount', 'Share %'],
          ['Opening balance', '', '', Math.round(open * 100) / 100, ''],
          ...cin.map(r => ['Cash in', r.name, r.n, r.amt, r.pct]), ['Total cash in', '', '', inn, ''],
          ...cout.map(r => ['Cash out', r.name, r.n, r.amt, r.pct]), ['Total cash out', '', '', out, ''],
          ['Closing balance', '', '', Math.round((open + inn - out) * 100) / 100, '']]))}
    </>);
  }

  const r = monthReport(p, txs, tenants, s.overrides);
  const bill = (kind: MonthlyKind) => ui.open(<BillSheet s={s} period={p} kind={kind} />);
  const statement = (
    <div className="doc printable">
      {head(`Monthly statement · ${periodLabel(p)}`, <span className="r"><small>Status</small><b className="f13">{locked ? 'CLOSED' : 'OPEN'}</b></span>)}
      <table><thead><tr><th>Particulars</th><th className="r">Amount</th></tr></thead><tbody>
        <tr><td>Total collected{r.hasOverride ? ' (edited)' : ''}<div className="faint small">From devotees {money(r.expected)} · recorded {money(collectedRent(payments, p))}</div></td>
          <td className="r num green">{money(r.rentTotal)}{editable && <button className="link-btn no-print" onClick={() => ui.open(<TotalSheet s={s} period={p} expected={r.expected} current={r.rentTotal} has={r.hasOverride} />)}>Edit</button>}</td></tr>
        <tr><td>Expenses (cash out)</td><td className="r num red">{r.expenses ? `\u2212 ${money(r.expenses)}` : '—'}</td></tr>
        <tr><td>House rent paid</td><td className="r num red">{r.houseRent ? <>{`\u2212 ${money(r.houseRent)}`}{editable && <button className="link-btn no-print" onClick={() => bill('house_rent')}>Edit</button>}</>
          : editable ? <button className="btn o sm" onClick={() => bill('house_rent')}><Icon n="plus" s={14} />Add</button> : '—'}</td></tr>
        <tr><td>Electricity bill</td><td className="r num red">{r.elecBill ? <>{`\u2212 ${money(r.elecBill)}`}{editable && <button className="link-btn no-print" onClick={() => bill('elec_bill')}>Edit</button>}</>
          : editable ? <button className="btn o sm" onClick={() => bill('elec_bill')}><Icon n="plus" s={14} />Add</button> : '—'}</td></tr>
        <tr className="total"><td>Final expenditure</td><td className="r num">{smoney(r.final)}</td></tr>
        <tr className="sub"><td>Other cash in (donations, bookings) — shown in the cashbook only</td><td className="r num">{money(r.otherIn)}</td></tr>
      </tbody></table>
    </div>);
  const share = `${s.org.name} — ${periodLabel(p)}\nTotal collected ${money(r.rentTotal)}\nExpenses ${money(r.expenses)}\nHouse rent ${money(r.houseRent)}\nElectricity ${money(r.elecBill)}\nFinal expenditure ${smoney(r.final)}`;

  // Everyone who owed rent for this month, including devotees who left after it.
  const unpaid = tenants.filter(t => !t.deleted && p >= t.startPeriod && (t.active || (!!t.endDate && p <= periodOf(t.endDate)))
    && !payments.some(x => x.tenantId === t.id && x.period === p));
  const checks = [
    { l: 'House rent recorded', ok: r.houseRent > 0, fix: () => bill('house_rent') },
    { l: 'Electricity bill recorded', ok: r.elecBill > 0, fix: () => bill('elec_bill') },
  ];
  const missing = checks.filter(c => !c.ok);
  const toVerifyN = txs.filter(t => needsVerify(t) && periodOf(t.date) === p).length;
  const ended = p < cur;
  const host = s.user.role === 'host';
  const unpaidLine = `${unpaid.length} devotee${unpaid.length > 1 ? 's' : ''} yet to pay ${money(unpaid.reduce((a, t) => a + t.monthlyRent, 0))}`;
  const done = checks.filter(c => c.ok).length;

  return (<>
    {monthBar}
    <div className={`card mclose ${locked ? 'is-closed' : ended ? 'is-due' : 'is-open'}`}>
      <div className="mh">
        <span className={`ico soft ${locked ? '' : ended ? 'warn' : ''}`}><Icon n={locked ? 'lock' : 'unlock'} s={20} /></span>
        <span className="grow"><b>{locked ? `${periodLabel(p)} is closed` : ended ? `${periodLabel(p)} is ready to close` : `${periodLabel(p)} is in progress`}</b>
          <small className="faint block">{locked ? 'Entries are read-only. Late rent from devotees can still be recorded.'
            : ended ? 'Record the bills, then close the month to lock its entries.' : 'It can be closed after the month ends.'}</small></span>
        <span className={`mpill ${locked ? 'ok' : done === checks.length ? 'ok' : 'warn'}`}>{locked ? 'Closed' : `${done} of ${checks.length} done`}</span>
      </div>
      {!locked && <div className="mchecks">
        {checks.map(c => <div key={c.l} className="chk"><span className={`c ${c.ok ? 'ok' : 'no'}`}>{c.ok && <Icon n="check" s={14} />}</span>
          <span className="grow">{c.l}</span>{!c.ok && editable && c.fix && <button className="link-btn" onClick={c.fix}>Add</button>}</div>)}
        {VERIFY_ON && <div className="chk"><span className={`c ${toVerifyN ? 'info' : 'ok'}`}>{toVerifyN ? <Icon n="alert" s={12} /> : <Icon n="check" s={14} />}</span>
          <span className="grow">{toVerifyN ? <>{toVerifyN} entr{toVerifyN > 1 ? 'ies' : 'y'} by members not verified</> : 'All entries verified'}</span>
          {toVerifyN > 0 && s.manages && <button className="link-btn" onClick={() => openVerify(ui, s, p)}>Review</button>}</div>}
        <details className="chk unpaid" open={unpaid.length > 0 && unpaid.length <= 3}>
          <summary><span className={`c ${unpaid.length ? 'info' : 'ok'}`}>{unpaid.length ? <Icon n="key" s={12} /> : <Icon n="check" s={14} />}</span>
            <span className="grow">{unpaid.length ? <>{unpaidLine}<small className="faint block">Not needed to close — they can pay later</small></> : 'All devotees paid'}</span></summary>
          {unpaid.map(t => <div key={t.id} className="chk sub"><span className="grow ell">{t.name}</span>
            <span className="num faint small">{money(t.monthlyRent)}</span>
            {s.manages && <button className="due-btn" onClick={() => openCollect(ui, s, t, p)}>Collect<Icon n="right" s={14} /></button>}</div>)}
        </details>
      </div>}
      {lockBar(true)}
    </div>
    {statement}
    {actions(share)}
  </>);

  function lockBar(big = false) {
    if (!s.manages) return null;
    const ready = ended && !missing.length;
    const two = s.org.twoPerson;
    const req = s.requests.find(r => r.id === lockRequestId(p, !locked));
    const doLock = () => two
      ? ui.run(() => askRequest(s.org.id, lockRequestId(p, !locked), { type: locked ? 'reopen' : 'close', period: p, label: periodLabel(p) }, whoOf(s)),
        'Sent — another manager must confirm')
      : ui.run(() => setLocked(s.org.id, p, !locked, whoOf(s)), locked ? `${periodShort(p)} reopened` : `${periodShort(p)} closed`);
    if (two && req) {
      const mine = req.by === s.user.uid;
      return <div className={`no-print ${big ? 'mt12' : 'lockbar'}`}>
        <div className="note nomb mb6"><Icon n="users" s={16} /><span>{mine ? <>Waiting for another manager to confirm: <b>{requestText(req)}</b>.</>
          : <><b>{req.byName}</b> asks to {requestText(req)}. A second manager must confirm.</>}</span></div>
        {mine ? <button className={`btn o ${big ? 'wide' : 'sm'}`} onClick={async () => { await ui.run(() => cancelRequest(s.org.id, req.id), 'Request cancelled'); }}>Cancel request</button>
          : <div className="row gap8"><button className="btn o sm danger" onClick={() => void reject(ui, s, req)}>Reject</button>
            <button className={`btn b ${big ? 'grow' : 'sm'}`} onClick={() => void approve(ui, s, req)}><Icon n={locked ? 'unlock' : 'lock'} s={16} />Confirm</button></div>}
      </div>;
    }
    const toggle = async () => {
      if (!locked && !ended) { ui.toast(`${periodLabel(p)} can be closed after the month ends.`); return; }
      if (!locked && toVerifyN && await ui.confirm({ title: `${toVerifyN} entr${toVerifyN > 1 ? 'ies' : 'y'} not verified`, action: 'Review them', cancel: 'Ignore and continue',
        message: <>Entries added by members in {periodLabel(p)} haven't been checked by an admin yet. Review and tick the ones to verify, or ignore them and continue closing — they stay marked “To verify”.</> })) {
        openVerify(ui, s, p); return;
      }
      if (!locked && missing.length) {
        const list = <ul className="dlg-list">{missing.map(c => <li key={c.l}>{c.l}</li>)}</ul>;
        if (!host) {
          if (await ui.confirm({ title: `${periodLabel(p)} can't be closed yet`, action: 'See checklist', cancel: 'OK',
            message: <>Record everything for the month first:{list}</> }) && !big) s.go('stats', 'close');
          return;
        }
        if (!await ui.confirm({ title: `Close ${periodLabel(p)} with missing data?`, tone: 'r', action: 'Close anyway',
          message: <>Still missing:{list}Only the Site Admin can do this. The month's figures will be locked as they are.</> })) return;
      } else if (!await ui.confirm(locked
        ? { title: `Reopen ${periodLabel(p)}?`, tone: 'r', action: two ? 'Ask to reopen' : 'Reopen',
          message: <>Entries and rent payments of this month can be changed again, so the closed figures may no longer match. Close it again when done.{two && <div className="mt8">A second manager must confirm before it reopens.</div>}</> }
        : { title: `Close ${periodLabel(p)}?`, action: two ? 'Ask to close' : 'Close month',
          message: <>Every cash entry of this month becomes read-only until a manager reopens it.{unpaid.length > 0 && <> {unpaidLine} — their rent can still be recorded after closing.</>}{two && <div className="mt8">A second manager must confirm before it closes.</div>}</> })) return;
      await doLock();
    };
    return <div className={`no-print ${big ? 'mt12' : 'lockbar'}`}>
      {locked ? <button className={`btn o ${big ? 'wide' : 'sm'}`} onClick={toggle}><Icon n="unlock" s={16} />Reopen month</button>
        : <button className={`btn ${ready ? 'b' : 'o'} ${big ? 'wide' : 'sm'}`} onClick={toggle} disabled={!ended || (big && !ready && !host)}>
          <Icon n="lock" s={16} />Close {periodShort(p)}</button>}
      {!locked && big && !ended && <div className="faint small mt6">The current month can be closed once it has ended.</div>}
      {!locked && big && ended && !ready && <div className="faint small mt6">{host ? 'Some items are missing. As Site Admin you can still close it after confirming.' : 'Complete the items above to close this month.'}</div>}
    </div>;
  }
}

async function approve(ui: ReturnType<typeof useUI>, s: Scope, r: OrgRequest) {
  const tenant = r.type === 'restore' ? s.tenants?.find(t => t.id === r.tenantId) : undefined;
  if (r.type === 'restore' && !tenant) { ui.toast('That devotee is no longer in the list.'); return false; }
  if (!await ui.confirm({ title: `Confirm: ${requestText(r)}?`, action: 'Confirm', tone: r.type === 'close' ? 'b' : 'r',
    message: <><b>{r.byName}</b> asked for this on {dayLabel(r.at)}. {r.type === 'close' ? 'Entries of that month become read-only.'
      : r.type === 'reopen' ? 'Entries of that month can be changed again.' : 'They become an active devotee again and unpaid months show as rent due.'}</> })) return false;
  return ui.run(() => approveRequest(s.org.id, r, whoOf(s), tenant), 'Confirmed');
}
async function reject(ui: ReturnType<typeof useUI>, s: Scope, r: OrgRequest) {
  if (!await ui.confirm({ title: `Reject: ${requestText(r)}?`, action: 'Reject', tone: 'r', message: <>{r.byName} can ask again later.</> })) return false;
  return ui.run(() => rejectRequest(s.org.id, r.id, whoOf(s)), 'Request rejected');
}

export const openRequests = (ui: ReturnType<typeof useUI>, s: Scope) => ui.open(<RequestsSheet s={s} />);

/** Two-person check: requests waiting for a second manager. */
function RequestsSheet({ s: initial }: { s: Scope }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  return (<>
    <SheetBar title="Waiting for confirmation" sub={s.org.name} onClose={ui.close} />
    <div className="sh-body">
      {!s.requests.length ? <div className="muted">Nothing is waiting.</div> : s.requests.map(r => {
        const mine = r.by === s.user.uid;
        return (<div key={r.id} className="boxed pad mb10">
          <b className="f15">{requestText(r)[0].toUpperCase() + requestText(r).slice(1)}</b>
          <div className="faint small mb10">Asked by {mine ? 'you' : r.byName} · {dayLabel(r.at)}, {timeLabel(r.at)}</div>
          {mine ? <button className="btn o sm" onClick={async () => { await ui.run(() => cancelRequest(s.org.id, r.id), 'Request cancelled'); }}>Cancel request</button>
            : <div className="row gap8"><button className="btn o sm danger" onClick={() => void reject(ui, s, r)}>Reject</button>
              <button className="btn b sm" onClick={() => void approve(ui, s, r)}>Confirm</button></div>}
        </div>);
      })}
      <div className="faint small">With the two-person check on, closing or reopening a month and restoring a devotee happen only after a second manager confirms.</div>
    </div>
  </>);
}

function BillSheet({ s: initial, period, kind }: { s: Scope; period: string; kind: MonthlyKind }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const existing = (s.txs ?? []).filter(t => t.monthlyKind === kind && periodOf(t.date) === period);
  const [amount, setAmount] = useState(existing.length ? String(Math.round(existing[0].amount)) : '');
  const label = kind === 'house_rent' ? 'House rent' : 'Electricity bill';
  return (<>
    <SheetBar title={`${label} · ${periodShort(period)}`} sub={s.org.name} onClose={ui.close} />
    <div className="sh-body"><AmountField value={amount} onChange={setAmount} autoFocus /></div>
    <div className="sh-acts one"><button className="btn b" onClick={async () => {
      const v = parseFloat(amount);
      if (!(v > 0)) { ui.toast('Enter an amount'); return; }
      if (existing.length && v !== existing[0].amount && !await ui.confirm({ title: `Change ${label.toLowerCase()}?`, action: 'Save changes',
        message: <>{periodLabel(period)}: {money(existing[0].amount)} will become <b>{money(v)}</b>.</> })) return;
      if (await ui.run(() => setMonthlyBill(s.org.id, period, kind, v, existing, whoOf(s)), `${label} saved`)) ui.close();
    }}>Save</button></div>
  </>);
}

function TotalSheet({ s, period, expected, current, has }: { s: Scope; period: string; expected: number; current: number; has: boolean }) {
  const ui = useUI();
  const [amount, setAmount] = useState(String(Math.round(current)));
  return (<>
    <SheetBar title={`Total collected · ${periodShort(period)}`} sub={s.org.name} onClose={ui.close} />
    <div className="sh-body">
      <div className="note">From all active devotees: <b>{money(expected)}</b>. Change it only if the month's actual total differs.</div>
      <AmountField value={amount} onChange={setAmount} autoFocus />
    </div>
    <div className={`sh-acts ${has ? '' : 'one'}`}>
      {has && <button className="btn o" onClick={async () => {
        if (!await ui.confirm({ title: 'Reset total collected?', action: 'Reset', message: <>It goes back to the devotee total of <b>{money(expected)}</b>.</> })) return;
        if (await ui.run(() => setOverride(s.org.id, period, null, current, whoOf(s)), 'Reset to devotee total')) ui.close();
      }}>Reset</button>}
      <button className="btn b" onClick={async () => {
        const v = parseFloat(amount);
        if (!(v > 0)) { ui.toast('Enter an amount'); return; }
        if (v !== current && !await ui.confirm({ title: 'Change total collected?', action: 'Save changes',
          message: <>{periodLabel(period)}: {money(current)} will become <b>{money(v)}</b>. The final figure for the month changes too.</> })) return;
        if (await ui.run(() => setOverride(s.org.id, period, v, current, whoOf(s)), 'Total updated')) ui.close();
      }}>Save</button>
    </div>
  </>);
}
