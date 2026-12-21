import { createContext, Suspense, useCallback, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

const P: Record<string, string> = {
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3M8 7h8M8 11h6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  down: '<path d="m6 9 6 6 6-6"/>', left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  wa: '<path d="M3.5 20.5 5 16a8.5 8.5 0 1 1 3.2 3.1z"/><path d="M9 9.5c.5 2 2.5 4 4.5 4.5l1.2-1.2 2 1-.4 1.6c-3.5.4-7.8-3.9-7.4-7.4L10.5 7.6l1 2z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  rupee: '<circle cx="12" cy="12" r="9"/><path d="M9 7.5h6M9 10.5h6M13 7.5c1.5 0 2 1.5 2 3s-1.5 3-3.5 3H9l5 4"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3"/>',
  logout: '<path d="M15 12H3M7 8l-4 4 4 4M10 4h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-9"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  print: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M6 14h12v7H6z"/>', dl: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  dots: '<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>',
  note: '<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h6"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>', dn: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  tag: '<path d="M3 12V4.5A1.5 1.5 0 0 1 4.5 3H12l9 9-9 9z"/><circle cx="8" cy="8" r="1.6"/>',
  filter: '<path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/>',
  // Money going into / out of a wallet.
  cin: '<path d="M3.5 8.5h13a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z"/><path d="M14.5 14h1"/><path d="M10 1.5v5M7.5 4 10 6.5 12.5 4"/>',
  cout: '<path d="M3.5 8.5h13a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z"/><path d="M14.5 14h1"/><path d="M10 6.5v-5M7.5 4 10 1.5 12.5 4"/>',
};

export function Icon({ n, s = 22 }: { n: keyof typeof P | string; s?: number }) {
  return <svg className="i" width={s} height={s} viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: P[n] ?? '' }} />;
}

/* ---------- Sheet + toast context ---------- */
export interface ConfirmOpts { title: string; message?: ReactNode; action: string; tone?: 'r' | 'b' | 'g'; cancel?: string }
interface UI {
  open: (node: ReactNode, variant?: 'full') => void;
  close: () => void;
  toast: (msg: string, undo?: () => void) => void;
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  /** While set, closing or replacing the sheet first asks to discard. */
  guard: (title: string | null) => void;
}
const Ctx = createContext<UI>(null as unknown as UI);
export const useUI = () => useContext(Ctx);

/** Turns Firebase errors into plain language; never shows raw error text. */
export function friendly(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code.includes('permission-denied')) return "You don't have permission to do that (or the month is closed).";
  if (code.includes('unavailable') || !navigator.onLine) return 'You seem to be offline. Try again when connected.';
  if (code.includes('popup-closed')) return 'Sign-in was cancelled.';
  return 'Something went wrong. Please try again.';
}

export function UIProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<ReactNode>(null);
  const [full, setFull] = useState(false);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);
  const [dlg, setDlg] = useState<(ConfirmOpts & { done: (v: boolean) => void }) | null>(null);
  const timer = useRef<number>(0);
  const guardRef = useRef<string | null>(null);
  const guard = useCallback((title: string | null) => { guardRef.current = title; }, []);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>(res => setDlg({ ...o, done: v => { setDlg(null); res(v); } })), []);
  const leave = useCallback(async () => !guardRef.current ||
    confirm({ title: guardRef.current, message: 'What you entered will be lost.', action: 'Discard', tone: 'r', cancel: 'Keep editing' }), [confirm]);
  const close = useCallback(() => { void leave().then(ok => { if (ok) { guardRef.current = null; setSheet(null); } }); }, [leave]);
  const open = useCallback((node: ReactNode, variant?: 'full') => {
    void leave().then(ok => { if (ok) { guardRef.current = null; setFull(variant === 'full'); setSheet(node); } });
  }, [leave]);
  const showToast = useCallback((msg: string, undo?: () => void) => {
    setToast({ msg, undo }); window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), undo ? 5000 : 3200);
  }, []);
  const run = useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) showToast(ok); return true; } catch (e) { showToast(friendly(e)); return false; }
  }, [showToast]);
  useEffect(() => { document.body.classList.toggle('sheet-open', !!sheet); }, [sheet]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.dlg')) close(); };
    addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey);
  }, [close]);
  return (
    <Ctx.Provider value={{ open, close, toast: showToast, run, confirm, guard }}>
      {children}
      <div className={`scrim top ${sheet ? 'on' : ''}`} onClick={close} />
      <div className={`sheet ${full ? 'full' : ''} ${sheet ? 'on' : ''}`} role="dialog" aria-modal="true">
        <Suspense fallback={<div className="sh-body muted">Hare Krishna, please wait…</div>}>{sheet}</Suspense></div>
      <div className={`toast ${toast ? 'on' : ''}`} role="status">
        <span>{toast?.msg}</span>
        {toast?.undo && <button onClick={() => { toast.undo!(); setToast(null); }}>Undo</button>}
      </div>
      {dlg && <div className="dlg-scrim" onClick={() => dlg.done(false)}>
        <div className="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" onClick={e => e.stopPropagation()}
          onKeyDown={e => { if (e.key === 'Escape') dlg.done(false); }}>
          <h3 id="dlg-t">{dlg.title}</h3>
          {dlg.message && <div className="dlg-m">{dlg.message}</div>}
          <div className="dlg-acts">
            <button className="btn o" autoFocus onClick={() => dlg.done(false)}>{dlg.cancel ?? 'Cancel'}</button>
            <button className={`btn ${dlg.tone ?? 'b'}`} onClick={() => dlg.done(true)}>{dlg.action}</button>
          </div>
        </div>
      </div>}
    </Ctx.Provider>
  );
}

export function SheetBar({ title, sub, tone, onClose, extra }: { title: string; sub?: string; tone?: 'o' | 'i' | 'b'; onClose: () => void; extra?: ReactNode }) {
  return (
    <div className={`sh-bar ${tone ?? ''}`}>
      <h3>{title}{sub && <small>{sub}</small>}</h3>
      {extra}
      <button className="x" onClick={onClose} aria-label="Close"><Icon n="x" /></button>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="fld"><label>{label}</label>{children}</div>;
}

export function AmountField({ value, onChange, autoFocus, disabled }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; disabled?: boolean }) {
  return (
    <div className="fld big"><label>Amount</label><span className="rs">₹</span>
      <input inputMode="decimal" placeholder="0" value={value} autoFocus={autoFocus} disabled={disabled}
        onChange={e => onChange(e.target.value.replace(/[^\d.]/g, ''))} />
    </div>
  );
}

/** Destructive action that only enables once the exact name is typed (and the optional acknowledgement ticked). */
export function TypedConfirm({ title, name, message, action, tone = 'r', ack, onConfirm }: {
  title: string; name: string; message: ReactNode; action: string; tone?: 'r' | 'b'; ack?: string; onConfirm: () => Promise<void> | void;
}) {
  const ui = useUI();
  const [text, setText] = useState('');
  const [acked, setAcked] = useState(false);
  const ok = name.trim() !== '' && text.trim() === name.trim() && (!ack || acked);
  return (<>
    <SheetBar title={title} onClose={ui.close} />
    <div className="sh-body">
      <div className="note">{message}</div>
      <Field label={`Type "${name}" to confirm`}><input value={text} onChange={e => setText(e.target.value)} autoFocus /></Field>
      {ack && <label className="checkrow"><input type="checkbox" checked={acked} onChange={e => setAcked(e.target.checked)} />{ack}</label>}
    </div>
    <div className="sh-acts">
      <button className="btn o" onClick={ui.close}>Cancel</button>
      <button className={`btn ${tone}`} disabled={!ok} onClick={() => onConfirm()}>{action}</button>
    </div>
  </>);
}

export function Empty({ icon, title, text, children }: { icon: string; title: string; text?: string; children?: ReactNode }) {
  return <div className="empty"><Icon n={icon} s={40} /><b>{title}</b>{text && <span>{text}</span>}{children}</div>;
}

const subscribeOnline = (cb: () => void) => { addEventListener('online', cb); addEventListener('offline', cb); return () => { removeEventListener('online', cb); removeEventListener('offline', cb); }; };
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine);

/* ---------- Install as an app (full screen, no browser bars) ---------- */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let installEvent: InstallEvent | null = null;
const installSubs = new Set<() => void>();
const notifyInstall = () => installSubs.forEach(l => l());
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e as InstallEvent; notifyInstall(); });
addEventListener('appinstalled', () => { installEvent = null; notifyInstall(); });
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
export function useInstall() {
  const canPrompt = useSyncExternalStore(l => { installSubs.add(l); return () => { installSubs.delete(l); }; }, () => !!installEvent);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    installEvent = null; notifyInstall();
  };
  return { standalone: isStandalone(), canPrompt, ios, install };
}
export const toggleFullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined);

/* ---------- Light / dark theme ---------- */
export type ThemePref = 'system' | 'light' | 'dark';
const darkMq = matchMedia('(prefers-color-scheme: dark)');
const themeSubs = new Set<() => void>();
export const themePref = (): ThemePref => { const v = localStorage.getItem('theme'); return v === 'light' || v === 'dark' ? v : 'system'; };
/** Sets <html data-theme> (index.html does the same before first paint). */
export function applyTheme() {
  const p = themePref(), dark = p === 'dark' || (p === 'system' && darkMq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1554B0' : '#0E4DA4');
  themeSubs.forEach(l => l());
}
darkMq.addEventListener('change', applyTheme);
export function setThemePref(p: ThemePref) {
  if (p === 'system') localStorage.removeItem('theme'); else localStorage.setItem('theme', p);
  applyTheme();
}
export function ThemePicker() {
  const pref = useSyncExternalStore(l => { themeSubs.add(l); return () => { themeSubs.delete(l); }; }, themePref);
  return (<div className="rng themeseg" role="radiogroup" aria-label="Appearance">
    {([['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']] as const).map(([v, l]) =>
      <button key={v} role="radio" aria-checked={pref === v} className={pref === v ? 'on' : ''} onClick={() => setThemePref(v)}>{l}</button>)}
  </div>);
}

/** Offers "Install Sanchay" so it opens full screen from the home screen. `inline` = always shown (Account page). */
export function InstallCard({ inline }: { inline?: boolean }) {
  const { standalone, canPrompt, ios, install } = useInstall();
  const [hidden, setHidden] = useState(() => !inline && localStorage.getItem('installHidden') === '1');
  if (standalone || hidden || (!inline && !canPrompt && !ios)) return null;
  const hide = () => { localStorage.setItem('installHidden', '1'); setHidden(true); };
  return (<div className={`install ${inline ? 'inline' : ''}`}>
    <Logo size={44} />
    <div className="grow">
      <b>Install Sanchay on this device</b>
      <span>{canPrompt ? 'Opens full screen like an app — no browser bars.'
        : ios ? <>Tap <b>Share</b> <Icon n="up" s={14} /> then <b>Add to Home Screen</b>. Open Sanchay from the home screen for full screen.</>
        : <>Open the browser menu <b>⋮</b> and choose <b>Install app</b> or <b>Add to Home screen</b>.</>}</span>
      <div className="row gap8 mt8 wrapflex">
        {canPrompt && <button className="btn b sm" onClick={() => void install()}><Icon n="dl" s={15} />Install</button>}
        {!ios && document.fullscreenEnabled && <button className="btn o sm" onClick={() => void toggleFullscreen()}>Full screen now</button>}
      </div>
    </div>
    {!inline && <button className="x" onClick={hide} aria-label="Hide"><Icon n="x" s={18} /></button>}
  </div>);
}

export function MadeWith({ className = '' }: { className?: string }) {
  return (<div className={`made ${className}`}>Made with
    <svg className="heart" viewBox="0 0 24 24" width="14" height="14" role="img" aria-label="love">
      <path d="M12 21s-7.5-4.6-9.3-9.4C1.4 8 3.6 4.5 7.2 4.5c2 0 3.5 1.1 4.8 2.8 1.3-1.7 2.8-2.8 4.8-2.8 3.6 0 5.8 3.5 4.5 7.1C19.5 16.4 12 21 12 21z" />
    </svg>by ISKCON Brahmapur</div>);
}

/** Sanchay mark: white "S" inside a gold coin ring on a deep-blue tile (same artwork as the app icon). */
export function Logo({ size = 40 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (<svg className="logo" width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Sanchay">
    <defs>
      <linearGradient id={`b${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#123A86" /><stop offset="1" stopColor="#0A2457" /></linearGradient>
      <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFE08A" /><stop offset=".55" stopColor="#F2B92B" /><stop offset="1" stopColor="#D99600" /></linearGradient>
      <radialGradient id={`s${id}`} cx=".25" cy=".15" r=".9"><stop offset="0" stopColor="#fff" stopOpacity=".22" /><stop offset=".6" stopColor="#fff" stopOpacity="0" /></radialGradient>
    </defs>
    <rect width="512" height="512" rx="116" fill={`url(#b${id})`} />
    <rect width="512" height="512" rx="116" fill={`url(#s${id})`} />
    <circle cx="256" cy="256" r="172" fill="none" stroke={`url(#g${id})`} strokeWidth="16" />
    <circle cx="256" cy="256" r="146" fill="none" stroke="#F2B92B" strokeOpacity=".35" strokeWidth="3" />
    <path d={LOGO_S} transform={LOGO_S_FIT} fill="none" stroke="#fff" strokeWidth="58" strokeLinecap="round" />
  </svg>);
}
export const TEMPLE = 'ISKCON Brahmapur';
/** Geometric S (512 grid); drawn at LOGO_S_FIT inside the coin ring. */
export const LOGO_S = 'M308 155A64 64 0 1 0 256 256A64 64 0 1 1 204 357';
export const LOGO_S_FIT = 'translate(256 256) scale(.62) translate(-256 -256)';

/** Full-screen brand loader (same look as the inline splash in index.html). */
export function Splash() {
  return (<div className="splash" role="status" aria-live="polite">
    <div className="loader"><svg className="ring" viewBox="0 0 128 128" aria-hidden="true">
      <defs><linearGradient id="orbit" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFE08A" /><stop offset="1" stopColor="#F2B92B" /></linearGradient></defs>
      <circle className="t" cx="64" cy="64" r="60" /><circle className="a" cx="64" cy="64" r="60" /></svg><Logo size={80} /></div>
    <b>Hare Krishna</b>
    <span className="pw">please wait<span className="dots"><i>.</i><i>.</i><i>.</i></span></span>
    <MadeWith className="on-brand" />
  </div>);
}

/** Blocks the app once a newer version is deployed; it only goes away by updating. */
export function UpdateGate() {
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) return;
        const v = await r.json() as { version?: string; build?: string };
        if (!stop && v.build && v.build !== import.meta.env.VITE_APP_BUILD_ID) setNext(v.version ?? '');
      } catch { /* offline: try again later */ }
    };
    void check();
    const t = setInterval(check, 5 * 60_000);
    const onShow = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onShow);
    addEventListener('online', check);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', onShow); removeEventListener('online', check); };
  }, []);
  if (next === null) return null;
  return (<div className="upd-gate" role="alertdialog" aria-modal="true" aria-labelledby="upd-t">
    <div className="upd-card">
      <Logo size={56} />
      <h2 id="upd-t">New version available</h2>
      <p className="muted">Sanchay {next ? `version ${next}` : ''} is ready with fixes and improvements. Please update to continue.</p>
      <button className="btn b" disabled={busy} onClick={() => { setBusy(true); location.reload(); }}>
        {busy ? 'Updating…' : 'Update now'}</button>
      <p className="faint small">Takes a few seconds. Your saved entries are safe.</p>
    </div>
  </div>);
}

const Bar = ({ w, h = 12 }: { w: number | string; h?: number }) => <i className="sk" style={{ width: w, height: h }} />;
const SkRow = ({ i }: { i: number }) => (
  <div className="skrow"><i className="sk circ" />
    <span className="grow"><Bar w={`${70 - (i % 3) * 12}%`} /><Bar w="34%" h={10} /></span><Bar w={64} h={14} /></div>);

/** Placeholder shaped like the page that is loading, so the layout doesn't jump. */
export function Skeleton({ kind }: { kind: 'home' | 'cashbook' | 'rent' | 'report' | 'list' }) {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => <SkRow key={i} i={i} />);
  const label = 'Hare Krishna, please wait';
  return (<div className="skel" role="status" aria-label={label}>
    {(kind === 'cashbook' || kind === 'rent') && <><div className="hero" /><div className="over card skcard">
      <div className="sum"><div><Bar w="45%" h={10} /><Bar w="70%" h={24} /><Bar w="40%" h={10} /></div>
        <div><Bar w="80%" h={12} /><Bar w="80%" h={12} /></div></div></div></>}
    <div className="wrap mt12">
      {kind === 'report' ? <div className="skdoc"><div className="skdh"><Bar w="40%" h={14} /><Bar w="25%" h={10} /></div>
        {Array.from({ length: 7 }, (_, i) => <div key={i} className="sktr"><Bar w={`${55 - (i % 3) * 10}%`} /><Bar w={70} /></div>)}</div>
        : kind === 'home' ? <><div className="skblock" /><div className="skblock short" />{rows(3)}</>
        : rows(kind === 'list' ? 5 : 7)}
      <div className="skcap"><Logo size={18} />{label}…</div>
    </div>
  </div>);
}

export const whatsapp = (phone: string, text: string) => {
  const digits = phone.replace(/\D/g, '');
  const to = digits.length === 10 ? `91${digits}` : digits;
  window.open(`https://wa.me/${to}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
};

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    let s = String(v);
    // Spreadsheet formula injection guard.
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob(['\uFEFF' + rows.map(r => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
