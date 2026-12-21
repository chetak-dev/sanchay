import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

const env = import.meta.env;

export const app = initializeApp({
  apiKey: env.VITE_FB_API_KEY,
  authDomain: env.VITE_FB_AUTH_DOMAIN,
  projectId: env.VITE_FB_PROJECT_ID,
  storageBucket: env.VITE_FB_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FB_MESSAGING_SENDER_ID,
  appId: env.VITE_FB_APP_ID,
});

export const auth = getAuth(app);
export const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: 'select_account' });

// Cached locally so screens open instantly and keep working on a flaky connection.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

/** Same Site Admin account as the Android app and firestore.rules. */
export const HOST_EMAIL = 'chetakkumarpradhan@gmail.com';
/** Apps Script web app that emails sign-in codes (tools/backup/Code.gs). Empty = option hidden. */
export const CODE_SIGNIN_URL = '';
