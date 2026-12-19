#!/usr/bin/env node
/*
 * Removes organizations not in KEEP, including their subcollections.
 *
 *   node cleanup-orgs.js --key ./serviceAccount.json            (dry run)
 *   node cleanup-orgs.js --key ./serviceAccount.json --commit
 *
 * Deleting a Firestore document does NOT delete its subcollections, so children
 * are removed first; otherwise they linger as unreachable orphans.
 */

const path = require('path');

const KEEP = new Set([
  '9IpTCz9MDjc2X2WT4jP3', // HG MKP Account
  'tJiN6GZQWWbmTiPQPvxZ', // IYF Collections (HG MKP)
  'PHYOHWEqNInz5Dv4Qw2A', // Gajapati Nagar BACE
  '5FzTuQ3dIgZKXzwZHos1', // Radha Radhakanta BACE
]);

const SUBCOLLECTIONS = [
  'transactions', 'categories', 'tenants',
  'rentPayments', 'reportLocks', 'reportOverrides',
];

async function main() {
  const argv = process.argv;
  const keyIdx = argv.indexOf('--key');
  if (keyIdx < 0) throw new Error('Missing --key <service-account.json>');
  const commit = argv.includes('--commit');

  const admin = require('firebase-admin');
  admin.initializeApp({
    credential: admin.credential.cert(require(path.resolve(argv[keyIdx + 1]))),
  });
  const db = admin.firestore();

  const orgs = await db.collection('organizations').get();
  const doomed = orgs.docs.filter(d => !KEEP.has(d.id));

  console.log(commit ? 'DELETING\n' : 'DRY RUN — nothing will be deleted\n');

  let docsRemoved = 0;
  for (const org of doomed) {
    const name = org.get('name') || '(unnamed)';
    let count = 0;
    for (const sub of SUBCOLLECTIONS) {
      const snap = await org.ref.collection(sub).get();
      if (snap.empty) continue;
      count += snap.size;
      if (commit) {
        // Chunked: a batch caps at 500 operations.
        for (let i = 0; i < snap.docs.length; i += 400) {
          const batch = db.batch();
          snap.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
          await batch.commit();
        }
      }
    }
    if (commit) await org.ref.delete();
    docsRemoved += count + 1;
    console.log(`  ${commit ? 'removed' : 'would remove'}  ${name.padEnd(24)} (+${count} sub-documents)`);
  }

  // Any user still pointing at a removed organization would be stranded.
  const deletedIds = new Set(doomed.map(d => d.id));
  const users = await db.collection('users').get();
  console.log('');
  for (const user of users.docs) {
    const email = user.get('email') || user.id;
    const orgId = user.get('orgId');
    const adminOrgIds = user.get('adminOrgIds') || [];
    const keptAdminOrgs = adminOrgIds.filter(id => !deletedIds.has(id));
    const orphanedPrimary = orgId && deletedIds.has(orgId);
    const lostAdminOrgs = keptAdminOrgs.length !== adminOrgIds.length;
    if (!orphanedPrimary && !lostAdminOrgs) continue;

    const update = {};
    if (lostAdminOrgs) update.adminOrgIds = keptAdminOrgs;
    if (orphanedPrimary) {
      update.orgId = null;
      update.role = 'unassigned';
      update.adminAccess = null;
      update.permissions = { create: false, update: false, delete: false };
    }
    if (commit) await user.ref.update(update);
    console.log(
      `  ${commit ? 'updated' : 'would update'}  ${email} -> ` +
      (orphanedPrimary ? 'unassigned' : `adminOrgIds ${adminOrgIds.length}->${keptAdminOrgs.length}`),
    );
  }

  console.log(`\n${doomed.length} organizations, ${docsRemoved} documents total.`);
  if (!commit) console.log('Re-run with --commit to apply.');
}

main().catch(e => { console.error(`\nError: ${e.message}`); process.exit(1); });
