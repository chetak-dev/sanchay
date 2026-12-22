import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { logOut } from './auth';
import type { AppUser } from './model';
import { Icon, Logo, SheetBar, useUI } from './ui';

/* App lock: a 4-digit PIN (and optionally the phone's fingerprint / face unlock) kept on this device only.
   It hides the app on a shared phone; the data itself is still protected by the Google sign-in. */

interface LockRec { salt: string; hash: string; bio?: string; fails?: number; until?: number }
const PIN_LEN = 4;
const AWAY_MS = 60_000;
const FREE_TRIES = 5;
const key = (uid: string) => `appLock:${uid}`;
const parse = (raw: string | null): LockRec | null => {
  try { const v = JSON.parse(raw ?? 'null'); return v && typeof v.salt === 'string' && typeof v.hash === 'string' ? v : null; } catch { return null; }
};
const read = (uid: string) => parse(localStorage.getItem(key(uid)));
const subs = new Set<() => void>();
const write = (uid: string, r: LockRec | null) => {
  if (r) localStorage.setItem(key(uid), JSON.stringify(r)); else localStorage.removeItem(key(uid));
  subs.forEach(l => l());
};
const useLockRec = (uid: string) => {
  const raw = useSyncExternalStore(l => { subs.add(l); return () => { subs.delete(l); }; }, () => localStorage.getItem(key(uid)));
  return useMemo(() => parse(raw), [raw]);
};
export const appLockOn = (uid: string) => !!read(uid);

const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function hashPin(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 150_000 }, k, 256));
}
async function savePin(uid: string, pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const old = read(uid);
  write(uid, { salt: b64(salt.buffer), hash: await hashPin(pin, salt), ...(old?.bio ? { bio: old.bio } : {}) });
}
/** Null when right; otherwise the message to show. Wrong tries are counted on the device, with growing waits. */
async function checkPin(uid: string, pin: string): Promise<string | null> {
  const r = read(uid);
  if (!r) return null;
  if (await hashPin(pin, unb64(r.salt)) === r.hash) { write(uid, { ...r, fails: 0, until: 0 }); return null; }
  const fails = (r.fails ?? 0) + 1;
  const until = fails >= FREE_TRIES ? Date.now() + Math.min(15 * 60_000, 30_000 * 2 ** (fails - FREE_TRIES)) : 0;
  write(uid, { ...r, fails, until });
  const left = FREE_TRIES - fails;
  return left > 0 ? `Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left before a short wait.` : 'Wrong PIN.';
}
const weak = (pin: string) => /^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin);

export async function bioAvailable() {
  try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}
async function bioEnroll(user: AppUser) {
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    rp: { name: 'Sanchay' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: user.email, displayName: `${user.displayName || user.email} · app lock` },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
    timeout: 60_000, attestation: 'none',
  } }) as PublicKeyCredential | null;
  if (!cred) throw new Error('cancelled');
  return b64(cred.rawId);
}
/** True only when the phone confirmed the person (fingerprint, face or screen lock), per the UV flag. */
async function bioCheck(id: string) {
  const r = await navigator.credentials.get({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64(id) }],
    userVerification: 'required', timeout: 60_000,
  } }) as PublicKeyCredential | null;
  const data = r && new Uint8Array((r.response as AuthenticatorAssertionResponse).authenticatorData);
  return !!data && (data[32] & 0x04) !== 0;
}

/** Seconds left of a wait after too many wrong PINs (ticks every second). */
function useWait(rec: LockRec | null) {
  const [now, setNow] = useState(Date.now);
  const wait = Math.max(0, Math.ceil(((rec?.until ?? 0) - now) / 1000));
  useEffect(() => {
    if (!rec?.until || rec.until <= Date.now()) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [rec?.until]);
  return wait;
}

function PinPad({ title, sub, onDone, wait = 0, onBio, onLight }: {
  title: string; sub?: ReactNode; onDone: (pin: string) => Promise<string | null>; wait?: number; onBio?: () => void; onLight?: boolean;
}) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const off = busy || wait > 0;
  const press = (d: string) => {
    if (off || pin.length >= PIN_LEN) return;
    const next = pin + d;
    setPin(next); setErr('');
    if (next.length < PIN_LEN) return;
    setBusy(true);
    void onDone(next).then(e => { setBusy(false); setPin(''); if (e) { setErr(e); setShake(x => x + 1); navigator.vibrate?.(120); } });
  };
  const back = () => { if (!off) setPin(p => p.slice(0, -1)); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (document.querySelector('.dlg')) return;
      if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') back();
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  return (<div className={`pinpad ${onLight ? 'light' : ''}`}>
    <b className="pt">{title}</b>
    {sub && <span className="ps">{sub}</span>}
    <div key={shake} className={`pdots ${shake ? 'shake' : ''}`} aria-label={`${pin.length} of ${PIN_LEN} digits entered`}>
      {Array.from({ length: PIN_LEN }, (_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}</div>
    <div className="perr" role="alert">{wait > 0 ? `Too many wrong tries. Try again in ${wait >= 60 ? `${Math.ceil(wait / 60)} min` : `${wait} s`}.` : err}</div>
    <div className="pkeys">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => <button key={d} disabled={off} onClick={() => press(d)}>{d}</button>)}
      {onBio ? <button className="fn" onClick={onBio} aria-label="Unlock with fingerprint or face"><Icon n="finger" s={26} /></button> : <span />}
      <button disabled={off} onClick={() => press('0')}>0</button>
      <button className="fn" disabled={off || !pin} onClick={back} aria-label="Delete last digit"><Icon n="bksp" s={24} /></button>
    </div>
  </div>);
}

function LockScreen({ user, onUnlock }: { user: AppUser; onUnlock: () => void }) {
  const ui = useUI();
  const rec = useLockRec(user.uid);
  const wait = useWait(rec);
  const bio = rec?.bio;
  const tryBio = async () => {
    if (!bio) return;
    try { if (await bioCheck(bio)) { const r = read(user.uid); if (r) write(user.uid, { ...r, fails: 0, until: 0 }); onUnlock(); } } catch { /* cancelled: PIN still works */ }
  };
  useEffect(() => { if (bio && document.visibilityState === 'visible') void tryBio(); }, []);
  const forgot = async () => {
    if (!await ui.confirm({ title: 'Forgot your PIN?', tone: 'r', action: 'Sign out',
      message: 'Sign out and sign in again with your Google account. App lock is turned off on this device; you can set a new PIN afterwards.' })) return;
    write(user.uid, null);
    await logOut();
  };
  const first = (user.displayName || '').split(' ')[0];
  return (<div className="applock" role="dialog" aria-modal="true" aria-label="Sanchay is locked">
    <Logo size={56} />
    <span className="hk">Hare Krishna{first ? `, ${first}` : ''}</span>
    <PinPad title="Enter your PIN" sub="Sanchay is locked" wait={wait} onBio={bio ? () => void tryBio() : undefined}
      onDone={async p => { const e = await checkPin(user.uid, p); if (!e) onUnlock(); return e; }} />
    <button className="forgot" onClick={() => void forgot()}>Forgot PIN?</button>
  </div>);
}

/** Shows the lock screen when Sanchay opens and when it comes back after a minute or more in the background. */
export function LockGate({ user, children }: { user: AppUser; children: ReactNode }) {
  const on = !!useLockRec(user.uid);
  const [locked, setLocked] = useState(on);
  useEffect(() => { if (!on) setLocked(false); }, [on]);
  useEffect(() => {
    if (!on) return;
    let away = 0;
    const vis = () => {
      if (document.visibilityState === 'hidden') away = Date.now();
      else if (away && Date.now() - away >= AWAY_MS) setLocked(true);
    };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, [on]);
  // Nothing behind the lock screen can be focused or read out while it is shown.
  useEffect(() => {
    if (!locked) return;
    (document.activeElement as HTMLElement | null)?.blur();
    const els = [...document.querySelectorAll<HTMLElement>('#root > *:not(.applock)')];
    els.forEach(e => { e.inert = true; });
    return () => els.forEach(e => { e.inert = false; });
  }, [locked]);
  return <>{children}{locked && <LockScreen user={user} onUnlock={() => setLocked(false)} />}</>;
}

type Step = 'menu' | 'new' | 'again' | 'bio' | 'verifyOff' | 'verifyChange';
/** Account menu → App lock: turn on, change the PIN, fingerprint on/off, turn off (needs the PIN). */
export function AppLockSheet({ user }: { user: AppUser }) {
  const ui = useUI();
  const rec = useLockRec(user.uid);
  const wait = useWait(rec);
  const [step, setStep] = useState<Step>('menu');
  const [first, setFirst] = useState('');
  const [canBio, setCanBio] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void bioAvailable().then(setCanBio); }, []);
  const enrollBio = async () => {
    setBusy(true);
    try {
      const id = await bioEnroll(user);
      const r = read(user.uid);
      if (r) write(user.uid, { ...r, bio: id });
      ui.toast('Fingerprint unlock is on');
      setStep('menu');
    } catch { ui.toast('Fingerprint was not set up. You can try again any time.'); }
    finally { setBusy(false); }
  };
  const bioOff = () => { const r = read(user.uid); if (r) write(user.uid, { salt: r.salt, hash: r.hash, fails: r.fails, until: r.until }); ui.toast('Fingerprint unlock is off'); };
  const body = step === 'new' ? <PinPad key="new" onLight title={rec ? 'Choose a new 4-digit PIN' : 'Choose a 4-digit PIN'}
      sub="Avoid easy ones like 1234 or 0000"
      onDone={async p => { if (weak(p)) return 'That PIN is too easy to guess. Pick another.'; setFirst(p); setStep('again'); return null; }} />
    : step === 'again' ? <PinPad key="again" onLight title="Enter the same PIN again" onDone={async p => {
      if (p !== first) { setFirst(''); setStep('new'); ui.toast("The PINs didn't match. Please choose again."); return null; }
      const wasOn = !!rec;
      await savePin(user.uid, p);
      ui.toast(wasOn ? 'PIN changed' : 'App lock is on');
      setStep(!wasOn && canBio ? 'bio' : 'menu');
      return null;
    }} />
    : step === 'verifyOff' || step === 'verifyChange' ? <PinPad key={step} onLight title="Enter your current PIN" wait={wait} onDone={async p => {
      const e = await checkPin(user.uid, p);
      if (e) return e;
      if (step === 'verifyChange') { setStep('new'); return null; }
      write(user.uid, null); ui.toast('App lock is off'); setStep('menu'); return null;
    }} />
    : step === 'bio' ? <div className="lockinfo">
      <span className="bigico"><Icon n="finger" s={34} /></span>
      <b>Also unlock with fingerprint or face?</b>
      <span className="muted">Uses this phone's own fingerprint, face or screen lock. Your PIN always works too.</span>
      <div className="row gap8 mt16"><button className="btn o" onClick={() => setStep('menu')}>Not now</button>
        <button className="btn b" disabled={busy} onClick={() => void enrollBio()}><Icon n="finger" s={16} />Use fingerprint</button></div>
    </div>
    : !rec ? <div className="lockinfo">
      <span className="bigico"><Icon n="lock" s={32} /></span>
      <b>Lock Sanchay with a PIN</b>
      <span className="muted">Asks for a 4-digit PIN when Sanchay opens and when you come back to it after a minute. Good for a shared phone. Only on this device.</span>
      <button className="btn b mt16" onClick={() => setStep('new')}>Set a PIN</button>
    </div>
    : <div>
      <div className="note"><Icon n="lock" s={16} /><span><b>App lock is on.</b> Sanchay asks for your PIN{rec.bio ? ' or fingerprint' : ''} when it opens and after a minute away.</span></div>
      <button className="rec" onClick={() => setStep('verifyChange')}><span className="ico soft"><Icon n="key" s={20} /></span><span className="grow t">Change PIN</span><Icon n="right" s={18} /></button>
      {(canBio || rec.bio) && <label className="rec lockbio"><span className="ico soft"><Icon n="finger" s={20} /></span>
        <span className="grow"><span className="t">Fingerprint or face unlock</span><span className="s">Uses this phone's own unlock</span></span>
        <input type="checkbox" checked={!!rec.bio} disabled={busy} onChange={e => { if (e.target.checked) void enrollBio(); else bioOff(); }} /></label>}
      <button className="link-btn red mt16" onClick={() => setStep('verifyOff')}><Icon n="unlock" s={15} />Turn off app lock…</button>
    </div>;
  return (<>
    <SheetBar title="App lock" sub="This device only" onClose={ui.close} />
    <div className="sh-body">{body}
      {step !== 'menu' && step !== 'bio' && <button className="link-btn mt12" onClick={() => { setFirst(''); setStep('menu'); }}>Cancel</button>}</div>
  </>);
}
