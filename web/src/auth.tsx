import { useEffect, useState } from 'react';
import { deleteUser, onAuthStateChanged, signInWithCustomToken, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, CODE_SIGNIN_URL, db, google, HOST_EMAIL } from './firebase';
import { bootstrapProfile } from './data';
import { dayLabel, isExpired, parseUser, type AppUser } from './model';
import { friendly, Icon, Logo, MadeWith } from './ui';

type State =
  | { status: 'loading' }
  | { status: 'signedOut'; error?: string }
  | { status: 'blocked'; email: string; disabled: boolean; ended?: Date | null }
  | { status: 'ready'; user: AppUser };

export function useAuth(): State {
  const [state, setState] = useState<State>({ status: 'loading' });
  useEffect(() => {
    let unsubProfile = () => {};
    const unsub = onAuthStateChanged(auth, async (fb: User | null) => {
      unsubProfile();
      if (!fb) { setState({ status: 'signedOut' }); return; }
      setState({ status: 'loading' });
      try {
        if (!await bootstrapProfile(fb.uid, fb.email ?? '', fb.displayName ?? '', HOST_EMAIL)) {
          // Not added yet: remove the sign-in account itself so nothing of it stays behind.
          const email = fb.email ?? 'This email';
          await deleteUser(fb).catch(() => signOut(auth));
          setState({ status: 'signedOut', error: `${email} has not been given access to Sanchay yet. Ask the Site Admin to add you, then sign in again.` });
          return;
        }
      } catch (e) {
        setState({ status: 'signedOut', error: friendly(e) }); return;
      }
      unsubProfile = onSnapshot(doc(db, 'users', fb.uid), s => {
        if (!s.exists()) { setState({ status: 'blocked', email: fb.email ?? '', disabled: false }); return; }
        const u = parseUser(s);
        setState(u.role !== 'unassigned' && !u.disabled && !isExpired(u) ? { status: 'ready', user: u }
          : { status: 'blocked', email: u.email, disabled: u.disabled, ended: isExpired(u) ? u.accessUntil : null });
      }, e => setState({ status: 'signedOut', error: friendly(e) }));
    });
    return () => { unsub(); unsubProfile(); };
  }, []);
  return state;
}

export async function signIn(): Promise<string | null> {
  try { await signInWithPopup(auth, google); return null; }
  catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (code.includes('popup-blocked') || code.includes('operation-not-supported')) { await signInWithRedirect(auth, google); return null; }
    return friendly(e);
  }
}

type CodeReply = { ok: boolean; error?: string; message?: string; token?: string };
async function codeApi(body: Record<string, string>): Promise<CodeReply> {
  try {
    // text/plain keeps it a simple request (no CORS preflight, which Apps Script cannot answer).
    const r = await fetch(CODE_SIGNIN_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    return await r.json() as CodeReply;
  } catch {
    return { ok: false, error: 'Could not reach the sign-in service. Check the internet connection and try again.' };
  }
}
export const sendSignInCode = (email: string) => codeApi({ action: 'send', email });
export async function signInWithCode(email: string, code: string): Promise<string | null> {
  const r = await codeApi({ action: 'verify', email, code });
  if (!r.ok || !r.token) return r.error ?? 'Sign-in failed. Please try again.';
  try { await signInWithCustomToken(auth, r.token); return null; } catch (e) { return friendly(e); }
}
/** Signs out and reloads at the root, so no open page, sheet or cached screen survives. */
export async function logOut() {
  try { await signOut(auth); } finally { location.replace(location.origin + '/'); }
}

const FEATURES = [
  { icon: 'cin', tone: 'in', title: 'Every rupee recorded', text: 'Cash in and cash out with a running balance' },
  { icon: 'key', tone: 'warn', title: 'Rent from devotees', text: 'Dues, reminders and receipts on WhatsApp' },
  { icon: 'chart', tone: 'brand', title: 'Monthly reports', text: 'Close the month and share it as a PDF' },
];

const GoogleG = () => (
  <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>);

export function SignIn({ error }: { error?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(error);
  return (
    <div className="login">
      <section className="lg-hero">
        <div className="lg-brand"><Logo size={56} /><div><h1>Sanchay</h1><p>Cashbook · Rent · Reports</p></div></div>
        <p className="lg-tag">Simple, honest accounts for your temple and organizations.</p>
        {/* Illustration only: a sample of what the cashbook looks like. */}
        <div className="lg-preview" aria-hidden="true">
          <div className="lp-top"><span>Cash in hand</span><b>₹ 52,340</b></div>
          <div className="lp-row"><span className="ico tico in"><Icon n="cin" s={18} /></span><span className="grow">Donation<small>Today, 10:30 am</small></span><b className="in">+ ₹ 5,000</b></div>
          <div className="lp-row"><span className="ico tico out"><Icon n="cout" s={18} /></span><span className="grow">Groceries<small>Today, 9:15 am</small></span><b className="out">− ₹ 1,200</b></div>
          <div className="lp-rent"><span>Rent collected · this month</span><b>72%</b></div>
          <div className="prog thin"><i style={{ width: '72%', background: '#1E8E3E' }} /></div>
        </div>
      </section>
      <section className="lg-panel">
        <h2>Welcome</h2>
        <p className="muted">Sign in to continue to your organizations.</p>
        <button className="gbtn" disabled={busy} onClick={async () => { setBusy(true); setErr(await signIn() ?? undefined); setBusy(false); }}>
          <span className="gcirc"><GoogleG /></span>{busy ? 'Signing in…' : 'Sign in with Google'}
        </button>
        {CODE_SIGNIN_URL && <EmailCode onError={setErr} />}
        {err && <p className="red small center">{err}</p>}
        <p className="lg-note"><Icon n="lock" s={14} />Secure sign-in · only invited members can enter</p>
        <ul className="lg-feats">
          {FEATURES.map(f => <li key={f.title}><span className={`fi ${f.tone}`}><Icon n={f.icon} s={20} /></span>
            <span><b>{f.title}</b><small>{f.text}</small></span></li>)}
        </ul>
        <MadeWith />
      </section>
    </div>
  );
}

/** Second way in: a 6-digit code sent to the email address, typed on any device. */
function EmailCode({ onError }: { onError: (e: string | undefined) => void }) {
  const [step, setStep] = useState<'off' | 'email' | 'code'>('off');
  const [email, setEmail] = useState(() => localStorage.getItem('signinEmail') ?? '');
  const [code, setCode] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    onError(undefined); setBusy(true);
    const r = await sendSignInCode(email.trim());
    setBusy(false);
    if (!r.ok) { onError(r.error); return; }
    localStorage.setItem('signinEmail', email.trim());
    setInfo(r.message ?? ''); setCode(''); setStep('code');
  };
  const verify = async (c = code) => {
    onError(undefined); setBusy(true);
    const e = await signInWithCode(email.trim(), c);
    setBusy(false);
    if (e) onError(e);
  };
  if (step === 'off') return (<>
    <div className="lg-or">or</div>
    <button className="cbtn" onClick={() => setStep('email')}><Icon n="mail" s={18} />Sign in with a code by email</button>
  </>);
  return (<div className="mt12">
    <div className="lg-or">sign in with a code</div>
    {step === 'email' ? <>
      <div className="fld"><label>Your email</label><input type="email" inputMode="email" autoComplete="email" value={email} autoFocus
        onChange={e => setEmail(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && email.trim()) void send(); }} placeholder="name@gmail.com" /></div>
      <button className="btn b wide" disabled={busy || !email.trim()} onClick={() => void send()}>{busy ? 'Sending\u2026' : 'Email me a code'}</button>
    </> : <>
      <p className="faint small">{info}</p>
      <div className="fld"><label>6-digit code sent to {email}</label>
        <input className="codein" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} autoFocus
          onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) void verify(v); }} /></div>
      <button className="btn b wide" disabled={busy || code.length !== 6} onClick={() => void verify()}>{busy ? 'Checking\u2026' : 'Sign in'}</button>
      <div className="row between mt8"><button className="link-btn" onClick={() => setStep('email')}>Change email</button>
        <button className="link-btn" disabled={busy} onClick={() => void send()}>Send a new code</button></div>
    </>}
    <button className="link-btn mt8" onClick={() => { setStep('off'); onError(undefined); }}>Back</button>
  </div>);
}

export function Blocked({ email, disabled, ended }: { email: string; disabled: boolean; ended?: Date | null }) {
  return (
    <div className="center-page">
      <div className="signin card">
        <div className="brandmark warn"><Icon n="lock" s={28} /></div>
        <h1>{disabled ? 'Account disabled' : ended ? 'Access ended' : 'Waiting for access'}</h1>
        <p className="muted">{disabled ? 'The Site Admin has turned off this account.'
          : ended ? <>Your access ended on {dayLabel(ended)}. Ask the Site Admin if you still need it.</>
          : <>Ask the Site Admin to add <b>{email}</b> to an organization, then sign in again.</>}</p>
        <button className="btn o wide" onClick={logOut}>Sign out</button>
        <MadeWith />
      </div>
    </div>
  );
}
