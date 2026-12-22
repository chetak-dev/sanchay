import { useEffect, useMemo, useState } from 'react';
import {
  addPayment, addTenant, askRequest, assignReceiptNo, offboardTenant, removePayment, removeTenant, restorePayment, restoreTenant, updatePayment, updateTenant, useRemovedPayments,
} from '../data';
import {
  collectedRent, currentPeriod, dayLabel, duePeriods, expectedRent, initials, isoDate, money, MON, paidFor, periodLabel,
  periodOf, periodShort, REMOVE_AFTER_DAYS, removableFrom, shift, type Payment, type Tenant,
} from '../model';
import { AmountField, downloadCsv, Empty, Field, friendly, Icon, SheetBar, Skeleton, TypedConfirm, useUI, whatsapp } from '../ui';
import { rentReceipt, rentReminder, rentStatement } from '../messages';
import { HistoryList } from '../History';
import { detailColor, remindKey, remindedThisMonth, useLatestScope, whoOf, type Scope } from '../App';

const MODES = ['Cash', 'PhonePe', 'Google Pay', 'Net Banking', 'Others'];

export default function Rent({ s }: { s: Scope }) {
  const ui = useUI();
  const cur = currentPeriod();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'due' | 'clear'>('all');
  const [view, setView] = useState<'tenants' | 'months'>('tenants');
  const tenants = s.tenants, payments = s.payments;

  const rows = useMemo(() => (tenants ?? []).filter(t => t.active && !t.deleted).map(t => {
    const due = duePeriods(t, payments ?? [], cur);
    return { t, due, owed: due.length * t.monthlyRent };
  }), [tenants, payments, cur]);
  if (!tenants || !payments) return <Skeleton kind="rent" />;

  const past = tenants.filter(t => (!t.active || t.deleted) && !t.removed);
  const owed = rows.reduce((a, r) => a + r.owed, 0);
  const withDues = rows.filter(r => r.owed > 0);
  const needle = q.trim().toLowerCase();
  const list = rows.filter(r => (!needle || r.t.name.toLowerCase().includes(needle)) &&
    (filter === 'all' || (filter === 'due' ? r.owed > 0 : r.owed === 0))).sort((a, b) => b.owed - a.owed || a.t.name.localeCompare(b.t.name));
  const expected = expectedRent(tenants, cur), collected = collectedRent(payments, cur);

  const remind = (t: Tenant, due: string[]) => whatsapp(t.phone, reminderText(s.org.name, t, due));
  const bulk = () => openBulkReminder(ui, s);

  const pct = expected ? Math.min(100, collected / expected * 100) : 0;
  return (<>
    <div className="hero" />
    <div className="over card">
      <div className="sum">
        <div><div className="lbl">To collect</div><div className="v num out">{money(owed)}</div>
          <div className="faint small">{withDues.length} devotee{withDues.length === 1 ? '' : 's'} with dues</div></div>
        <div><div className="lbl">Collected · {MON[new Date().getMonth()]}</div><div className="v num in">{money(collected)}</div>
          <div className="prog thin"><i style={{ width: `${pct}%`, background: 'var(--in)' }} /></div><div className="faint small">of {money(expected)}</div></div>
      </div>
      <div className="sumfoot">
        <button onClick={bulk} disabled={!withDues.length}><Icon n="wa" s={15} />Bulk reminder</button>
        {s.manages ? <button onClick={() => ui.open(<TenantForm s={s} />)}><Icon n="plus" s={15} />Add devotee</button>
          : <button onClick={() => s.go('stats', 'rent')}><Icon n="file" s={15} />Rent report</button>}
      </div>
    </div>
    <div className="wrap mt12">
    <div className="rng solo mb10">
      <button className={view === 'tenants' ? 'on' : ''} onClick={() => setView('tenants')}>Devotees</button>
      <button className={view === 'months' ? 'on' : ''} onClick={() => setView('months')}>Month-wise</button>
    </div>
    {view === 'months' ? <RentGrid s={s} tenants={tenants} payments={payments} /> : <>
    <div className="toolrow">
      <div className="chips">{([['all', 'All'], ['due', 'Rent due'], ['clear', 'Paid up']] as const).map(([v, l]) =>
        <button key={v} className={`chip ${filter === v ? 'on' : ''}`} onClick={() => setFilter(v)}>{l}</button>)}</div>
      <label className="search"><Icon n="search" s={17} /><input placeholder="Search devotee" value={q} onChange={e => setQ(e.target.value)} /></label>
    </div>
    <div className="card">
      <div className="card-h"><h2>Devotees</h2><span className="faint small">{list.length}</span></div>
      {!rows.length ? <Empty icon="key" title="No devotees yet" text={s.manages ? 'Add your first devotee to start tracking rent.' : undefined} />
        : !list.length ? <div className="card-b muted">No devotees match.</div>
        : list.map(r => {
          const paidNow = !r.due.includes(cur) && cur >= r.t.startPeriod;
          const over = r.due.some(p => p < cur);
          const color = r.owed === 0 ? 'var(--in)' : over ? 'var(--out)' : 'var(--warn)';
          const status = r.owed === 0 ? (paidNow ? 'Paid' : 'Paid up')
            : over ? `${money(r.owed)} overdue` : `${money(r.owed)} due`;
          const view = () => ui.open(<TenantSheet s={s} tenantId={r.t.id} />);
          return (<div key={r.t.id} className="tenant-row">
            <span className="ico" style={{ background: detailColor(r.t.name) }}>{initials(r.t.name)}</span>
            <div className="grow tcol">
              <div className="row between">
                <button className="tn ell" onClick={view}>{r.t.name}</button>
                {r.owed > 0 ? <button className="st num" style={{ color, borderColor: color }} onClick={() => openCollect(ui, s, r.t, r.due[0])}
                  aria-label={`Collect ${periodShort(r.due[0])} rent from ${r.t.name}`}>{status}<Icon n="right" s={13} /></button>
                  : <span className="num small strong" style={{ color }}>{status}</span>}
              </div>
              <button className="tenant-main" onClick={view}>
                <span className="prog thin"><i style={{ width: `${r.owed === 0 ? 100 : over ? 100 : 40}%`, background: color }} /></span>
                <span className="faint small">{money(r.t.monthlyRent)}/month{r.due.length > 1 ? ` · ${r.due.length} months pending` : ` · since ${periodShort(r.t.startPeriod)}`}</span>
              </button>
            </div>
            {r.owed > 0 && <button className="wa" onClick={() => remind(r.t, r.due)} aria-label={`Remind ${r.t.name} on WhatsApp`}><Icon n="wa" s={19} /></button>}
          </div>);
        })}
    </div>
    {s.manages && payments.length > 0 && <div className="card">
      <div className="card-h"><h2>Recent collections</h2><span className="faint small">tap to edit or undo</span></div>
      {[...payments].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 6).map(p => {
        const t = tenants.find(x => x.id === p.tenantId);
        return t && !t.removed && <button key={p.id} className="rec" onClick={() => openCollect(ui, s, t, p.period)}>
          <span className="ico" style={{ background: detailColor(t.name) }}>{initials(t.name)}</span>
          <span className="grow"><span className="t ell">{t.name}</span><span className="s">{periodShort(p.period)} · {p.mode || 'Cash'} · {dayLabel(p.date)}{s.locks.has(p.period) ? ' · closed' : ''}</span></span>
          <span className="a num in">{money(p.amount)}</span></button>;
      })}
    </div>}
    {past.length > 0 && <div className="card">
      <div className="card-h"><h2>Past devotees</h2><span className="faint small">kept {REMOVE_AFTER_DAYS} days after leaving</span></div>
      {past.map(t => {
        const gap = duePeriods(t, payments, cur);
        const from = removableFrom(t);
        const canRemove = s.manages && !t.deleted && !!from && from.getTime() <= Date.now();
        return (<div key={t.id} className="rec static">
          <span className="ico dim">{initials(t.name)}</span>
          <span className="grow"><span className="t ell">{t.name}</span>
            <span className="s">{t.deleted ? 'Deleted' : `Left ${t.endDate ? dayLabel(t.endDate) : ''}`} · {money(t.monthlyRent)}/month
              {from && !canRemove && <> · can be removed from {dayLabel(from)}</>}</span></span>
          {canRemove && <button className="btn o sm danger" onClick={() => ui.open(<RemoveTenant s={s} t={t} />)}>Remove</button>}
          {s.user.role === 'host' && (s.requests.some(r => r.id === `restore_${t.id}`) ? <span className="faint small">Waiting for 2nd manager</span>
            : <button className="btn o sm" onClick={() => ui.open(<TypedConfirm title={`Restore ${t.name}?`} name={t.name} action={s.org.twoPerson ? 'Ask to restore' : 'Restore'} tone="b"
            ack={gap.length ? `I understand ${money(gap.length * t.monthlyRent)} (${gap.length} month${gap.length > 1 ? 's' : ''}) will show as rent due` : 'I understand they become an active devotee again'}
            message={<span>{t.name} becomes an active devotee again from {periodShort(t.startPeriod)}.{gap.length > 0 && <> Every unpaid month since then — including the time they were away — shows as <b>rent due: {money(gap.length * t.monthlyRent)}</b>.</>} Only do this if they really came back or were offboarded by mistake.</span>}
            onConfirm={async () => {
              const ok = s.org.twoPerson
                ? await ui.run(() => askRequest(s.org.id, `restore_${t.id}`, { type: 'restore', tenantId: t.id, label: t.name }, whoOf(s)), 'Sent — another manager must confirm')
                : await ui.run(() => restoreTenant(s.org.id, t, whoOf(s)), `${t.name} restored`);
              if (ok) ui.close();
            }} />)}>Restore</button>)}
        </div>);
      })}
      {s.user.role !== 'host' && <div className="faint small pad-t">Only the Site Admin can restore a past devotee.</div>}
    </div>}
    </>}
    </div>
    {s.manages && rows.length > 0 && <><div className="fabspace" /><button className="fab rent" onClick={() => openRentPicker(ui, s)} aria-label="Collect rent"><Icon n="key" s={20} /><span>Collect rent</span></button></>}
  </>);
}

type Span = '6m' | '12m' | 'all';

/** Final step for a devotee who left 30+ days ago: off every list, while their rent stays in all totals. */
function RemoveTenant({ s, t }: { s: Scope; t: Tenant }) {
  const ui = useUI();
  const paid = (s.payments ?? []).filter(p => p.tenantId === t.id);
  const total = paid.reduce((a, p) => a + p.amount, 0);
  const unpaid = t.endDate ? duePeriods(t, s.payments ?? [], periodOf(t.endDate)) : [];
  return (<TypedConfirm title={`Remove ${t.name}?`} name={t.name} action="Remove for good"
    ack="I understand this cannot be undone"
    message={<span><b>{t.name}</b> left on {t.endDate ? dayLabel(t.endDate) : '—'} and will be taken off every devotee list.
      Their <b>{paid.length} rent payment{paid.length === 1 ? '' : 's'} ({money(total)})</b> stay in the cashbook, reports and totals and cannot be removed.
      {unpaid.length > 0 && <> They still had <b>{unpaid.length} unpaid month{unpaid.length > 1 ? 's' : ''} ({money(unpaid.length * t.monthlyRent)})</b> before leaving; reports keep showing it.</>}</span>}
    onConfirm={async () => { if (await ui.run(() => removeTenant(s.org.id, t, whoOf(s)), `${t.name} removed`)) ui.close(); }} />);
}

/** Tenants × months grid: what each tenant paid (or still owes) month by month. */
function RentGrid({ s, tenants, payments }: { s: Scope; tenants: Tenant[]; payments: Payment[] }) {
  const ui = useUI();
  const cur = currentPeriod();
  const [span, setSpan] = useState<Span>('6m');
  const [showPast, setShowPast] = useState(false);
  const earliest = tenants.reduce((m, t) => (t.startPeriod < m ? t.startPeriod : m), cur);
  const from = span === 'all' ? earliest : [earliest, shift(cur, span === '6m' ? -5 : -11)].sort()[1];
  const months: string[] = [];
  for (let p = cur; p >= from && months.length < 120; p = shift(p, -1)) months.push(p);

  const owes = (t: Tenant, p: string) => !t.deleted && p >= t.startPeriod && (t.active || (!!t.endDate && p <= periodOf(t.endDate)));
  const allRows = tenants.map(t => {
    const cells = months.map(p => ({ p, paid: paidFor(payments, t.id, p), owes: owes(t, p) }));
    return { t, cells, total: cells.reduce((a, c) => a + c.paid, 0), dues: cells.filter(c => c.owes && c.paid <= 0).length };
  }).filter(r => r.total > 0 || r.cells.some(c => c.owes))
    .sort((a, b) => Number(b.t.active) - Number(a.t.active) || a.t.name.localeCompare(b.t.name));
  // Offboarded devotees are hidden unless asked for, removed ones always (their past months still count in the totals below).
  const pastCount = allRows.filter(r => (!r.t.active || r.t.deleted) && !r.t.removed).length;
  const rows = showPast ? allRows.filter(r => !r.t.removed) : allRows.filter(r => r.t.active && !r.t.deleted);
  const foot = months.map(p => ({
    got: allRows.reduce((a, r) => a + paidFor(payments, r.t.id, p), 0),
    exp: allRows.reduce((a, r) => a + (owes(r.t, p) ? r.t.monthlyRent : 0), 0),
  }));
  const got = foot.reduce((a, f) => a + f.got, 0), exp = foot.reduce((a, f) => a + f.exp, 0);
  const dues = allRows.reduce((a, r) => a + r.dues, 0);
  const csv = () => downloadCsv(`${s.org.name} rent ${periodShort(months[months.length - 1])} to ${periodShort(cur)}.csv`, [
    ['Devotee', 'Status', 'Monthly rent', ...months.map(periodShort), 'Total paid'],
    ...allRows.map(r => [r.t.name, r.t.active && !r.t.deleted ? 'Active' : r.t.removed ? 'Left (removed)' : 'Left', r.t.monthlyRent, ...r.cells.map(c => (c.paid > 0 ? c.paid : c.owes ? 'Due' : '')), r.total]),
    ['Collected', '', '', ...foot.map(f => f.got), got],
  ]);

  return (<div className="card">
    <div className="card-h"><h2>Month-wise rent</h2>
      <button className="link-btn" onClick={csv} disabled={!allRows.length}><Icon n="dl" s={14} /> CSV</button></div>
    <div className="pad-t">
      <div className="rng">{([['6m', '6 months'], ['12m', '12 months'], ['all', 'All']] as const).map(([v, l]) =>
        <button key={v} className={span === v ? 'on' : ''} onClick={() => setSpan(v)}>{l}</button>)}</div>
      {pastCount > 0 && <label className="checkrow f14" title="Devotees who have left. Totals below always include their months."><input type="checkbox" checked={showPast} onChange={e => setShowPast(e.target.checked)} />
        Show past devotees ({pastCount})</label>}
      <div className="gsum"><span>Collected <b className="num in">{money(got)}</b></span><span>of <b className="num">{money(exp)}</b></span>
        <span className={dues ? 'red' : 'green'}>{dues ? `${dues} month${dues > 1 ? 's' : ''} unpaid` : 'All paid'}</span></div>
    </div>
    {!rows.length ? <Empty icon="key" title="No devotees in this period" /> : <div className="gridwrap"><table className="rgrid">
      <thead><tr><th className="stick">Devotee</th>{months.map(p => <th key={p}>{periodShort(p)}</th>)}<th>Total</th></tr></thead>
      <tbody>
        {rows.map(r => <tr key={r.t.id}>
          <th className="stick"><button onClick={() => ui.open(<TenantSheet s={s} tenantId={r.t.id} />)}>
            <span className="ell">{r.t.name}</span><small>{money(r.t.monthlyRent)}/mo{r.t.active ? '' : ' · left'}</small></button></th>
          {r.cells.map(c => c.paid > 0 ? <td key={c.p} className="num pd"><button onClick={() => openCollect(ui, s, r.t, c.p)}>{money(c.paid)}</button></td>
            : c.owes ? <td key={c.p} className="du"><button onClick={() => openCollect(ui, s, r.t, c.p)} aria-label={`Collect ${periodShort(c.p)} rent from ${r.t.name}`}>Due</button></td>
            : <td key={c.p} className="na">—</td>)}
          <td className="num strong">{money(r.total)}</td>
        </tr>)}
        <tr className="foot"><th className="stick">Collected</th>
          {foot.map((f, i) => <td key={months[i]} className="num">{money(f.got)}<small>of {money(f.exp)}</small></td>)}
          <td className="num">{money(got)}</td></tr>
      </tbody></table></div>}
  </div>);
}

/** "Who paid?" picker used by the Rent page's Collect rent button. */
export function openRentPicker(ui: ReturnType<typeof useUI>, s: Scope) {
  const cur = currentPeriod();
  const due = (s.tenants ?? []).filter(t => t.active && !t.deleted).map(t => ({ t, d: duePeriods(t, s.payments ?? [], cur) })).filter(r => r.d.length);
  ui.open(<>
    <SheetBar title="Rent received" sub="Who paid?" onClose={ui.close} />
    {!due.length ? <div className="sh-body muted">Everyone has paid. Nothing is due.</div>
      : due.map(r => <button key={r.t.id} className="rec" onClick={() => ui.open(<PaymentSheet s={s} t={r.t} period={r.d[0]} />)}>
        <span className="ico" style={{ background: detailColor(r.t.name) }}>{initials(r.t.name)}</span>
        <span className="grow"><span className="t ell">{r.t.name}</span><span className="s">Pending: {r.d.map(periodShort).join(', ')}</span></span>
        <span className="a num out">{money(r.d.length * r.t.monthlyRent)}</span></button>)}
    <div className="gap" />
  </>);
}

function reminderText(org: string, t: Tenant, due: string[]) {
  return rentReminder(org, t.name, t.monthlyRent, due);
}
const payLabel = (name: string, period: string) => `Rent · ${name} · ${periodShort(period)}`;

export const openBulkReminder = (ui: ReturnType<typeof useUI>, s: Scope) => ui.open(<BulkReminder s={s} />);

/** Everyone with dues; "Send next" opens WhatsApp for the next devotee not yet reminded this month. */
function BulkReminder({ s: initial }: { s: Scope }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const cur = currentPeriod();
  const [sent, setSent] = useState(() => remindedThisMonth(s.org.id));
  const rows = (s.tenants ?? []).filter(t => t.active && !t.deleted)
    .map(t => ({ t, due: duePeriods(t, s.payments ?? [], cur) })).filter(r => r.due.length)
    .sort((a, b) => b.due.length - a.due.length || a.t.name.localeCompare(b.t.name));
  const send = (r: (typeof rows)[number]) => {
    whatsapp(r.t.phone, reminderText(s.org.name, r.t, r.due));
    const next = [...new Set([...sent, r.t.id])];
    setSent(next);
    localStorage.setItem(remindKey(s.org.id), JSON.stringify(next));
    dispatchEvent(new Event('reminded'));
  };
  const pending = rows.filter(r => !sent.includes(r.t.id));
  return (<>
    <SheetBar title="Rent reminders" sub={`${rows.length} devotee${rows.length === 1 ? '' : 's'} with dues · ${rows.length - pending.length} reminded`} onClose={ui.close} />
    <div className="sh-body">
      {!rows.length ? <div className="muted">Everyone has paid. Nothing to remind.</div> : <>
        <div className="note"><Icon n="wa" s={16} /><span>Tap <b>Send next</b> — WhatsApp opens with the reminder ready. Send it, come back, and tap again for the next devotee.</span></div>
        {rows.map(r => {
          const done = sent.includes(r.t.id);
          return (<button key={r.t.id} className={`opt flat ${done ? 'done' : ''}`} onClick={() => send(r)}>
            <span className="av">{done ? <Icon n="check" s={16} /> : initials(r.t.name)}</span><span className="grow"><b className="opt-t">{r.t.name}</b>
              <span className="faint small">{done ? 'Reminded this month · tap to send again' : `${r.due.map(periodShort).join(', ')}${r.t.phone ? '' : ' · no phone saved'}`}</span></span>
            <b className="num red">{money(r.due.length * r.t.monthlyRent)}</b></button>);
        })}
      </>}
    </div>
    {rows.length > 0 && <div className="sh-acts one sticky">
      <button className="btn g" disabled={!pending.length} onClick={() => send(pending[0])}>
        <Icon n="wa" s={16} />{pending.length ? `Send next · ${pending[0].t.name}` : 'All reminded this month'}</button></div>}
  </>);
}
const receiptText = (org: string, t: Tenant, p: { period: string; amount: number; mode: string; date: Date; receiptNo?: string }) => rentReceipt(org, t.name, p);

/** Numbered PDF receipt for one payment: preview, share (WhatsApp etc.), download. */
export function ReceiptSheet({ s: initial, tenantId, paymentId }: { s: Scope; tenantId: string; paymentId: string }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const t = s.tenants?.find(x => x.id === tenantId);
  const p = s.payments?.find(x => x.id === paymentId);
  const no = p?.receiptNo ?? '';
  const [err, setErr] = useState('');
  const [file, setFile] = useState<{ pdf: Blob; preview: string; name: string } | null>(null);

  useEffect(() => {
    if (!p || no || !s.manages) return;
    assignReceiptNo(s.org.id, p.id, p.date.getFullYear()).catch(e => setErr(friendly(e)));
  }, [p?.id, no]);
  const key = p && t ? [no, p.amount, p.period, p.mode, p.date.getTime(), p.note, t.name, s.org.name].join('|') : '';
  useEffect(() => {
    if (!p || !t || !no) return;
    let live = true, url = '';
    const data = { no, org: s.org.name, name: t.name, period: p.period, amount: p.amount, mode: p.mode, date: p.date, note: p.note };
    import('../receipt').then(async m => {
      const r = await m.receiptPdf(data);
      url = r.preview;
      if (live) setFile({ pdf: r.pdf, preview: r.preview, name: m.receiptFileName(data) }); else URL.revokeObjectURL(url);
    }).catch(() => { if (live) setErr('Could not make the PDF on this device.'); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [key]);
  if (!t || !p) return null;

  const download = () => {
    if (!file) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file.pdf); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const share = async () => {
    if (!file) return;
    const f = new File([file.pdf], file.name, { type: 'application/pdf' });
    if (!navigator.canShare?.({ files: [f] })) { download(); ui.toast('Receipt downloaded'); return; }
    try { await navigator.share({ files: [f], title: `Receipt ${no}` }); }
    catch (e) { if ((e as Error).name !== 'AbortError') download(); }
  };
  return (<>
    <SheetBar title={no ? `Receipt ${no}` : 'Rent receipt'} sub={`${t.name} · ${periodLabel(p.period)}`} tone="i" onClose={ui.close} />
    <div className="sh-body">
      {err ? <div className="note warn"><Icon n="alert" s={16} /><span>{err}</span></div>
        : !no && <div className="note"><Icon n="receipt" s={16} /><span>Getting the receipt number…</span></div>}
      <div className="rcpt">{file ? <img src={file.preview} alt={`Receipt ${no} for ${t.name}`} /> : <i className="sk" />}</div>
      <div className="faint small mt8">Share PDF opens your phone's share menu — choose WhatsApp and pick {t.name}.</div>
    </div>
    <div className="sh-acts three sticky">
      <button className="btn o" disabled={!no} onClick={() => whatsapp(t.phone, receiptText(s.org.name, t, { ...p, receiptNo: no }))}><Icon n="wa" s={16} />Message</button>
      <button className="btn o" disabled={!file} onClick={download}><Icon n="dl" s={16} />Download</button>
      <button className="btn g" disabled={!file} onClick={() => void share()}><Icon n="share" s={16} />Share PDF</button>
    </div>
    <div className="sh-acts one"><button className="link-btn" onClick={() => ui.open(<TenantSheet s={s} tenantId={t.id} />)}>Done</button></div>
  </>);
}

/** A tenant's month-by-month ledger: what was due and what was received. Re-reads live data each render. */
function TenantSheet({ s: initial, tenantId }: { s: Scope; tenantId: string }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const removed = useRemovedPayments(s.manages ? s.org.id : null, tenantId);
  const t = s.tenants?.find(x => x.id === tenantId);
  if (!t) return null;
  const cur = currentPeriod();
  const pays = (s.payments ?? []).filter(p => p.tenantId === t.id);
  const due = duePeriods(t, s.payments ?? [], cur);
  const months: string[] = [];
  for (let p = cur, i = 0; p >= t.startPeriod && i < 36; p = shift(p, -1), i++) months.push(p);

  return (<>
    <SheetBar title={t.name} sub={`Devotee · ${money(t.monthlyRent)}/month`} tone="b" onClose={ui.close}
      extra={t.phone ? <a className="x" href={`tel:${t.phone.replace(/[^\d+]/g, '')}`} aria-label="Call"><Icon n="phone" s={20} /></a> : undefined} />
    <div className="sh-body pb6">
      <div className="boxed"><div className="row between pad">
        <span className="f15">{due.length ? 'Rent due' : 'No dues'}</span><b className={`num f20 ${due.length ? 'red' : 'green'}`}>{money(due.length * t.monthlyRent)}</b></div>
        {due.length > 0 && <div className="pad-t faint small">Pending: {due.map(periodShort).join(', ')}</div>}</div>
      <div className="quick">
        <button onClick={() => whatsapp(t.phone, reminderText(s.org.name, t, due))} disabled={!due.length}><span className="qi"><Icon n="wa" /></span>Reminder</button>
        <button onClick={() => whatsapp(t.phone, rentStatement(s.org.name, t.name, months.slice(0, 12).map(p => {
          const got = pays.filter(x => x.period === p).reduce((a, x) => a + x.amount, 0);
          return `${periodShort(p)}: ${got ? 'Received ' + money(got) : 'Pending ' + money(t.monthlyRent)}`;
        }), due.length * t.monthlyRent))}>
          <span className="qi"><Icon n="file" /></span>Statement</button>
        {s.manages && <button onClick={() => ui.open(<TenantForm s={s} t={t} />)}><span className="qi"><Icon n="edit" /></span>Edit</button>}
        {t.phone ? <a href={`tel:${t.phone.replace(/[^\d+]/g, '')}`}><span className="qi"><Icon n="phone" /></span>Call</a> : <span />}
      </div>
      <div className="lhead three"><span>Month</span><span className="r">Rent</span><span className="r">Received</span></div>
      {months.map(p => {
        const ps = pays.filter(x => x.period === p), got = ps.reduce((a, x) => a + x.amount, 0), locked = s.locks.has(p);
        // Paid months open the payment (to edit or undo); closed months still accept late rent.
        const action = s.manages;
        return (<button key={p} className="lrow three boxed-row" disabled={!action}
          onClick={() => ui.open(ps.length ? <PaymentSheet s={s} t={t} p={ps[0]} /> : <PaymentSheet s={s} t={t} period={p} />)}>
          <span className="e"><span className="d">{periodLabel(p)}{locked && <span className="lock"> <Icon n="lock" s={12} /></span>}</span>
            <span className="t">{ps.length ? `${ps[0].mode || 'Paid'} · ${dayLabel(ps[0].date)}${action && !locked ? ' · tap to edit' : ''}` : action ? 'Tap to record payment' : 'Not received'}</span></span>
          <span className="c o num">{money(t.monthlyRent)}</span>
          <span className="c i num">{got ? money(got) : ''}</span>
        </button>);
      })}
      {!!removed.data?.length && <>
        <div className="lbl mt16">Removed payments</div>
        {removed.data.map(r => <div key={r.id} className="rec static boxed mb6">
          <span className="ico dim"><Icon n="trash" s={18} /></span>
          <span className="grow"><span className="t">{periodLabel(r.period)} · {money(r.amount)}</span>
            <span className="s">Removed {dayLabel(r.deletedAt)}{r.deletedByName ? ` by ${r.deletedByName}` : ''}{r.reason ? ` · “${r.reason}”` : ''}</span></span>
          <button className="btn o sm" onClick={async () => {
            if (pays.some(x => x.period === r.period)) { ui.toast(`${periodShort(r.period)} already has a payment.`); return; }
            if (await ui.confirm({ title: 'Restore this payment?', action: 'Restore',
              message: <>{money(r.amount)} for {periodLabel(r.period)} will count as received again.</> }))
              await ui.run(() => restorePayment(s.org.id, r, whoOf(s), payLabel(t.name, r.period)), 'Payment restored');
          }}>Restore</button>
        </div>)}
      </>}
      {s.manages && <div className="row gap8 mt12 wrapflex">
        <button className="btn o sm danger" onClick={() => ui.open(<OffboardSheet s={s} t={t} />)}>Offboard</button>
      </div>}
    </div>
    {s.manages && due.length > 0 && <div className="sh-acts one sticky">
      <button className="btn g" onClick={() => ui.open(<PaymentSheet s={s} t={t} period={due[0]} />)}>Received ₹ · {periodShort(due[0])}</button></div>}
  </>);
}

/** Opens rent collection for one tenant and month: record/edit the payment, or view the tenant if not allowed. */
export function openCollect(ui: ReturnType<typeof useUI>, s: Scope, t: Tenant, period: string) {
  const p = (s.payments ?? []).find(x => x.tenantId === t.id && x.period === period);
  if (s.manages) ui.open(p ? <PaymentSheet s={s} t={t} p={p} /> : <PaymentSheet s={s} t={t} period={period} />);
  else ui.open(<TenantSheet s={s} tenantId={t.id} />);
}

function PaymentSheet({ s: initial, t, p, period }: { s: Scope; t: Tenant; p?: Payment; period?: string }) {
  const ui = useUI();
  const s = useLatestScope(initial);
  const due = duePeriods(t, s.payments ?? [], currentPeriod());
  const [month, setMonth] = useState(p?.period ?? period ?? due[0] ?? currentPeriod());
  const [amount, setAmount] = useState(String(Math.round(p?.amount ?? t.monthlyRent)));
  const [mode, setMode] = useState(p?.mode || 'Cash');
  const [date, setDate] = useState(isoDate(p?.date ?? new Date()));
  const [note, setNote] = useState(p?.note ?? '');
  const [receipt, setReceipt] = useState(!p);
  const [busy, setBusy] = useState(false);
  const options = Array.from(new Set([month, ...due])).sort();
  const monthLocked = s.locks.has(month);
  const editLocked = !!p && monthLocked;

  const save = async () => {
    const value = parseFloat(amount);
    if (!(value > 0)) { ui.toast('Enter an amount'); return; }
    if (editLocked) { ui.toast(`${periodLabel(month)} is closed.`); return; }
    const [y, m, d] = date.split('-').map(Number);
    const input = { tenantId: t.id, period: month, amount: value, date: new Date(y, m - 1, d, 12), mode, note };
    if (p && value !== p.amount && !await ui.confirm({ title: 'Change this payment?', action: 'Save changes',
      message: <>{t.name} · {periodLabel(month)}: {money(p.amount)} will become <b>{money(value)}</b>.</> })) return;
    setBusy(true);
    let newId = '';
    const label = payLabel(t.name, month);
    const ok = await ui.run(async () => { if (p) await updatePayment(s.org.id, p.id, input, p, whoOf(s), label); else newId = await addPayment(s.org.id, input, whoOf(s), label); },
      p ? 'Payment updated' : `${t.name}: ${periodShort(month)} rent received`);
    setBusy(false);
    if (!ok) return;
    if (receipt && newId) ui.open(<ReceiptSheet s={s} tenantId={t.id} paymentId={newId} />);
    else ui.open(<TenantSheet s={s} tenantId={t.id} />);
  };
  const remove = () => { if (p) ui.open(<UndoPaymentSheet s={s} t={t} p={p} />); };

  return (<>
    <SheetBar title={p ? 'Payment' : 'Rent received'} sub={t.name} tone="i" onClose={ui.close} />
    <div className="sh-body">
      <Field label="For month"><select value={month} onChange={e => setMonth(e.target.value)} disabled={!!p}>
        {options.map(o => <option key={o} value={o}>{periodLabel(o)}</option>)}</select></Field>
      {editLocked && <div className="note warn"><Icon n="lock" s={16} /><span>{periodLabel(month)} is closed, so this payment can't be changed or undone.
        To correct it, reopen the month first. <button className="link-btn" onClick={() => s.go('stats', 'close')}>Go to Close month</button></span></div>}
      {p && !editLocked && <div className="note"><Icon n="edit" s={16} /><span>Wrong amount, date or mode? Change it below and Save. Collected by mistake? Use <b>Undo collection</b>.</span></div>}
      {!p && monthLocked && <div className="note"><Icon n="lock" s={16} /><span>{periodLabel(month)} is closed. This will be recorded as late rent for that month; the closed cash entries don't change.</span></div>}
      <AmountField value={amount} onChange={setAmount} />
      <div className="lbl">Paid by</div>
      <div className="sugg">{MODES.map(m => <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m}</button>)}</div>
      <Field label="Date received"><input type="date" value={date} max={isoDate(new Date())} onChange={e => setDate(e.target.value)} /></Field>
      <Field label="Remarks (optional)"><input value={note} onChange={e => setNote(e.target.value)} maxLength={120} /></Field>
      {!p && <label className="row gap8 f14"><input type="checkbox" checked={receipt} onChange={e => setReceipt(e.target.checked)} />Make a receipt (PDF) to share</label>}
      {p && <button className="rec boxed mt12" onClick={() => ui.open(<ReceiptSheet s={s} tenantId={t.id} paymentId={p.id} />)}>
        <span className="ico soft"><Icon n="receipt" s={20} /></span>
        <span className="grow"><span className="t">Receipt{p.receiptNo ? ` ${p.receiptNo}` : ''}</span><span className="s">View, share or download the PDF</span></span>
        <Icon n="right" s={18} /></button>}
      {p && <HistoryList orgId={s.org.id} refId={p.id} />}
    </div>
    <div className={`sh-acts ${p ? '' : 'one'}`}>
      {p && !editLocked && <button className="btn o danger" disabled={busy} onClick={remove}><Icon n="history" s={16} />Undo collection</button>}
      <button className="btn g" disabled={busy || editLocked} onClick={save}>{p ? 'Save changes' : 'Save'}</button>
    </div>
  </>);
}

/** Deliberately slow: reason + typing the devotee's name. The payment is archived, never erased. */
function UndoPaymentSheet({ s, t, p }: { s: Scope; t: Tenant; p: Payment }) {
  const ui = useUI();
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = reason.trim().length >= 5 && typed.trim().toLowerCase() === t.name.trim().toLowerCase();
  const back = () => ui.open(<PaymentSheet s={s} t={t} p={p} />);
  return (<>
    <SheetBar title="Undo this collection?" sub={t.name} tone="o" onClose={back} />
    <div className="sh-body">
      <div className="boxed pad mb16">
        <div className="row between"><span>{periodLabel(p.period)}</span><b className="num f17">{money(p.amount)}</b></div>
        <div className="faint small">Received {dayLabel(p.date)} · {p.mode || 'Cash'}{p.receiptNo ? ` · Receipt ${p.receiptNo}` : ''}</div>
      </div>
      <div className="note warn"><Icon n="alert" s={16} /><span>{periodLabel(p.period)} will show as <b>rent due</b> again.{p.receiptNo ? ` Receipt ${p.receiptNo} becomes invalid — tell the devotee.` : ''} The payment is kept under <b>Removed payments</b>, with your reason, and the Site Admin can see it in the activity log.</span></div>
      <Field label="Reason (required)"><input value={reason} onChange={e => setReason(e.target.value)} maxLength={200} autoFocus placeholder="e.g. Entered for the wrong devotee" /></Field>
      <Field label={`Type "${t.name}" to confirm`}><input value={typed} onChange={e => setTyped(e.target.value)} /></Field>
    </div>
    <div className="sh-acts"><button className="btn o" onClick={back}>Keep payment</button>
      <button className="btn r" disabled={!ok || busy} onClick={async () => {
        setBusy(true);
        const done = await ui.run(() => removePayment(s.org.id, p, whoOf(s), payLabel(t.name, p.period), reason), 'Collection undone');
        setBusy(false);
        if (done) ui.open(<TenantSheet s={s} tenantId={t.id} />);
      }}>Undo collection</button></div>
  </>);
}

function TenantForm({ s, t }: { s: Scope; t?: Tenant }) {
  const ui = useUI();
  const [name, setName] = useState(t?.name ?? '');
  const [rent, setRent] = useState(t ? String(Math.round(t.monthlyRent)) : '');
  const [start, setStart] = useState(isoDate(t?.startDate ?? new Date()));
  const [phone, setPhone] = useState(t?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const value = parseFloat(rent);
    if (!name.trim()) { ui.toast('Enter a name'); return; }
    if (!(value > 0)) { ui.toast('Enter the monthly rent'); return; }
    const [y, m, d] = start.split('-').map(Number);
    const input = { name, monthlyRent: value, startDate: new Date(y, m - 1, d), phone };
    const newStart = periodOf(input.startDate);
    if (t && (value !== t.monthlyRent || newStart !== t.startPeriod) && !await ui.confirm({ title: `Change ${t.name}'s rent terms?`, action: 'Save changes',
      message: <>{value !== t.monthlyRent && <div>Monthly rent: {money(t.monthlyRent)} → <b>{money(value)}</b></div>}
        {newStart !== t.startPeriod && <div>Starts from: {periodLabel(t.startPeriod)} → <b>{periodLabel(newStart)}</b></div>}
        <div className="mt8">Dues and rent totals are recalculated for every month.</div></> })) return;
    setBusy(true);
    const ok = await ui.run(() => t ? updateTenant(s.org.id, t, input, whoOf(s)) : addTenant(s.org.id, input, whoOf(s)), t ? 'Devotee updated' : `${name.trim()} added`);
    setBusy(false);
    if (ok) t ? ui.open(<TenantSheet s={s} tenantId={t.id} />) : ui.close();
  };
  return (<>
    <SheetBar title={t ? 'Edit devotee' : 'New devotee'} sub={s.org.name} onClose={ui.close} />
    <div className="sh-body">
      <Field label="Name"><input value={name} onChange={e => setName(e.target.value)} autoFocus maxLength={80} /></Field>
      <Field label="Monthly rent (₹)"><input inputMode="numeric" value={rent} onChange={e => setRent(e.target.value.replace(/\D/g, '').slice(0, 9))} /></Field>
      <Field label="Rent starts from"><input type="date" value={start} onChange={e => setStart(e.target.value)} /></Field>
      <Field label="WhatsApp number (optional)"><input inputMode="tel" value={phone} onChange={e => setPhone(e.target.value.replace(/[^\d+ ]/g, ''))} placeholder="98765 43210" /></Field>
      {t && periodOf(new Date(start)) !== t.startPeriod && <div className="note">Changing the start month changes which months count as due.</div>}
    </div>
    <div className="sh-acts one"><button className="btn b" disabled={busy} onClick={save}>Save</button></div>
  </>);
}

function OffboardSheet({ s, t }: { s: Scope; t: Tenant }) {
  const ui = useUI();
  const [end, setEnd] = useState(isoDate(new Date()));
  const [text, setText] = useState('');
  const ok = text.trim() === t.name.trim();
  return (<>
    <SheetBar title={`Offboard ${t.name}?`} onClose={ui.close} />
    <div className="sh-body">
      <div className="note">They move to Past devotees. Payment history is kept. Only the Site Admin can restore them later.</div>
      <Field label="Left on (backdate if needed)"><input type="date" value={end} max={isoDate(new Date())} onChange={e => setEnd(e.target.value)} /></Field>
      <Field label={`Type "${t.name}" to confirm`}><input value={text} onChange={e => setText(e.target.value)} /></Field>
    </div>
    <div className="sh-acts"><button className="btn o" onClick={ui.close}>Cancel</button>
      <button className="btn r" disabled={!ok} onClick={async () => {
        const [y, m, d] = end.split('-').map(Number);
        if (await ui.run(() => offboardTenant(s.org.id, t, new Date(y, m - 1, d), whoOf(s)), `${t.name} offboarded`)) ui.close();
      }}>Offboard</button></div>
  </>);
}
