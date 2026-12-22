import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles.css';
import { Blocked, SignIn, useAuth } from './auth';
import { LockGate } from './lock';
import { applyTheme, Splash, UIProvider, UpdateGate } from './ui';
import App from './App';

applyTheme();

function Root() {
  const s = useAuth();
  if (s.status === 'loading') return <Splash />;
  if (s.status === 'signedOut') return <SignIn key={s.error ?? ''} error={s.error} />;
  if (s.status === 'blocked') return <Blocked email={s.email} disabled={s.disabled} ended={s.ended} />;
  return <LockGate user={s.user}><App user={s.user} /></LockGate>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><UIProvider><Root /><UpdateGate /></UIProvider></StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);

// A tab opened before an update may ask for code files that no longer exist: reload once to get the new version.
addEventListener('vite:preloadError', e => {
  if (sessionStorage.getItem('reloadedForUpdate')) return;
  e.preventDefault();
  sessionStorage.setItem('reloadedForUpdate', '1');
  location.reload();
});
addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('reloadedForUpdate'), 10000));
