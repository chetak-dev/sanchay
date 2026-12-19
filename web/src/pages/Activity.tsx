import { useMemo, useState } from 'react';
import { useActivity, type HistKind, type HistoryItem } from '../data';
import { dayKey, dayLabel, periodShort, timeLabel } from '../model';
import { downloadCsv, Empty, Icon, Skeleton, useUI } from '../ui';
import { HIST_ICON } from '../History';
import { type Scope } from '../App';
import { openRecord } from './Records';

const SPANS = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['all', 'All']] as const;
const KINDS: [HistKind | 'all', string][] = [['all', 'Everything'], ['entry', 'Cash entries'], ['payment', 'Rent payments'], ['devotee', 'Devotees'], ['month', 'Months']];
const KIND_NAME: Record<HistKind, string> = { entry: 'Entry', payment: 'Rent payment', devotee: 'Devotee', month: 'Month' };

/** Site Admin: every change in the organization, with filters by person, action, kind and time. */
export default function Activity({ s }: { s: Scope }) {
  const ui = useUI();
  const [span, setSpan] = useState<(typeof SPANS)[number][0]>('30');
  const [kind, setKind] = useState<HistKind | 'all'>('all');
  const [person, setPerson] = useState('');
  const [action, setAction] = useState('');
  const since = useMemo(() => (span === 'all' ? null : new Date(Date.now() - +span * 864e5)), [span]);
  const live = useActivity(s.org.id, since);
  const all = live.data ?? [];

  // Older records (before labels were stored) are named from the current data where possible.
  const nameOf = (h: HistoryItem) => {
    if (h.label) return h.label;
    if (h.kind === 'entry') return s.txs?.find(t => t.id === h.refId)?.note || 'Cash entry';
    if (h.kind === 'payment') {
      const p = s.payments?.find(x => x.id === h.refId);
      const t = p && s.tenants?.find(x => x.id === p.tenantId);
      return p ? `Rent · ${t?.name ?? 'devotee'} · ${periodShort(p.period)}` : 'Rent payment';
    }
    if (h.kind === 'month') return periodShort(h.refId);
    return s.tenants?.find(t => t.id === h.refId)?.name || 'Devotee';
  };
  const people = useMemo(() => [...new Set(all.map(h => h.byName || 'Unknown'))].sort(), [all]);
  const actions = useMemo(() => [...new Set(all.map(h => h.action))].sort(), [all]);
  const list = all.filter(h => (kind === 'all' || h.kind === kind) && (!person || (h.byName || 'Unknown') === person) && (!action || h.action === action));

  const csv = () => downloadCsv(`${s.org.name} activity log.csv`, [
    ['Date', 'Time', 'Person', 'Action', 'Type', 'Record', 'Changes'],
    ...list.map(h => [dayLabel(h.at), timeLabel(h.at), h.byName, h.action, KIND_NAME[h.kind], nameOf(h),
      h.changes.map(c => `${c.field}: ${c.from || '-'} -> ${c.to || '-'}`).join('; ')]),
  ]);
  const open = (h: HistoryItem) => {
    const t = h.kind === 'entry' && s.txs?.find(x => x.id === h.refId);
    if (t) openRecord(ui, s, t);
  };

  let lastDay = '';
  return (<div className="wrap pt12">
    <div className="card pad16 mb10">
      <div className="row between"><b>Activity log · {s.org.name}</b>
        <button className="link-btn" onClick={csv} disabled={!list.length}><Icon n="dl" s={14} /> CSV</button></div>
      <div className="faint small mb10">Every change by everyone, newest first. Records cannot be edited or deleted. Kept from 15 Dec 2026.</div>
      <div className="rng mb10">{SPANS.map(([v, l]) => <button key={v} className={span === v ? 'on' : ''} onClick={() => setSpan(v)}>{l}</button>)}</div>
      <div className="chips mb10">{KINDS.map(([v, l]) => <button key={v} className={`chip ${kind === v ? 'on' : ''}`} onClick={() => setKind(v)}>{l}</button>)}</div>
      <div className="afilt">
        <label className="fld nomb"><span className="lbl">Person</span><select value={person} onChange={e => setPerson(e.target.value)}>
          <option value="">Everyone</option>{people.map(p => <option key={p} value={p}>{p}</option>)}</select></label>
        <label className="fld nomb"><span className="lbl">Action</span><select value={action} onChange={e => setAction(e.target.value)}>
          <option value="">All actions</option>{actions.map(a => <option key={a} value={a}>{a}</option>)}</select></label>
      </div>
    </div>
    {live.error ? <div className="card"><Empty icon="alert" title="Couldn't load the activity log" text="Check your connection and try again." /></div>
      : !live.data ? <Skeleton kind="list" />
      : !list.length ? <div className="card"><Empty icon="history" title="No activity" text="Nothing matches these filters." /></div>
      : <div className="card">
        {list.map(h => {
          const d = dayKey(h.at);
          const sep = d !== lastDay ? <div className="ahead">{dayLabel(h.at)}{d === dayKey(new Date()) ? ' · Today' : ''}</div> : null;
          lastDay = d;
          const canOpen = h.kind === 'entry' && !!s.txs?.some(x => x.id === h.refId);
          return (<div key={h.id}>{sep}
            <button className={`act hist-i ${h.action.toLowerCase()}`} onClick={() => open(h)} disabled={!canOpen}>
              <span className="hd"><Icon n={HIST_ICON[h.action] ?? 'edit'} s={13} /></span>
              <span className="grow">
                <span className="at"><b>{h.byName || 'Someone'}</b> {h.action.toLowerCase()} {KIND_NAME[h.kind].toLowerCase()} <b>{nameOf(h)}</b></span>
                {h.changes.filter(c => c.from || c.to).map(c => <small key={c.field}>{c.field}: {c.from || '—'} → <b>{c.to || '—'}</b></small>)}
              </span>
              <span className="faint small nowrap">{timeLabel(h.at)}</span>
            </button></div>);
        })}
        {all.length >= 2000 && <div className="faint small pad16">Showing the latest 2,000 changes. Download the CSV or narrow the filters for an audit.</div>}
      </div>}
  </div>);
}
