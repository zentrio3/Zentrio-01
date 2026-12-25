/**
 * Safe backup-first migration to align team hierarchy and real Gmail addresses in Firestore:
 *   1. syedrashid_W1   (W1) — Syed Rashid S    (syedrashid272005@gmail.com)
 *   2. pushparaj_W2    (W2) — Pushparaj B      (pushparajforyou6@gmail.com)
 *   3. gowrisankar_W3  (W3) — Gowri Sankar V S (gxwr143@gmail.com)
 *   4. rishigesh_W4    (W4) — Rishigesh K      (rishigeshkrishnasamy412@gmail.com)
 *
 * Also checks for duplicate client documents matching any of the 4 real admin Gmail addresses
 * and reports them in dry-run (never deletes duplicate client docs automatically).
 *
 * Usage:
 *   node scripts/migrate_hierarchy_w2_w3.js          # Dry run (read-only)
 *   node scripts/migrate_hierarchy_w2_w3.js --apply  # Backs up & applies migration
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
const { db } = require('../server/database/db');

const APPLY = process.argv.includes('--apply');

const TEAM_TARGET = [
  { oldIds: ['syedrashid_W1'], newId: 'syedrashid_W1', designation: 'W1', email: 'syedrashid272005@gmail.com', name: 'Syed Rashid S', role: 'admin' },
  { oldIds: ['pushparaj_W3', 'pushparaj_W2'], newId: 'pushparaj_W2', designation: 'W2', email: 'pushparajforyou6@gmail.com', name: 'Pushparaj B', role: 'admin' },
  { oldIds: ['gowrisankar_W2', 'gowrisankar_W3'], newId: 'gowrisankar_W3', designation: 'W3', email: 'gxwr143@gmail.com', name: 'Gowri Sankar V S', role: 'admin' },
  { oldIds: ['rishigesh_W4'], newId: 'rishigesh_W4', designation: 'W4', email: 'rishigeshkrishnasamy412@gmail.com', name: 'Rishigesh K', role: 'admin' }
];

async function run() {
  if (!db) {
    console.error('❌ Firestore is not initialized. Check FIREBASE_* variables in .env.');
    process.exit(1);
  }

  const usersSnap = await db.collection('users').get();
  const usersById = new Map(usersSnap.docs.map((d) => [d.id, d.data()]));

  console.log(`Mode: ${APPLY ? 'APPLY' : 'DRY RUN'}`);
  console.log(`Firestore users found: ${usersById.size}`);

  const planned = [];
  const targetEmails = new Set(TEAM_TARGET.map((t) => t.email.toLowerCase()));

  for (const t of TEAM_TARGET) {
    const sourceId = t.oldIds.find((id) => usersById.has(id)) || null;
    const existing = sourceId ? usersById.get(sourceId) : null;
    const isRename = Boolean(sourceId && sourceId !== t.newId);
    console.log(
      `  ${sourceId || '(missing)'} -> ${t.newId} (${t.designation}, ${t.email}, role=${t.role}): ` +
      `${existing ? (isRename ? 'RENAME + UPDATE' : 'UPDATE EMAIL/ROLE') : 'NOT FOUND'}`
    );
    if (existing) {
      planned.push({ target: t, sourceId, existing, isRename });
    }
  }

  // Flag duplicate docs sharing any real admin email
  const duplicates = [];
  for (const [docId, data] of usersById.entries()) {
    const email = String(data.email || '').trim().toLowerCase();
    const isCanonical = TEAM_TARGET.some((t) => t.newId === docId || t.oldIds.includes(docId));
    if (email && targetEmails.has(email) && !isCanonical) {
      duplicates.push({ docId, email, role: data.role || 'unknown', provider: data.provider || 'local' });
    }
  }
  if (duplicates.length > 0) {
    console.log('\n⚠️  Duplicate Firestore user doc(s) found matching admin Gmail addresses (NOT auto-deleted):');
    for (const d of duplicates) {
      console.log(`  - ${d.docId} | ${d.email} | role=${d.role} | provider=${d.provider}`);
    }
  }

  if (!APPLY) {
    console.log('\nDry run complete. Re-run with --apply after explicit confirmation to migrate Firestore documents.');
    process.exit(0);
  }

  const backupDir = path.resolve(__dirname, '..', 'database', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const backupFile = path.join(backupDir, `firestore_users_before_hierarchy_${Date.now()}.json`);
  const dump = Object.fromEntries(usersById.entries());
  fs.writeFileSync(backupFile, JSON.stringify(dump, null, 2), 'utf8');
  console.log(`💾 Saved backup to ${backupFile}`);

  // Stage canonical docs first (preserving exact password hash & all metadata)
  const batch = db.batch();
  const oldIdsToDelete = [];

  for (const p of planned) {
    batch.set(db.collection('users').doc(p.target.newId), {
      ...p.existing,
      id: p.target.newId,
      username: p.existing.username || p.target.name,
      email: p.target.email,
      workerDesignation: p.target.designation,
      role: p.target.role,
      updatedAt: new Date().toISOString()
    });
    if (p.isRename && p.sourceId !== p.target.newId) {
      oldIdsToDelete.push(p.sourceId);
    }
  }

  await batch.commit();
  console.log(`✅ Wrote updated hierarchy documents: ${planned.map((p) => p.target.newId).join(', ')}.`);

  // Remove legacy doc IDs only after new docs are committed
  if (oldIdsToDelete.length > 0) {
    const deleteBatch = db.batch();
    for (const oldId of oldIdsToDelete) {
      deleteBatch.delete(db.collection('users').doc(oldId));
    }
    await deleteBatch.commit();
    console.log(`✅ Removed legacy document IDs: ${oldIdsToDelete.join(', ')}`);
  }
  process.exit(0);
}

run().catch((err) => {
  console.error('❌ Migration failed:', err.message);
  process.exit(1);
});
