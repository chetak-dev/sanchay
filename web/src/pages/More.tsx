import { useState } from 'react';
import { logOut } from '../auth';
import {
  addCategory, askOrgRemoval, cancelOrgRemoval, createInvite, createOrg, decideOrgRemoval, deleteInvite, exportBackup, removeMember, renameCategory, renameOrg,
  saveNotifySettings, saveOrgSettings, saveUserAccess, setCategoryRemoved, softDeleteOrg, useAuditLog, useCategories, useInvites, useNotifySettings,
  useOrgRemoval, useOrgRemovals, usePresence, useTenants, useUsers, type AccessInput, type AuditItem, type BackupStatus,
} from '../data';
import { APPROVALS_ON, dayLabel, initials, isExpired, isoDate, managesOrg, money, REMOVE_AFTER_DAYS, timeLabel, type AdminAccess, type AppUser, type Invite, type Org, type Perms, type Role } from '../model';
import { downloadCsv, Empty, Field, friendly, Icon, InstallCard, SheetBar, Skeleton, TypedConfirm, useUI } from '../ui';
import { describePerms, roleName, type Scope } from '../App';
import { HOST_EMAIL } from '../firebase';

/** Account page; for Site Admins it also holds Members & access (one place instead of two). */
export function Account({ user, orgs, s, tab = 'me' }: { user: AppUser; orgs: Org[]; s: Scope | null; tab?: 'me' | 'members' }) {
  const ui = useUI();
  const host = user.role === 'host';
  const setTab = (t: 'me' | 'members') => { location.hash = t === 'members' ? 'members' : 'account'; };
  return (<>
    <div className="prof"><span className="av big">{initials(user.displayName || user.email)}</span>
      <span className="grow"><b className="f17">{user.displayName || user.email}</b><br /><span className="o8 small">{roleName(user)} · {user.email}</span></span></div>
    {host && <div className="wrap mt12"><div className="rng solo">
      <button className={tab === 'me' ? 'on' : ''} onClick={() => setTab('me')}>My account</button>
      <button className={tab === 'members' ? 'on' : ''} onClick={() => setTab('members')}>Members & access</button>
    </div></div>}
    {host && tab === 'members' ? <Members user={user} orgs={orgs} /> : <div className="wrap mt12">
      <div className="card">
        <button className="rec" onClick={() => ui.open(<OrgsSheet user={user} orgs={orgs} />)}><span className="ico soft"><Icon n="building" s={20} /></span>
          <span className="grow"><span className="t">Organizations</span><span className="s">{orgs.length} organization{orgs.length === 1 ? '' : 's'}{host ? ' · add, rename or remove' : ''}</span></span><Icon n="right" s={18} /></button>
        {s && s.manages && <button className="rec" onClick={() => ui.open(<CategoriesSheet org={s.org} user={user} orgs={orgs} onBack={ui.close} />)}><span className="ico soft"><Icon n="tag" s={20} /></span>
          <span className="grow"><span className="t">Categories</span><span className="s">{(() => { const n = s.cats.filter(c => !c.deleted).length;
            return n ? `${n} in ${s.org.name} · add, rename or remove` : `None yet in ${s.org.name} · add some so entries can be grouped`; })()}</span></span><Icon n="right" s={18} /></button>}
        {s && <div className="rec static"><span className="ico soft"><Icon n="person" s={20} /></span>
          <span className="grow"><span className="t">Your access in {s.org.name}</span><span className="s">{s.manages ? 'You manage this organization' : s.admin ? 'View only' : describePerms(s.perms)}</span></span></div>}
      </div>
      {host && <BackupCard auto={s?.backup ?? null} />}
      {host && <NotifyCard />}
      <InstallCard inline />
      <AboutCard user={user} s={s} />
      <div className="card">
        <button className="rec" onClick={() => void confirmSignOut(ui)}><span className="ico soft red"><Icon n="logout" s={20} /></span><span className="grow t">Sign out</span></button>
      </div>
    </div>}
  </>);
}

const VERSION = String(import.meta.env.VITE_APP_VERSION ?? 'dev');
const BUILT = String(import.meta.env.VITE_APP_BUILT ?? '');

/** Version, and a pre-filled email to report a problem (no personal data beyond role and screen). */
function AboutCard({ user, s }: { user: AppUser; s: Scope | null }) {
  const body = [
    'Hare Krishna,', '', 'What happened:', '', 'What I expected:', '', '---',
    `App: Sanchay ${VERSION}${BUILT ? ` (${BUILT})` : ''}`,
    `Role: ${roleName(user)}`, `Organization: ${s?.org.name ?? '-'}`,
    `Screen: ${location.hash.replace('#', '') || 'home'}`,
    `Device: ${navigator.userAgent}`, `Time: ${new Date().toString()}`,
  ].join('\n');
  const mail = `mailto:${HOST_EMAIL}?subject=${encodeURIComponent(`Sanchay problem report (${VERSION})`)}&body=${encodeURIComponent(body)}`;
  return (<div className="card">
    <a className="rec" href={mail}><span className="ico soft"><Icon n="mail" s={20} /></span>
      <span className="grow"><span className="t">Report a problem</span><span className="s">Opens an email to the Site Admin with the app details filled in</span></span><Icon n="right" s={18} /></a>
    <div className="rec static"><span className="ico soft"><Icon n="note" s={20} /></span>
      <span className="grow"><span className="t">Sanchay version {VERSION}</span><span className="s">{BUILT ? `Updated ${BUILT} · ` : ''}same data on the website and the Android app</span></span></div>
  </div>);
}

export async function confirmSignOut(ui: ReturnType<typeof useUI>) {
  if (await ui.confirm({ title: 'Sign out?', tone: 'r', action: 'Sign out', message: 'You will need your Google account to sign in again on this device.' })) await logOut();
}

function BackupCard({ auto }: { auto: BackupStatus | null }) {
  const ui = useUI();
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(() => localStorage.getItem('lastBackup'));
  const run = async () => {
    setBusy(true);
    try {
      const r = await exportBackup();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(r.blob); a.download = `Sanchay backup ${isoDate(new Date())}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      const now = new Date().toISOString();
      localStorage.setItem('lastBackup', now); setLast(now);
      ui.toast(`Backup saved · ${r.orgs} organizations, ${r.records} records`);
    } catch (e) { ui.toast(friendly(e)); } finally { setBusy(false); }
  };
  const state = !auto ? null : !auto.at ? 'off' : !auto.ok ? 'fail' : 'ok';
  return (<div className="card">
    <div className="card-h"><h2>Backup</h2></div>
    <div className="card-b">
      {state && <div className={`bstat ${state}`}><Icon n={state === 'ok' ? 'check' : 'alert'} s={18} />
        <span className="grow"><b>{state === 'ok' ? 'Automatic daily backup is on' : state === 'fail' ? 'Last automatic backup failed' : 'Automatic backup not set up yet'}</b>
          <small>{state === 'ok' ? `Last: ${dayLabel(auto!.at!)}, ${timeLabel(auto!.at!)} · ${auto!.count} records · Google Drive › Sanchay Backups`
            : state === 'fail' ? `${dayLabel(auto!.at!)}: ${auto!.error || 'see the email sent to the Site Admin'}`
            : 'Runs every night at 2 AM once the backup script is installed.'}</small></span></div>}
      {auto?.sheetUrl && <a className="btn g wide mb10" href={auto.sheetUrl} target="_blank" rel="noopener noreferrer"><Icon n="file" s={18} />Open readable copy (Google Sheets)</a>}
      {auto?.sheetUrl && <p className="faint small">Summary, members, and every organization's cashbook, rent and devotees as plain tables — usable even if the app is down.
        An Excel file{auto.xlsx ? ` (${auto.xlsx})` : ''} is saved in the backup folder every night.</p>}
      {auto?.sheetError && <div className="bstat fail"><Icon n="alert" s={18} /><span className="grow"><b>Excel copy failed last night</b><small>The data backup is fine. {auto.sheetError}</small></span></div>}
      {auto?.folderUrl && <a className="btn b wide mb10" href={auto.folderUrl} target="_blank" rel="noopener noreferrer"><Icon n="folder" s={18} />Open backup folder</a>}
      {auto?.folderUrl && <p className="faint small">Opens Google Drive › Sanchay Backups. Sign in as chetakkumarpradhan@gmail.com to see the files.</p>}
      <p className="muted small">You can also download a copy now — for example before a big change.{last ? ` Last download on this device: ${dayLabel(new Date(last))}.` : ''}</p>
      <button className="btn o wide" disabled={busy} onClick={run}><Icon n="dl" s={18} />{busy ? 'Preparing backup…' : 'Download full backup'}</button>
    </div>
  </div>);
}

export function OrgsSheet({ user, orgs }: { user: AppUser; orgs: Org[] }) {
  const ui = useUI();
  const host = user.role === 'host';
  const [name, setName] = useState('');
  const [cats, setCats] = useState<string[]>([]);
  const [catText, setCatText] = useState('');
  const [rentOn, setRentOn] = useState<boolean | null>(null);
  const addCat = (c: string) => {
    const v = c.trim();
    if (v && !cats.some(x => x.toLowerCase() === v.toLowerCase())) setCats([...cats, v]);
    setCatText('');
  };
  const create = async () => {
    if (!cats.length) { ui.toast('Add at least one expense category'); return; }
    if (rentOn === null) { ui.toast('Choose whether it collects rent from devotees'); return; }
    if (!await ui.confirm({ title: `Create ${name.trim()}?`, action: 'Create',
      message: <>A new organization with its own cashbook and reports. Categories: <b>{cats.join(', ')}</b>. More can be added later.
        <div className="mt8">Rent collection from devotees: <b>{rentOn ? 'Yes' : 'No'}</b>. This can be changed later in <Icon n="gear" s={12} /> Settings.</div></> })) return;
    if (await ui.run(() => createOrg(name, user.uid, cats, rentOn), `${name.trim()} created`)) { setName(''); setCats([]); setRentOn(null); }
  };
  return (<>
    <SheetBar title="Organizations" onClose={ui.close} />
    <div className="sh-body">
      {orgs.map(o => <OrgRow key={o.id} o={o} user={user} orgs={orgs} />)}
      {managesAny(user, orgs) && <div className="faint small mt8 orglegend">
        <span><Icon n="tag" s={13} /> Categories</span><span><Icon n="gear" s={13} /> Settings</span><span><Icon n="edit" s={13} /> Rename</span><span><Icon n="trash" s={13} /> Remove</span></div>}
      {host && <>
        <div className="lbl mt16">Add a new organization</div>
        <div className="fld"><label>Name</label><input value={name} onChange={e => setName(e.target.value)} maxLength={80} /></div>
        <div className="lbl">Expense categories <span className="red">*</span></div>
        {cats.length > 0 && <div className="sugg catpick">{cats.map(c => <button key={c} className="on" onClick={() => setCats(cats.filter(x => x !== c))} aria-label={`Remove ${c}`}>{c} ×</button>)}</div>}
        <div className="row gap8"><div className="fld grow nomb"><label>Category name</label><input value={catText} maxLength={60} placeholder="e.g. Grocery"
          onChange={e => setCatText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addCat(catText); }} /></div>
          <button className="btn o" disabled={!catText.trim()} onClick={() => addCat(catText)}>Add</button></div>
        <div className="faint small mt8 mb10">At least one is needed; every entry must have a category. More can be added later from <Icon n="tag" s={12} /> Categories.</div>
        <div className="lbl">Rent collection from devotees <span className="red">*</span></div>
        <div className="rng solo mb10" role="radiogroup" aria-label="Rent collection">
          <button role="radio" aria-checked={rentOn === true} className={rentOn === true ? 'on' : ''} onClick={() => setRentOn(true)}>Yes, collects rent</button>
          <button role="radio" aria-checked={rentOn === false} className={rentOn === false ? 'on' : ''} onClick={() => setRentOn(false)}>No rent</button></div>
        <div className="faint small mb10">With rent on, the organization gets the Rent tab for devotees, dues, reminders and receipts. Can be changed later.</div>
        <button className="btn b wide" disabled={!name.trim() || !cats.length || rentOn === null} onClick={() => void create()}><Icon n="plus" s={16} />Create organization</button>
      </>}
    </div>
  </>);
}
const managesAny = (u: AppUser, orgs: Org[]) => orgs.some(o => managesOrg(u, o.id));

/** One organization with icon actions. Removing is direct for the Site Admin; an Org Admin can only ask for it. */
function OrgRow({ o, user, orgs }: { o: Org; user: AppUser; orgs: Org[] }) {
  const ui = useUI();
  const host = user.role === 'host';
  const manage = managesOrg(user, o.id);
  const removal = useOrgRemoval(manage ? o.id : null).data;
  const asked = removal?.status === 'pending';
  const who = { uid: user.uid, name: user.displayName || user.email };
  const rename = async () => {
    if (!await ui.confirm({ title: `Rename ${o.name}?`, action: 'Continue',
      message: 'Everyone who uses this organization will see the new name on every screen and report. Entries are not affected.' })) return;
    ui.open(<RenameSheet org={o} user={user} orgs={orgs} />);
  };
  const remove = () => host
    ? ui.open(<TypedConfirm title={`Remove ${o.name}?`} name={o.name} action="Remove"
      message={<span>It disappears for everyone, but nothing is erased — entries, devotees and payments are kept and can be recovered.</span>}
      onConfirm={async () => {
        if (await ui.run(() => removal && asked ? decideOrgRemoval(removal, true, who) : softDeleteOrg(o.id), `${o.name} removed`)) ui.close();
      }} />)
    : ui.open(<AskRemovalSheet org={o} user={user} orgs={orgs} />);
  return (<div className="opt flat orgrow">
    <span className="av">{initials(o.name)}</span>
    <span className="grow"><b className="opt-t">{o.name}</b>
      {asked && <span className="warn-t small">Removal requested by {removal!.byName}{host ? '' : ' \u2014 waiting for the Site Admin'}</span>}</span>
    {manage && <span className="iconacts">
      <button onClick={() => ui.open(<CategoriesSheet org={o} user={user} orgs={orgs} />)} aria-label={`Categories of ${o.name}`} title="Categories"><Icon n="tag" s={18} /></button>
      <button onClick={() => ui.open(<OrgSettingsSheet org={o} user={user} orgs={orgs} />)} aria-label={`Settings of ${o.name}`} title="Settings"><Icon n="gear" s={18} /></button>
      <button onClick={() => void rename()} aria-label={`Rename ${o.name}`} title="Rename"><Icon n="edit" s={18} /></button>
      {(host || !asked) && <button className="red" onClick={remove} aria-label={`Remove ${o.name}`} title={host ? 'Remove' : 'Ask the Site Admin to remove'}><Icon n="trash" s={18} /></button>}
      {!host && asked && removal!.by === user.uid && <button onClick={async () => {
        if (await ui.confirm({ title: 'Cancel your removal request?', action: 'Cancel request', message: `${o.name} stays as it is.` }))
          await ui.run(() => cancelOrgRemoval(o.id, who), 'Request cancelled');
      }} aria-label="Cancel removal request" title="Cancel removal request"><Icon n="x" s={18} /></button>}
    </span>}
  </div>);
}

function AskRemovalSheet({ org, user, orgs }: { org: Org; user: AppUser; orgs: Org[] }) {
  const ui = useUI();
  const [reason, setReason] = useState('');
  const back = () => ui.open(<OrgsSheet user={user} orgs={orgs} />);
  return (<>
    <SheetBar title={`Remove ${org.name}?`} onClose={back} />
    <div className="sh-body">
      <div className="note"><Icon n="lock" s={16} /><span>Only the Site Admin can remove an organization. Your request is sent to them to approve or reject. Nothing is erased either way.</span></div>
      <Field label="Why should it be removed?"><input value={reason} onChange={e => setReason(e.target.value)} maxLength={200} autoFocus placeholder="e.g. Merged into another account" /></Field>
    </div>
    <div className="sh-acts"><button className="btn o" onClick={back}>Cancel</button>
      <button className="btn r" disabled={reason.trim().length < 5} onClick={async () => {
        if (await ui.run(() => askOrgRemoval(org, reason, { uid: user.uid, name: user.displayName || user.email }), 'Sent to the Site Admin')) back();
      }}>Send request</button></div>
  </>);
}

export const openRemovals = (ui: ReturnType<typeof useUI>, s: Scope) => ui.open(<RemovalsSheet s={s} />);

/** Site Admin: organization removals asked by Org Admins. */
function RemovalsSheet({ s }: { s: Scope }) {
  const ui = useUI();
  const live = useOrgRemovals(true);
  const who = { uid: s.user.uid, name: s.user.displayName || s.user.email };
  const list = live.data ?? [];
  return (<>
    <SheetBar title="Removal requests" onClose={ui.close} />
    <div className="sh-body">
      {!live.data ? <div className="muted">Hare Krishna, please wait…</div> : !list.length ? <div className="muted">Nothing is waiting.</div> : list.map(r => (
        <div key={r.orgId} className="boxed pad mb10">
          <b className="f15">Remove {r.orgName}?</b>
          <div className="faint small mb10">Asked by {r.byName} · {dayLabel(r.at)}{r.reason ? ` · \u201c${r.reason}\u201d` : ''}</div>
          <div className="row gap8">
            <button className="btn o sm" onClick={async () => {
              if (await ui.confirm({ title: `Keep ${r.orgName}?`, action: 'Reject request', message: `${r.byName}'s request is rejected; nothing changes.` }))
                await ui.run(() => decideOrgRemoval(r, false, who), 'Request rejected');
            }}>Keep it</button>
            <button className="btn r sm" onClick={() => ui.open(<TypedConfirm title={`Remove ${r.orgName}?`} name={r.orgName} action="Remove"
              message={<span>It disappears for everyone, but nothing is erased and it can be recovered from the backup.</span>}
              onConfirm={async () => { if (await ui.run(() => decideOrgRemoval(r, true, who), `${r.orgName} removed`)) ui.open(<RemovalsSheet s={s} />); }} />)}>Remove</button>
          </div>
        </div>))}
    </div>
  </>);
}

/** Categories for one organization; a new one can be added to several organizations at once. */
export function CategoriesSheet({ org, user, orgs, onBack }: { org: Org; user: AppUser; orgs: Org[]; onBack?: () => void }) {
  const ui = useUI();
  const live = useCategories(org.id);
  const [name, setName] = useState('');
  const [also, setAlso] = useState<string[]>([]);
  const [showRemoved, setShowRemoved] = useState(false);
  const [edit, setEdit] = useState<{ id: string; old: string; text: string } | null>(null);
  const mine = orgs.filter(o => o.id !== org.id && managesOrg(user, o.id));
  const who = { uid: user.uid, name: user.displayName || user.email };
  const back = onBack ?? (() => ui.open(<OrgsSheet user={user} orgs={orgs} />));
  const cats = live.data ?? [];
  const active = cats.filter(c => !c.deleted), removed = cats.filter(c => c.deleted);
  const dup = active.some(c => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const add = async () => {
    const targets = [org.id, ...also];
    const names = targets.map(id => orgs.find(o => o.id === id)?.name).filter(Boolean).join(', ');
    if (!await ui.confirm({ title: `Add category "${name.trim()}"?`, action: 'Add', message: <>It will be added to: <b>{names}</b>.</> })) return;
    if (await ui.run(() => addCategory(targets, name, who), `Added to ${targets.length} organization${targets.length > 1 ? 's' : ''}`)) { setName(''); setAlso([]); }
  };
  const rename = async () => {
    if (!edit) return;
    const next = edit.text.trim();
    if (!next || next === edit.old) { setEdit(null); return; }
    if (!await ui.confirm({ title: 'Rename category?', action: 'Rename', message: <>{edit.old} → <b>{next}</b>. Entries already in this category show the new name.</> })) return;
    if (await ui.run(() => renameCategory(org.id, edit.id, next), 'Category renamed')) setEdit(null);
  };
  return (<>
    <SheetBar title="Categories" sub={org.name} onClose={back} />
    <div className="sh-body">
      <div className="faint small mb10">When categories exist, everyone must pick one for each new entry. Removing a category keeps it on older entries.</div>
      {!live.data ? <div className="muted">Hare Krishna, please wait…</div> : !active.length ? <div className="note">No categories yet. Add the first one below.</div>
        : active.map(c => edit?.id === c.id ? <div key={c.id} className="opt flat">
          <div className="fld grow nomb"><label>Rename</label><input value={edit.text} maxLength={60} autoFocus onChange={e => setEdit({ ...edit, text: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter') void rename(); if (e.key === 'Escape') setEdit(null); }} /></div>
          <span className="iconacts"><button onClick={() => void rename()} aria-label="Save name" title="Save"><Icon n="check" s={18} /></button>
            <button onClick={() => setEdit(null)} aria-label="Cancel" title="Cancel"><Icon n="x" s={18} /></button></span></div>
        : <div key={c.id} className="opt flat"><span className="ico soft sm"><Icon n="tag" s={16} /></span><b className="grow opt-t">{c.name}</b>
          <span className="iconacts">
            <button onClick={() => setEdit({ id: c.id, old: c.name, text: c.name })} aria-label={`Rename ${c.name}`} title="Rename"><Icon n="edit" s={18} /></button>
            <button className="red" onClick={async () => {
              if (await ui.confirm({ title: `Remove "${c.name}"?`, tone: 'r', action: 'Remove', message: 'It can no longer be chosen for new entries. Older entries keep it, and you can bring it back later.' }))
                await ui.run(() => setCategoryRemoved(org.id, c.id, true), 'Category removed');
            }} aria-label={`Remove ${c.name}`} title="Remove"><Icon n="trash" s={18} /></button>
          </span></div>)}
      <div className="lbl mt16">Add a category</div>
      <div className="fld"><label>Name</label><input value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder="e.g. Grocery" /></div>
      {dup && <div className="red small mb10">{org.name} already has this category.</div>}
      {mine.length > 0 && <>
        <div className="lbl">Also add to</div>
        <div className="row gap8 wrapflex mb10">
          <button className="mini" onClick={() => setAlso(also.length === mine.length ? [] : mine.map(o => o.id))}>{also.length === mine.length ? 'None' : 'All my organizations'}</button>
        </div>
        {mine.map(o => <label key={o.id} className="checkrow"><input type="checkbox" checked={also.includes(o.id)}
          onChange={() => setAlso(l => l.includes(o.id) ? l.filter(x => x !== o.id) : [...l, o.id])} />{o.name}</label>)}
      </>}
      <button className="btn b wide mt8" disabled={!name.trim() || dup} onClick={() => void add()}><Icon n="plus" s={16} />Add{also.length ? ` to ${also.length + 1} organizations` : ''}</button>
      {removed.length > 0 && <>
        <button className="link-btn mt16" onClick={() => setShowRemoved(v => !v)}>{showRemoved ? 'Hide' : 'Show'} removed ({removed.length})</button>
        {showRemoved && removed.map(c => <div key={c.id} className="opt flat"><b className="grow opt-t faint">{c.name}</b>
          <button className="btn o sm" onClick={async () => { await ui.run(() => setCategoryRemoved(org.id, c.id, false), 'Category restored'); }}>Restore</button></div>)}
      </>}
    </div>
  </>);
}

/** Rent collection on/off, approval limit for members' entries, and (Site Admin) the two-person check. */
export function OrgSettingsSheet({ org, user, orgs, onBack }: { org: Org; user: AppUser; orgs: Org[]; onBack?: () => void }) {
  const ui = useUI();
  const host = user.role === 'host';
  const users = useUsers(host);
  const tenants = useTenants(org.id);
  const [limit, setLimit] = useState(org.approvalLimit ? String(org.approvalLimit) : '');
  const [two, setTwo] = useState(org.twoPerson);
  const [rentOn, setRentOn] = useState(org.rentOn);
  // Devotees still on the lists (active or left but not yet removed) keep rent switched on.
  const listed = (tenants.data ?? []).filter(t => !t.removed && !t.deleted);
  const active = listed.filter(t => t.active).length, past = listed.length - active;
  const canTurnOff = !!tenants.data && !listed.length;
  const managers = (users.data ?? []).filter(u => !u.disabled && !isExpired(u) && managesOrg(u, org.id)).length;
  const back = onBack ?? (() => ui.open(<OrgsSheet user={user} orgs={orgs} />));
  const save = async () => {
    const v = limit.trim() ? parseFloat(limit) : 0;
    if (!(v >= 0)) { ui.toast('Enter a valid amount'); return; }
    if (two && !org.twoPerson && managers < 2) { ui.toast('Two people must manage this organization first.'); return; }
    if (!rentOn && org.rentOn && !canTurnOff) { ui.toast('Remove all devotees first.'); return; }
    if (!await ui.confirm({ title: `Save settings for ${org.name}?`, action: 'Save',
      message: <>{rentOn !== org.rentOn && <div>{rentOn ? 'Rent collection turns on: the Rent tab appears for devotees, dues and receipts.' : 'Rent collection turns off: the Rent tab and rent cards are hidden. Past rent payments stay in the reports and backups.'}</div>}
        {APPROVALS_ON && (v ? <>Members' entries above <b>{money(v)}</b> will wait for a manager's approval.</> : 'Members’ entries never need approval.')}
        {host && <div className="mt8">{two ? 'Closing or reopening a month and restoring a devotee will need a second manager to confirm.' : 'One manager can close/reopen months and restore devotees.'}</div>}</> })) return;
    const limitPart = APPROVALS_ON ? { approvalLimit: v } : {};
    const rentPart = rentOn !== org.rentOn ? { rentOn } : {};
    if (await ui.run(() => saveOrgSettings(org.id, host ? { ...limitPart, ...rentPart, twoPerson: two } : { ...limitPart, ...rentPart }), 'Settings saved')) back();
  };
  return (<>
    <SheetBar title="Organization settings" sub={org.name} onClose={back} />
    <div className="sh-body">
      <div className="lbl">Rent collection from devotees</div>
      <div className="rng solo mb8" role="radiogroup" aria-label="Rent collection">
        <button role="radio" aria-checked={rentOn} className={rentOn ? 'on' : ''} onClick={() => setRentOn(true)}>On</button>
        <button role="radio" aria-checked={!rentOn} className={!rentOn ? 'on' : ''} disabled={org.rentOn && !canTurnOff} onClick={() => setRentOn(false)}>Off</button></div>
      {org.rentOn && !tenants.data && <div className="faint small mb16">Checking devotees…</div>}
      {org.rentOn && tenants.data && !canTurnOff && <div className="note mb16"><Icon n="lock" s={16} /><span>Rent can be turned off only when no devotees are left.
        {active > 0 && <> Offboard the <b>{active} active devotee{active > 1 ? 's' : ''}</b> first.</>}
        {' '}Then remove {active > 0 ? 'every' : <>the <b>{past} past devotee{past > 1 ? 's' : ''}</b></>} from Rent → Past devotees (possible {REMOVE_AFTER_DAYS} days after they left).</span></div>}
      {(!org.rentOn || canTurnOff) && <div className="faint small mb16">{rentOn ? 'The Rent tab, rent card on Home and rent reports are shown.' : 'No Rent tab, rent card or rent reports for this organization.'}</div>}
      {APPROVALS_ON && <>
      <div className="lbl">Approval for large entries</div>
      <div className="fld big"><label>Members' entries above</label><span className="rs">₹</span>
        <input inputMode="numeric" placeholder="0 = no approval" value={limit} onChange={e => setLimit(e.target.value.replace(/\D/g, ''))} /></div>
      <div className="faint small mb16">Entries above this amount by members wait in the Cashbook under “Awaiting approval” and don't count until a manager approves. Managers' own entries never wait.</div>
      </>}
      {host && <>
        <div className="lbl">Two-person check</div>
        <label className="checkrow"><input type="checkbox" checked={two} onChange={e => setTwo(e.target.checked)} />Closing/reopening a month and restoring a devotee need a second manager</label>
        <div className="faint small">{users.data ? `${managers} ${managers === 1 ? 'person manages' : 'people manage'} this organization` : 'Checking managers…'}
          {managers < 2 && users.data ? ' — add an Org Admin (edit) for it before switching this on.' : '.'} Only the Site Admin can change this.</div>
      </>}
    </div>
    <div className="sh-acts one"><button className="btn b" onClick={save}>Save</button></div>
  </>);
}

/** Who receives the monthly summary email (sent by the Google Apps Script on the 1st). */
function NotifyCard() {
  const ui = useUI();
  const live = useNotifySettings(true);
  const [text, setText] = useState<string | null>(null);
  const [on, setOn] = useState<boolean | null>(null);
  if (!live.data && !live.error) return null;
  const value = text ?? (live.data?.emails ?? []).join(', ');
  const enabled = on ?? live.data?.monthly ?? false;
  const emails = value.split(/[\s,;]+/).map(e => e.trim().toLowerCase()).filter(Boolean);
  const bad = emails.filter(e => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e));
  const dirty = text !== null || on !== null;
  return (<div className="card">
    <div className="card-h"><h2>Monthly summary email</h2></div>
    <div className="card-b">
      <p className="muted small">On the 1st of every month, trustees get an email with each organization's cash in and out, closing balance, rent collected and who has not paid.</p>
      <label className="checkrow"><input type="checkbox" checked={enabled} onChange={e => setOn(e.target.checked)} />Send the monthly summary</label>
      <div className="fld"><label>Send to (emails, separated by commas)</label><input value={value} onChange={e => setText(e.target.value)} placeholder="trustee1@gmail.com, trustee2@gmail.com" /></div>
      {bad.length > 0 && <div className="red small mb10">Check: {bad.join(', ')}</div>}
      <button className="btn o wide" disabled={!dirty || bad.length > 0 || (enabled && !emails.length)} onClick={async () => {
        if (await ui.run(() => saveNotifySettings({ emails, monthly: enabled }), 'Email settings saved')) { setText(null); setOn(null); }
      }}>Save</button>
      <div className="faint small mt8">Sent from the backup script on chetakkumarpradhan@gmail.com — it must be installed for emails to go out.</div>
    </div>
  </div>);
}

function RenameSheet({ org, user, orgs }: { org: Org; user: AppUser; orgs: Org[] }) {
  const ui = useUI();
  const [name, setName] = useState(org.name);
  return (<>
    <SheetBar title="Rename organization" onClose={() => ui.open(<OrgsSheet user={user} orgs={orgs} />)} />
    <div className="sh-body"><Field label="Name"><input value={name} onChange={e => setName(e.target.value)} autoFocus maxLength={80} /></Field></div>
    <div className="sh-acts one"><button className="btn b" disabled={!name.trim() || name.trim() === org.name} onClick={async () => {
      if (!await ui.confirm({ title: 'Rename organization?', action: 'Rename', message: <>{org.name} → <b>{name.trim()}</b> for everyone who uses it.</> })) return;
      if (await ui.run(() => renameOrg(org.id, name), 'Renamed')) ui.close();
    }}>Save</button></div>
  </>);
}

/* ---------- Members (Site Admin only) ---------- */
type Person = { key: string; name: string; email: string; role: Role; adminAccess: AdminAccess | null; adminOrgIds: string[];
  orgAccess: Record<string, Perms>; disabled: boolean; invited: boolean; accessUntil: Date | null; user?: AppUser; invite?: Invite };
type Level = 'site' | 'manage' | 'view' | 'member' | 'none';
interface Access { level: Level; perms: Perms | null }

/** What a person can actually do in one organization (mirrors firestore.rules). */
function accessIn(p: Person, orgId: string): Access {
  if (p.disabled || isExpired(p)) return { level: 'none', perms: null };
  if (p.role === 'host') return { level: 'site', perms: null };
  if (p.role === 'admin' && p.adminAccess === 'audit') return { level: p.adminOrgIds.includes(orgId) ? 'view' : 'none', perms: null };
  if (p.role === 'admin') return { level: p.adminAccess === 'edit' && p.adminOrgIds.includes(orgId) ? 'manage' : 'view', perms: null };
  if (p.role === 'user' && p.orgAccess[orgId]) return { level: 'member', perms: p.orgAccess[orgId] };
  return { level: 'none', perms: null };
}
const accessText = (a: Access) => a.level === 'site' ? 'Full control' : a.level === 'manage' ? 'Manage' : a.level === 'view' ? 'View only'
  : a.level === 'member' ? ['View', a.perms!.create && 'Add', a.perms!.update && 'Edit', a.perms!.delete && 'Delete'].filter(Boolean).join(' · ') : 'No access';
const roleBadge = (p: Person) => p.role === 'host' ? ['Site Admin', 'site'] : p.role === 'admin'
  ? p.adminAccess === 'audit' ? ['Auditor', 'view'] : [p.adminAccess === 'edit' ? 'Org Admin · edit' : 'Org Admin · view', p.adminAccess === 'edit' ? 'manage' : 'view']
  : p.role === 'user' ? ['Member', 'member'] : ['No access', 'none'];
const lastSeen = (d?: Date) => {
  if (!d) return 'Not seen yet';
  const days = Math.floor((Date.now() - d.getTime()) / 864e5);
  return days <= 0 ? 'Active today' : days === 1 ? 'Active yesterday' : `Last active ${days} days ago`;
};
/** One-line summary of an access setting, for the access history. */
const describeAccess = (p: Person, orgs: Org[]) => `${roleBadge(p)[0]}: ` + (orgs.map(o => ({ o, a: accessIn(p, o.id) })).filter(x => x.a.level !== 'none')
  .map(x => `${x.o.name} (${accessText(x.a)})`).join(', ') || 'no organizations') + (p.accessUntil ? ` · until ${dayLabel(p.accessUntil)}` : '');

const LEGEND: [Level, string, string][] = [
  ['site', 'Full control', 'Site Admin: everything in every organization, plus members and backups'],
  ['manage', 'Manage', 'Add, edit and delete entries, rent and devotees; close months; reports'],
  ['view', 'View only', 'Org Admin (view) sees every organization; Auditor sees only the chosen ones. Cannot change anything'],
  ['member', 'View · Add · Edit · Delete', 'Member: sees the cashbook; can only do the ticked actions'],
];

export function Members({ user, orgs }: { user: AppUser; orgs: Org[] }) {
  const users = useUsers(true), invites = useInvites(true), presence = usePresence(true), audit = useAuditLog(true);
  if (!users.data || !invites.data) return <div className="wrap mt12"><Skeleton kind="list" /></div>;
  return <MembersView user={user} orgs={orgs} users={users.data} invites={invites.data} presence={presence.data ?? {}} audit={audit.data ?? []} />;
}

export function MembersView({ user, orgs, users, invites, presence, audit }: {
  user: AppUser; orgs: Org[]; users: AppUser[]; invites: Invite[]; presence: Record<string, Date>; audit: AuditItem[];
}) {
  const ui = useUI();
  const me = { uid: user.uid, name: user.displayName || user.email };
  const [view, setView] = useState<'people' | 'orgs' | 'table' | 'changes'>('people');
  const [filter, setFilter] = useState<'all' | 'admins' | 'members' | 'invited' | 'off'>('all');
  const [q, setQ] = useState('');

  const people: Person[] = [
    ...users.map(u => ({ key: u.uid, name: u.displayName || u.email, email: u.email, role: u.role, adminAccess: u.adminAccess,
      adminOrgIds: u.adminOrgIds, orgAccess: u.orgAccess, disabled: u.disabled, invited: false, accessUntil: u.accessUntil, user: u })),
    ...invites.filter(i => i.status === 'pending').map(i => ({ key: `inv:${i.id}`, name: i.email, email: i.email, role: i.role,
      adminAccess: i.adminAccess, adminOrgIds: i.adminOrgIds, orgAccess: i.orgAccess, disabled: false, invited: true, accessUntil: i.accessUntil, invite: i })),
  ];
  const off = (p: Person) => p.disabled || p.role === 'unassigned' || isExpired(p);
  const rank = (p: Person) => p.role === 'host' ? 0 : p.role === 'admin' ? (p.adminAccess === 'edit' ? 1 : 2) : p.role === 'user' ? 3 : 4;
  people.sort((a, b) => Number(a.invited) - Number(b.invited) || rank(a) - rank(b) || a.name.localeCompare(b.name));
  const needle = q.trim().toLowerCase();
  const shown = people.filter(p => (!needle || p.name.toLowerCase().includes(needle) || p.email.toLowerCase().includes(needle))
    && (filter === 'all' || (filter === 'admins' ? (p.role === 'admin' || p.role === 'host') && !p.invited
      : filter === 'members' ? p.role === 'user' && !p.invited : filter === 'invited' ? p.invited : off(p))));
  const count = (f: (p: Person) => boolean) => people.filter(f).length;

  const openPerson = (p: Person) => {
    if (p.invite) return void (async () => {
      if (await ui.confirm({ title: 'Cancel this invite?', tone: 'r', action: 'Remove invite', message: <><b>{p.email}</b> will not get access when they sign in. Add them again to change what they get.</> }))
        await ui.run(() => deleteInvite(p.invite!.id, me), 'Invite removed');
    })();
    if (p.user && p.user.uid !== user.uid) {
      if (p.email.toLowerCase() === HOST_EMAIL && user.email.toLowerCase() !== HOST_EMAIL) { ui.toast('Only the original Site Admin can change this account.'); return; }
      ui.open(<AccessSheet orgs={orgs} me={user} target={p.user} />);
    }
  };
  const csv = () => downloadCsv(`Sanchay access ${isoDate(new Date())}.csv`, [
    ['Name', 'Email', 'Role', 'Status', 'Last active', 'Access ends', ...orgs.map(o => o.name)],
    ...people.map(p => [p.name, p.email, roleBadge(p)[0], p.invited ? 'Invited' : p.disabled ? 'Disabled' : isExpired(p) ? 'Expired' : 'Active',
      p.user && presence[p.user.uid] ? dayLabel(presence[p.user.uid]) : '', p.accessUntil ? dayLabel(p.accessUntil) : '', ...orgs.map(o => accessText(accessIn(p, o.id)))]),
  ]);
  const chips = (p: Person) => {
    if (p.role === 'host') return <span className="acc site">All organizations · Full control</span>;
    if (p.disabled) return <span className="acc none">Account disabled · no access</span>;
    if (isExpired(p)) return <span className="acc none">Access ended {dayLabel(p.accessUntil!)}</span>;
    if (p.role === 'admin' && p.adminAccess === 'view') return <span className="acc view">All organizations · View only</span>;
    const list = orgs.map(o => ({ o, a: accessIn(p, o.id) })).filter(x => x.a.level !== 'none');
    if (!list.length) return <span className="acc none">No organizations</span>;
    return list.map(({ o, a }) => <span key={o.id} className={`acc ${a.level}`}><b>{o.name}</b> · {accessText(a)}</span>);
  };
  const badge = (p: Person) => { const [t, c] = roleBadge(p); return <span className={`rbadge ${c}`}>{t}</span>; };
  const meta = (p: Person) => {
    const seen = p.user ? presence[p.user.uid] : undefined;
    const idle = !p.invited && p.role !== 'host' && (!seen || Date.now() - seen.getTime() > 30 * 864e5);
    return <span className="pmeta">{!p.invited && <span className={idle ? 'warn-t' : ''}>{lastSeen(seen)}</span>}
      {p.accessUntil && !isExpired(p) && <span className="warn-t">Access ends {dayLabel(p.accessUntil)}</span>}</span>;
  };

  return (<div className="wrap">
    <div className="row between mt12 mb10">
      <span className="faint small">Who can use which organization, and what they can do</span>
      <button className="btn b sm" onClick={() => ui.open(<AccessSheet orgs={orgs} me={user} />)}><Icon n="plus" s={16} />Add member</button>
    </div>
    <div className="mstats">
      <button onClick={() => setFilter('all')} className={filter === 'all' ? 'on' : ''}><b>{count(p => !p.invited && !off(p))}</b>Active</button>
      <button onClick={() => setFilter('admins')} className={filter === 'admins' ? 'on' : ''}><b>{count(p => !p.invited && (p.role === 'admin' || p.role === 'host'))}</b>Admins</button>
      <button onClick={() => setFilter('members')} className={filter === 'members' ? 'on' : ''}><b>{count(p => !p.invited && p.role === 'user')}</b>Members</button>
      <button onClick={() => setFilter('invited')} className={filter === 'invited' ? 'on' : ''}><b>{count(p => p.invited)}</b>Invited</button>
      <button onClick={() => setFilter('off')} className={filter === 'off' ? 'on' : ''}><b>{count(off)}</b>No access</button>
    </div>
    <div className="toolrow">
      <div className="rng solo grow">{([['people', 'People'], ['orgs', 'Organizations'], ['table', 'Table'], ['changes', 'History']] as const).map(([v, l]) =>
        <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{l}</button>)}</div>
    </div>
    {view !== 'changes' && <div className="toolrow">
      <label className="search"><Icon n="search" s={17} /><input placeholder="Search name or email" value={q} onChange={e => setQ(e.target.value)} /></label>
      <button className="btn o sm" onClick={csv}><Icon n="dl" s={15} />CSV</button>
    </div>}

    {view === 'changes' ? <div className="card">
      <div className="card-h"><h2>Access changes</h2><span className="faint small">who gave or removed access</span></div>
      {!audit.length ? <div className="card-b muted">No access changes recorded yet. They are kept from 18 Dec 2026.</div>
        : audit.map(a => <div key={a.id} className="act static"><span className="hd"><Icon n={a.action.startsWith('Remov') || a.action.startsWith('Cancel') || a.action === 'Disabled' ? 'trash' : a.action === 'Invited' ? 'mail' : 'edit'} s={13} /></span>
          <span className="grow"><span className="at"><b>{a.byName}</b> {a.action.toLowerCase()} <b>{a.target}</b></span>{a.detail && <small>{a.detail}</small>}</span>
          <span className="faint small nowrap">{dayLabel(a.at)}<br />{timeLabel(a.at)}</span></div>)}
    </div>
      : !shown.length ? <div className="card"><Empty icon="users" title="Nobody here" text="Try another filter or search." /></div>
      : view === 'people' ? <div className="card">
        {shown.map(p => <button key={p.key} className={`pcard ${p.disabled ? 'off' : ''}`} onClick={() => openPerson(p)} disabled={p.user?.uid === user.uid}>
          <span className={`av ${p.invited ? 'dim' : ''}`}>{p.invited ? <Icon n="mail" s={18} /> : initials(p.name)}</span>
          <span className="grow">
            <span className="pn"><b className="ell">{p.name}</b>{badge(p)}{p.invited && <span className="rbadge invited">Invited · not signed in yet</span>}
              {p.user?.uid === user.uid && <span className="rbadge none">You</span>}</span>
            {p.name !== p.email && <span className="faint small ell">{p.email}</span>}
            {meta(p)}
            <span className="accs">{chips(p)}</span>
          </span>
          {p.user?.uid !== user.uid && <Icon n={p.invited ? 'x' : 'right'} s={18} />}
        </button>)}
      </div>
      : view === 'orgs' ? orgs.map(o => {
        const rows = shown.map(p => ({ p, a: accessIn(p, o.id) })).filter(x => x.a.level !== 'none');
        return (<div key={o.id} className="card">
          <div className="card-h"><h2>{o.name}</h2><span className="faint small">{rows.length} with access</span></div>
          {!rows.length ? <div className="card-b muted">Nobody here matches.</div> : rows.map(({ p, a }) =>
            <button key={p.key} className="party" onClick={() => openPerson(p)} disabled={p.user?.uid === user.uid}>
              <span className={`av sm ${p.invited ? 'dim' : ''}`}>{p.invited ? <Icon n="mail" s={16} /> : initials(p.name)}</span>
              <span className="grow"><span className="n ell">{p.name}</span><span className="s ell">{roleBadge(p)[0]}{p.invited ? ' · invited' : ''}</span></span>
              <span className={`acc ${a.level}`}>{accessText(a)}</span>
            </button>)}
        </div>);
      })
      : <div className="card"><div className="gridwrap nobt"><table className="rgrid atable">
        <thead><tr><th className="stick">Person</th>{orgs.map(o => <th key={o.id}>{o.name}</th>)}</tr></thead>
        <tbody>{shown.map(p => <tr key={p.key}>
          <th className="stick"><button onClick={() => openPerson(p)} disabled={p.user?.uid === user.uid}><span className="ell">{p.name}</span>
            <small>{roleBadge(p)[0]}{p.invited ? ' · invited' : p.disabled ? ' · disabled' : ''}</small></button></th>
          {orgs.map(o => { const a = accessIn(p, o.id); return <td key={o.id}><span className={`acc ${a.level}`}>{accessText(a)}</span></td>; })}
        </tr>)}</tbody></table></div></div>}

    <div className="card">
      <div className="card-h"><h2>What each access means</h2></div>
      <div className="card-b">{LEGEND.map(([l, t, d]) => <div key={l} className="legrow"><span className={`acc ${l}`}>{t}</span><span className="faint small">{d}</span></div>)}
        <div className="note mt8 nomb"><Icon n="alert" s={16} /><span>Every Org Admin can <b>view all organizations</b>. Ticked organizations only decide where an Org Admin (edit) can make changes. To limit someone to chosen organizations, make them an <b>Auditor</b>.</span></div>
      </div>
    </div>
  </div>);
}

type Kind = 'user' | 'admin-view' | 'admin-edit' | 'audit' | 'unassigned' | 'host';
const kindOf = (t?: AppUser | Invite): Kind => !t || t.role === 'user' ? 'user' : t.role === 'host' ? 'host' : t.role === 'unassigned' ? 'unassigned'
  : t.adminAccess === 'audit' ? 'audit' : t.adminAccess === 'edit' ? 'admin-edit' : 'admin-view';
const PRESETS: { id: string; label: string; hint: string; kind: Kind; perms?: Perms }[] = [
  { id: 'vol', label: 'Volunteer', hint: 'add entries only', kind: 'user', perms: { create: true, update: false, delete: false } },
  { id: 'acc', label: 'Accountant', hint: 'add and edit', kind: 'user', perms: { create: true, update: true, delete: false } },
  { id: 'full', label: 'Full member', hint: 'add, edit, delete', kind: 'user', perms: { create: true, update: true, delete: true } },
  { id: 'aud', label: 'Auditor', hint: 'view chosen organizations', kind: 'audit' },
  { id: 'trustee', label: 'Trustee', hint: 'view everything', kind: 'admin-view' },
  { id: 'mgr', label: 'Manager', hint: 'run chosen organizations', kind: 'admin-edit' },
];
const endOfDay = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 23, 59, 59); };
const plusDays = (n: number) => isoDate(new Date(Date.now() + n * 864e5));

/** Add a member (invite) or change an existing member's access. */
function AccessSheet({ orgs, me, target }: { orgs: Org[]; me: AppUser; target?: AppUser | Invite }) {
  const ui = useUI();
  const existing = target && 'uid' in target ? target : undefined;
  const [email, setEmail] = useState(target?.email ?? '');
  const [kind, setKind] = useState<Kind>(kindOf(target));
  const [adminOrgIds, setAdminOrgIds] = useState<string[]>(target?.adminOrgIds ?? []);
  const [orgAccess, setOrgAccess] = useState<Record<string, Perms>>(target?.orgAccess ?? {});
  const [until, setUntil] = useState(target?.accessUntil ? isoDate(target.accessUntil) : '');
  const [disabled, setDisabled] = useState(existing?.disabled ?? false);
  const [busy, setBusy] = useState(false);
  const role: Role = kind === 'user' ? 'user' : kind === 'unassigned' ? 'unassigned' : kind === 'host' ? 'host' : 'admin';
  const adminAccess: AdminAccess = kind === 'admin-edit' ? 'edit' : kind === 'audit' ? 'audit' : 'view';
  const pickOrgs = kind === 'admin-edit' || kind === 'audit';
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const valid = (existing || emailOk) && (kind === 'unassigned' || kind === 'admin-view' || kind === 'host' || (pickOrgs ? adminOrgIds.length > 0 : Object.keys(orgAccess).length > 0));
  const accessUntil = until ? endOfDay(until) : null;
  const preview: Person = { key: '', name: '', email, role, adminAccess, adminOrgIds, orgAccess, disabled, invited: false, accessUntil };
  const toggleAdminOrg = (id: string) => setAdminOrgIds(l => l.includes(id) ? l.filter(x => x !== id) : [...l, id]);
  const setPerm = (id: string, k: keyof Perms) => setOrgAccess(a => ({ ...a, [id]: { ...a[id], [k]: !a[id][k] } }));
  const toggleOrg = (id: string) => setOrgAccess(a => { const n = { ...a }; if (n[id]) delete n[id]; else n[id] = { create: true, update: false, delete: false }; return n; });
  // Member presets apply to the ticked organizations, or to all when none is ticked.
  const preset = (p: (typeof PRESETS)[number]) => {
    setKind(p.kind);
    if (p.perms) {
      const ids = Object.keys(orgAccess).length ? Object.keys(orgAccess) : orgs.map(o => o.id);
      setOrgAccess(Object.fromEntries(ids.map(id => [id, { ...p.perms! }])));
    }
  };
  const presetOn = (p: (typeof PRESETS)[number]) => p.kind === kind && (!p.perms || (Object.keys(orgAccess).length > 0
    && Object.values(orgAccess).every(x => x.create === p.perms!.create && x.update === p.perms!.update && x.delete === p.perms!.delete)));

  const save = async () => {
    const input: AccessInput = { role, adminAccess, adminOrgIds: kind === 'admin-view' ? [] : adminOrgIds, orgAccess, accessUntil };
    const who = existing ? existing.email : email.trim();
    const blocked = role === 'unassigned' || disabled;
    const makingHost = role === 'host' && existing?.role !== 'host';
    if (makingHost && !await ui.confirm({ title: `Make ${who} a Site Admin?`, tone: 'r', action: 'Make Site Admin',
      message: <>A Site Admin has <b>full control</b>: every organization, members and their access, backups, and removing organizations. Only give this to someone you fully trust.</> })) return;
    if (!await ui.confirm(existing
      ? { title: `Update access for ${who}?`, action: 'Save access', tone: blocked ? 'r' : 'b',
        message: blocked ? 'They will lose access to every organization right away.' : 'The new access applies the next time their app refreshes.' }
      : { title: `Give ${who} access?`, action: 'Add member', message: 'They can sign in with this Google account and use the organizations you selected.' })) return;
    setBusy(true);
    const whoMe = { uid: me.uid, name: me.displayName || me.email };
    const detail = describeAccess(preview, orgs);
    const ok = await ui.run(() => existing ? saveUserAccess(existing.uid, existing.email, input, disabled, whoMe, detail) : createInvite(email, input, whoMe, detail),
      existing ? 'Access updated' : `${email.trim()} can now sign in`);
    setBusy(false);
    if (ok) ui.close();
  };

  return (<>
    <SheetBar title={existing ? 'Edit access' : 'Add member'} sub={existing ? existing.email : undefined} onClose={ui.close} />
    <div className="sh-body">
      {!existing && <Field label="Google account email"><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoFocus placeholder="name@gmail.com" /></Field>}
      {!existing && <div className="faint small mb16">They sign in with this exact Google account and get the access below automatically.</div>}
      <div className="lbl">Quick setup</div>
      <div className="presets mb16">{PRESETS.map(p => <button key={p.id} className={presetOn(p) ? 'on' : ''} onClick={() => preset(p)}>
        <b>{p.label}</b><small>{p.hint}</small></button>)}</div>
      <div className="lbl">Role</div>
      <div className="seg mb16">
        <button className={kind === 'user' ? 'on' : ''} onClick={() => setKind('user')}>Member</button>
        <button className={kind.startsWith('admin') ? 'on' : ''} onClick={() => setKind(kind === 'admin-edit' ? 'admin-edit' : 'admin-view')}>Org Admin</button>
        <button className={kind === 'audit' ? 'on' : ''} onClick={() => setKind('audit')}>Auditor</button>
        <button className={kind === 'host' ? 'on' : ''} onClick={() => setKind('host')}>Site Admin</button>
        {existing && <button className={kind === 'unassigned' ? 'on' : ''} onClick={() => setKind('unassigned')}>No access</button>}
      </div>
      {kind === 'host' && <div className="note warn"><Icon n="lock" s={16} /><span>Full control of everything, including members and backups. The original Site Admin ({HOST_EMAIL}) can't be changed by other Site Admins.</span></div>}
      {kind.startsWith('admin') && <>
        <div className="lbl">Org Admin can</div>
        <div className="seg mb16">
          <button className={kind === 'admin-view' ? 'on' : ''} onClick={() => setKind('admin-view')}>Only view</button>
          <button className={kind === 'admin-edit' ? 'on' : ''} onClick={() => setKind('admin-edit')}>View & edit</button>
        </div>
      </>}
      {kind === 'admin-view' && <div className="note">A view-only Org Admin (trustee) sees every organization's cashbook, rent and reports, but cannot change anything.</div>}
      {kind === 'audit' && <div className="note">An Auditor sees only the organizations ticked below — cashbook, rent and reports — and cannot change anything.</div>}
      {pickOrgs && <>
        <div className="lbl">{kind === 'audit' ? 'Organizations they can see' : <>Organizations they can edit <span className="faint">(they can view all)</span></>}</div>
        {orgs.map(o => <label key={o.id} className="checkrow"><input type="checkbox" checked={adminOrgIds.includes(o.id)} onChange={() => toggleAdminOrg(o.id)} />{o.name}</label>)}
      </>}
      {kind === 'user' && <>
        <div className="lbl">Organizations and what they can do</div>
        {orgs.map(o => { const p = orgAccess[o.id]; return (
          <div key={o.id} className={`orgperm ${p ? 'on' : ''}`}>
            <label className="checkrow nomb"><input type="checkbox" checked={!!p} onChange={() => toggleOrg(o.id)} />{o.name}</label>
            {p && <div className="sugg ml28">{(['create', 'update', 'delete'] as const).map(k =>
              <button key={k} className={p[k] ? 'on' : ''} onClick={() => setPerm(o.id, k)}>{p[k] && '✓ '}{k === 'create' ? 'Add' : k === 'update' ? 'Edit' : 'Delete'}</button>)}</div>}
          </div>); })}
      </>}
      {kind !== 'unassigned' && <>
        <div className="lbl mt12">Access ends</div>
        <div className="row gap8 wrapflex mb6">
          {([['', 'No end'], [plusDays(7), '1 week'], [plusDays(30), '1 month'], [plusDays(90), '3 months']] as const).map(([v, l]) =>
            <button key={l} className={`mini ${until === v ? 'on' : ''}`} onClick={() => setUntil(v)}>{l}</button>)}
        </div>
        <div className="fld nomb"><label>Last day of access (optional)</label><input type="date" value={until} min={isoDate(new Date())} onChange={e => setUntil(e.target.value)} /></div>
        {accessUntil && <div className="faint small mt6">Access switches off automatically after {dayLabel(accessUntil)}.</div>}
      </>}
      {existing && <label className="checkrow mt12"><input type="checkbox" checked={disabled} onChange={e => setDisabled(e.target.checked)} />Disable this account</label>}
      <div className="lbl mt16">Result: what they can do</div>
      <div className="accs">{orgs.map(o => { const a = accessIn(preview, o.id); return <span key={o.id} className={`acc ${a.level}`}><b>{o.name}</b> · {accessText(a)}</span>; })}</div>
    </div>
    <div className={`sh-acts ${existing ? '' : 'one'}`}>
      {existing && <button className="btn o danger" onClick={() => ui.open(<TypedConfirm title="Remove member?" name={existing.email} action="Remove"
        message={<span>They lose access immediately. Their past entries are kept.</span>}
        onConfirm={async () => { if (await ui.run(() => removeMember(existing.uid, existing.email, { uid: me.uid, name: me.displayName || me.email }), 'Member removed')) ui.close(); }} />)}>Remove</button>}
      <button className="btn b" disabled={!valid || busy} onClick={save}>{existing ? 'Save' : 'Add member'}</button>
    </div>
  </>);
}

