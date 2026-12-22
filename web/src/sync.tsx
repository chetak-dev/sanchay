import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { db } from './firebase';
import { dayKey, dayLabel, timeLabel } from './model';
import { Icon, useUI } from './ui';

/* Sync status of the open organization's cashbook, plus pull-to-refresh. */

interface SyncState { live: boolean; at: number }
let state: SyncState = { live: false, at: Number(localStorage.getItem('lastSync')) || 0 };
const subs = new Set<() => void>();
const set = (live: boolean) => {
  // `at` is when the data was last known to match the server: now while live, or the moment the link dropped.
  const at = live || state.live ? Date.now() : state.at;
  state = { live, at };
  localStorage.setItem('lastSync', String(at));
  subs.forEach(l => l());
};
/** Fed by the cashbook listener: a snapshot not from the cache means it matches the server. */
export function noteSnapshot(fromCache: boolean) {
  if (!fromCache || state.live) set(!fromCache);
}
const useSyncState = () => useSyncExternalStore(l => { subs.add(l); return () => { subs.delete(l); }; }, () => state);

/** Reconnects to the server and waits until the cashbook is confirmed current (false if offline or too slow). */
export async function refreshData(): Promise<boolean> {
  if (!navigator.onLine) return false;
  await disableNetwork(db);
  if (state.live) set(false);
  await enableNetwork(db);
  return new Promise(res => {
    const done = (ok: boolean) => { clearTimeout(t); subs.delete(check); res(ok); };
    const check = () => { if (state.live) done(true); };
    const t = setTimeout(() => done(false), 10_000);
    subs.add(check);
    check();
  });
}

let busy = false;
const busySubs = new Set<() => void>();
const setBusy = (v: boolean) => { busy = v; busySubs.forEach(l => l()); };
const useBusy = () => useSyncExternalStore(l => { busySubs.add(l); return () => { busySubs.delete(l); }; }, () => busy);
function useRefresh() {
  const ui = useUI();
  return async () => {
    if (busy) return;
    if (!navigator.onLine) { ui.toast("You're offline. Showing the entries saved on this device."); return; }
    setBusy(true);
    const [ok] = await Promise.all([refreshData().catch(() => false), new Promise(r => setTimeout(r, 700))]);
    setBusy(false);
    ui.toast(ok ? 'Up to date' : "Couldn't reach the server. Showing saved entries.");
  };
}

const when = (at: number) => {
  const d = new Date(at);
  return dayKey(d) === dayKey(new Date()) ? timeLabel(d) : `${dayLabel(d)}, ${timeLabel(d)}`;
};
/** "Last synced" line on Home; tapping it refreshes (for computers without pull-to-refresh). */
export function SyncLine() {
  const { live, at } = useSyncState();
  const refreshing = useBusy();
  const refresh = useRefresh();
  const [, tick] = useState(0);
  useEffect(() => { if (!live) return; const t = setInterval(() => tick(x => x + 1), 30_000); return () => clearInterval(t); }, [live]);
  const shown = live ? Date.now() : at;
  return (<button className={`syncline ${live ? 'live' : ''}`} onClick={() => void refresh()} disabled={refreshing} title="Refresh">
    <i className="sdot" />
    {refreshing ? 'Refreshing…' : <>{live ? 'Live' : navigator.onLine ? 'Connecting' : 'Offline'}{shown ? ` · last synced ${when(shown)}` : ' · showing saved entries'}</>}
    <span className={refreshing ? 'spin' : ''}><Icon n="refresh" s={13} /></span>
  </button>);
}

const PULL_GO = 64;
/** Pull down at the top of a page to refresh (touch screens). */
export function PullToRefresh() {
  const refreshing = useBusy();
  const refresh = useRefresh();
  const [pull, setPull] = useState(0);
  const st = useRef<{ x: number; y: number; on: boolean | null; d: number } | null>(null);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    const blocked = () => scrollY > 0 || document.body.classList.contains('sheet-open') || !!document.querySelector('.applock, .dlg-scrim, .upd-gate');
    const start = (e: TouchEvent) => { st.current = e.touches.length === 1 && !blocked() ? { x: e.touches[0].clientX, y: e.touches[0].clientY, on: null, d: 0 } : null; };
    const move = (e: TouchEvent) => {
      const s = st.current;
      if (!s) return;
      const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
      if (s.on === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        s.on = dy > 0 && dy > Math.abs(dx) * 1.5 && scrollY <= 0;
        if (!s.on) { st.current = null; return; }
      }
      s.d = Math.max(0, Math.min(110, dy * 0.5));
      setPull(s.d);
    };
    const end = () => {
      const s = st.current;
      st.current = null;
      if (!s?.on) return;
      setPull(0);
      if (s.d >= PULL_GO) void refreshRef.current();
    };
    addEventListener('touchstart', start, { passive: true });
    addEventListener('touchmove', move, { passive: true });
    addEventListener('touchend', end);
    addEventListener('touchcancel', end);
    return () => { removeEventListener('touchstart', start); removeEventListener('touchmove', move); removeEventListener('touchend', end); removeEventListener('touchcancel', end); };
  }, []);
  const y = refreshing ? PULL_GO * 0.75 : pull * 0.75;
  if (!y) return null;
  return (<div className={`ptr ${refreshing ? 'busy' : ''} ${pull >= PULL_GO ? 'go' : ''}`} style={{ transform: `translate(-50%, ${y - 44}px)`, opacity: Math.min(1, y / 30) }}
    role="status" aria-label={refreshing ? 'Refreshing' : 'Pull to refresh'}>
    <span style={refreshing ? undefined : { transform: `rotate(${pull * 4}deg)` }}><Icon n="refresh" s={20} /></span>
  </div>);
}
