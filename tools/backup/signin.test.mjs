// Tests the email-code sign-in part of Code.gs in Node with fake Apps Script services.
//   node signin.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(here, 'Code.gs'), 'utf8');
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = { project_id: 'bam-accounts-app', client_email: 'firebase-adminsdk@bam-accounts-app.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
const S = v => ({ stringValue: v });

function sandbox({ users = {}, invites = {}, authUsers = {} } = {}) {
  const mails = [], calls = [];
  let clock = Date.now();
  const cache = new Map();
  const props = new Map([['SIGNIN_SERVICE_ACCOUNT', JSON.stringify(SA)], ['CODE_SALT', 'salt']]);
  const DOCS = 'https://firestore.googleapis.com/v1/projects/bam-accounts-app/databases/(default)/documents';
  const reply = (code, obj) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(obj) });
  const fetch = (url, o) => {
    calls.push(url);
    const body = o.contentType === 'application/json' && o.payload ? JSON.parse(o.payload) : o.payload;
    if (url === DOCS + ':runQuery') {
      const email = body.structuredQuery.where.fieldFilter.value.stringValue;
      return reply(200, Object.entries(users).filter(([, u]) => u.email.stringValue === email).map(([id, f]) => ({ document: { name: DOCS + '/users/' + id, fields: f } })));
    }
    if (url.startsWith(DOCS + '/invites/')) {
      const id = url.slice((DOCS + '/invites/').length);
      return invites[id] ? reply(200, { name: url, fields: invites[id] }) : reply(404, { error: 'nf' });
    }
    if (url === 'https://oauth2.googleapis.com/token') {
      const [h, p, sig] = body.assertion.split('.');
      assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + p), publicKey, Buffer.from(sig, 'base64url')), 'service-account JWT signature');
      return reply(200, { access_token: 'sa-token' });
    }
    if (url.endsWith('/accounts:lookup')) {
      assert.equal(o.headers.Authorization, 'Bearer sa-token');
      const e = body.email[0];
      return reply(200, authUsers[e] ? { users: [{ localId: authUsers[e], email: e }] } : {});
    }
    if (url.endsWith('/accounts')) {
      assert.equal(body.emailVerified, true);
      authUsers[body.email] = 'new-' + body.email;
      return reply(200, { localId: authUsers[body.email] });
    }
    throw new Error('unexpected fetch ' + url);
  };
  const toBytes = v => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v));
  const ctx = {
    console: { error() {} },
    UrlFetchApp: { fetch },
    ScriptApp: { getOAuthToken: () => 'owner-token' },
    MailApp: { sendEmail: m => mails.push(m) },
    CacheService: { getScriptCache: () => ({
      get: k => { const e = cache.get(k); return e && e.until > clock ? e.v : null; },
      put: (k, v, ttl) => { cache.set(k, { v, until: clock + ttl * 1000 }); },
      remove: k => { cache.delete(k); } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => ({ text: s }) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'chetakkumarpradhan@gmail.com' }) },
    Logger: { log() {} },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => [...crypto.createHash(alg).update(s, 'utf8').digest()].map(b => (b > 127 ? b - 256 : b)),
      base64Encode: v => toBytes(v.map ? v.map(b => (b < 0 ? b + 256 : b)) : v).toString('base64'),
      base64EncodeWebSafe: v => toBytes(Array.isArray(v) ? v.map(b => (b < 0 ? b + 256 : b)) : v).toString('base64url'),
      computeRsaSha256Signature: (s, key) => [...crypto.sign('sha256', Buffer.from(s, 'utf8'), key)],
    },
    Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } },
    JSON, Math, String, Number, Object, Array, Error, parseInt, encodeURIComponent,
  };
  vm.createContext(ctx);
  vm.runInContext(SRC + '\n;globalThis.__api = { doPost, setupEmailSignIn };', ctx);
  const post = body => JSON.parse(ctx.__api.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text);
  const lastCode = () => /(\d{6})$/.exec(mails.at(-1).subject)[1];
  return { post, mails, calls, lastCode, authUsers, tick: ms => { clock += ms; }, api: ctx.__api };
}

const member = { email: S('devotee@gmail.com'), role: S('user'), disabled: { booleanValue: false } };
let ok = 0;
const t = (name, fn) => { fn(); ok++; console.log('  \u2713', name); };

t('a member gets a 6-digit code and signs in as their existing account', () => {
  const env = sandbox({ users: { u1: member }, authUsers: { 'devotee@gmail.com': 'google-uid-1' } });
  const r1 = env.post({ action: 'send', email: '  Devotee@Gmail.com ' });
  assert.equal(r1.ok, true);
  assert.equal(env.mails.length, 1);
  assert.equal(env.mails[0].to, 'devotee@gmail.com');
  assert.match(env.lastCode(), /^\d{6}$/);
  const r2 = env.post({ action: 'verify', email: 'devotee@gmail.com', code: env.lastCode() });
  assert.equal(r2.ok, true, r2.error);
  const [h, p, sig] = r2.token.split('.');
  assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + p), publicKey, Buffer.from(sig, 'base64url')), 'custom token signature');
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  assert.equal(claims.uid, 'google-uid-1', 'same uid keeps the same profile and access');
  assert.equal(claims.aud, 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit');
  assert.ok(claims.exp - claims.iat <= 3600);
});

t('a code works only once', () => {
  const env = sandbox({ users: { u1: member }, authUsers: { 'devotee@gmail.com': 'g1' } });
  env.post({ action: 'send', email: 'devotee@gmail.com' });
  const code = env.lastCode();
  assert.equal(env.post({ action: 'verify', email: 'devotee@gmail.com', code }).ok, true);
  assert.match(env.post({ action: 'verify', email: 'devotee@gmail.com', code }).error, /expired/);
});

t('an email without access gets the same answer but no email', () => {
  const env = sandbox({ users: { u1: member } });
  const r = env.post({ action: 'send', email: 'stranger@gmail.com' });
  assert.equal(r.ok, true);
  assert.equal(r.message, sandbox().post({ action: 'send', email: 'devotee@gmail.com' }).message);
  assert.equal(env.mails.length, 0);
});

t('disabled, no-access and expired profiles get no code', () => {
  const env = sandbox({ users: {
    a: { email: S('off@x.com'), role: S('user'), disabled: { booleanValue: true } },
    b: { email: S('none@x.com'), role: S('unassigned') },
    c: { email: S('old@x.com'), role: S('user'), accessUntil: { timestampValue: '2020-01-01T00:00:00Z' } },
  } });
  ['off@x.com', 'none@x.com', 'old@x.com'].forEach(e => env.post({ action: 'send', email: e }));
  assert.equal(env.mails.length, 0);
});

t('an invited person without an account gets a new verified account', () => {
  const env = sandbox({ invites: { 'new@x.com': { email: S('new@x.com'), role: S('user') } } });
  env.post({ action: 'send', email: 'new@x.com' });
  const r = env.post({ action: 'verify', email: 'new@x.com', code: env.lastCode() });
  assert.equal(r.ok, true, r.error);
  assert.equal(env.authUsers['new@x.com'], 'new-new@x.com');
});

t('the Site Admin always gets a code', () => {
  const env = sandbox();
  env.post({ action: 'send', email: 'chetakkumarpradhan@gmail.com' });
  assert.equal(env.mails.length, 1);
});

t('five wrong tries cancel the code', () => {
  const env = sandbox({ users: { u1: member }, authUsers: { 'devotee@gmail.com': 'g1' } });
  env.post({ action: 'send', email: 'devotee@gmail.com' });
  const good = env.lastCode(), bad = good === '000000' ? '111111' : '000000';
  for (let i = 1; i <= 4; i++) assert.match(env.post({ action: 'verify', email: 'devotee@gmail.com', code: bad }).error, new RegExp((5 - i) + ' tr'));
  assert.match(env.post({ action: 'verify', email: 'devotee@gmail.com', code: bad }).error, /Too many wrong tries/);
  assert.match(env.post({ action: 'verify', email: 'devotee@gmail.com', code: good }).error, /expired/, 'even the right code no longer works');
});

t('codes expire after 10 minutes', () => {
  const env = sandbox({ users: { u1: member }, authUsers: { 'devotee@gmail.com': 'g1' } });
  env.post({ action: 'send', email: 'devotee@gmail.com' });
  env.tick(10 * 60 * 1000 + 1);
  assert.match(env.post({ action: 'verify', email: 'devotee@gmail.com', code: env.lastCode() }).error, /expired/);
});

t('at most 5 codes per email per hour', () => {
  const env = sandbox({ users: { u1: member } });
  for (let i = 0; i < 5; i++) assert.equal(env.post({ action: 'send', email: 'devotee@gmail.com' }).ok, true);
  assert.match(env.post({ action: 'send', email: 'devotee@gmail.com' }).error, /Too many codes/);
  assert.equal(env.mails.length, 5);
  env.tick(3600 * 1000 + 1);
  assert.equal(env.post({ action: 'send', email: 'devotee@gmail.com' }).ok, true);
});

t('access removed after the code was sent: no token', () => {
  const users = { u1: { ...member } };
  const env = sandbox({ users, authUsers: { 'devotee@gmail.com': 'g1' } });
  env.post({ action: 'send', email: 'devotee@gmail.com' });
  users.u1.disabled = { booleanValue: true };
  const r = env.post({ action: 'verify', email: 'devotee@gmail.com', code: env.lastCode() });
  assert.equal(r.ok, false); assert.equal(r.token, undefined);
});

t('bad input is refused politely', () => {
  const env = sandbox();
  assert.match(env.post({ action: 'send', email: 'not-an-email' }).error, /valid email/);
  assert.match(env.post({ action: 'verify', email: 'a@b.co', code: '12ab' }).error, /6-digit/);
  assert.equal(env.post('{broken').ok, false);
  assert.equal(env.post({ action: 'other' }).ok, false);
});

t('setup checks the key belongs to this project', () => {
  const env = sandbox();
  env.api.setupEmailSignIn();
  assert.ok(env.calls.some(u => u.endsWith('/accounts:lookup')));
});

console.log(`\n${ok} sign-in tests passed`);
