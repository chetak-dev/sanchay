import { useHistory } from './data';
import { dayLabel, timeLabel } from './model';
import { Icon } from './ui';

export const HIST_ICON: Record<string, string> = {
  Added: 'plus', Received: 'plus', Edited: 'edit', Deleted: 'trash', Removed: 'trash', Restored: 'history',
  Closed: 'lock', Reopened: 'unlock', Offboarded: 'logout', Approved: 'check', Rejected: 'x', 'Sent for approval': 'history', Verified: 'check',
};

/** Who did what, newest first. Shown on entry and payment details. */
export function HistoryList({ orgId, refId }: { orgId: string; refId: string }) {
  const h = useHistory(orgId, refId);
  if (h.error) return null;
  return (<div className="hist">
    <div className="hist-h"><Icon n="history" s={15} />Change history</div>
    {!h.data ? <div className="faint small">Loading…</div>
      : !h.data.length ? <div className="faint small">No changes recorded. History is kept for changes made from 15 Dec 2026.</div>
      : h.data.map(x => (<div key={x.id} className={`hist-i ${x.action.toLowerCase()}`}>
        <span className="hd"><Icon n={HIST_ICON[x.action] ?? 'edit'} s={13} /></span>
        <span className="grow">
          <b>{x.action}</b> by {x.byName || 'someone'} <span className="faint">· {dayLabel(x.at)}, {timeLabel(x.at)}</span>
          {(x.action === 'Edited' ? x.changes : x.changes.filter(c => c.field === 'Reason')).map(c => <small key={c.field}>{c.field}: {c.from || '—'} → <b>{c.to || '—'}</b></small>)}
        </span>
      </div>))}
  </div>);
}
