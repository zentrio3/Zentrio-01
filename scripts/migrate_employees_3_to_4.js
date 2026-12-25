const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const BACKUP_DIR = path.resolve(__dirname, '../database/backups');

function readJson(file) {
  const p = path.join(BACKUP_DIR, file);
  if (!fs.existsSync(p)) return [];
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(file, data) {
  const p = path.join(BACKUP_DIR, file);
  fs.writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
}

function migrateUsers() {
  let users = readJson('users_db_backup.json');

  // Remove zenora_w4 if present
  users = users.filter((u) => String(u.id || '').toLowerCase() !== 'zenora_w4');

  // Preserve admin_owner account, credentials, permissions, email, and role unchanged
  const adminIdx = users.findIndex((u) => u.id === 'admin_owner');
  if (adminIdx !== -1) {
    users[adminIdx] = {
      ...users[adminIdx],
      id: 'admin_owner',
      role: 'admin',
      status: users[adminIdx].status || 'active'
    };
  }

  // Update W1: syedrashid_W1
  const w1Idx = users.findIndex((u) => u.id === 'syedrashid_W1');
  if (w1Idx !== -1) {
    users[w1Idx] = {
      ...users[w1Idx],
      id: 'syedrashid_W1',
      username: 'Syed Rashid S',
      email: 'syedrashid272005@gmail.com',
      role: 'admin',
      workerDesignation: 'W1',
      status: users[w1Idx].status || 'active'
    };
  }

  // Migrate old rishigesh_W2 -> rishigesh_W4 (preserving password & metadata)
  const oldW2Idx = users.findIndex((u) => u.id === 'rishigesh_W2');
  const existingW4Idx = users.findIndex((u) => u.id === 'rishigesh_W4');
  if (oldW2Idx !== -1 && existingW4Idx === -1) {
    users[oldW2Idx] = {
      ...users[oldW2Idx],
      id: 'rishigesh_W4',
      username: 'Rishigesh K',
      email: 'rishigeshkrishnasamy412@gmail.com',
      role: 'admin',
      workerDesignation: 'W4',
      status: users[oldW2Idx].status || 'active'
    };
  } else if (existingW4Idx !== -1) {
    users[existingW4Idx] = {
      ...users[existingW4Idx],
      id: 'rishigesh_W4',
      username: 'Rishigesh K',
      email: 'rishigeshkrishnasamy412@gmail.com',
      role: 'admin',
      workerDesignation: 'W4',
      status: users[existingW4Idx].status || 'active'
    };
    if (oldW2Idx !== -1) {
      users.splice(oldW2Idx, 1);
    }
  }

  // Update W2: pushparaj_W2 (migrating legacy pushparaj_W3 if present)
  const legacyPushpaIdx = users.findIndex((u) => u.id === 'pushparaj_W3');
  const w2PushpaIdx = users.findIndex((u) => u.id === 'pushparaj_W2');
  if (legacyPushpaIdx !== -1 && w2PushpaIdx === -1) {
    users[legacyPushpaIdx] = {
      ...users[legacyPushpaIdx],
      id: 'pushparaj_W2',
      username: 'Pushparaj B',
      email: 'pushparajforyou6@gmail.com',
      role: 'admin',
      workerDesignation: 'W2',
      status: users[legacyPushpaIdx].status || 'active'
    };
  } else if (w2PushpaIdx !== -1) {
    users[w2PushpaIdx] = {
      ...users[w2PushpaIdx],
      id: 'pushparaj_W2',
      username: 'Pushparaj B',
      email: 'pushparajforyou6@gmail.com',
      role: 'admin',
      workerDesignation: 'W2',
      status: users[w2PushpaIdx].status || 'active'
    };
  }

  // Update W3: gowrisankar_W3 (migrating legacy gowrisankar_W2 if present, or creating)
  const legacyGowriIdx = users.findIndex((u) => u.id === 'gowrisankar_W2');
  const w3GowriIdx = users.findIndex((u) => u.id === 'gowrisankar_W3');
  if (legacyGowriIdx !== -1 && w3GowriIdx === -1) {
    users[legacyGowriIdx] = {
      ...users[legacyGowriIdx],
      id: 'gowrisankar_W3',
      username: 'Gowri Sankar V S',
      email: 'gxwr143@gmail.com',
      role: 'admin',
      workerDesignation: 'W3',
      status: users[legacyGowriIdx].status || 'active'
    };
  } else if (w3GowriIdx === -1) {
    const initialPassword = process.argv[2];
    if (!initialPassword || initialPassword.length < 8) {
      throw new Error('Provide an initial password (>= 8 chars) as a CLI argument: node scripts/migrate_employees_3_to_4.js <password>');
    }
    users.push({
      id: 'gowrisankar_W3',
      username: 'Gowri Sankar V S',
      email: 'gxwr143@gmail.com',
      password: bcrypt.hashSync(initialPassword, 10),
      role: 'admin',
      workerDesignation: 'W3',
      status: 'active'
    });
  }

  // Validate uniqueness of IDs and emails
  const seenIds = new Set();
  const seenEmails = new Set();
  for (const u of users) {
    const idKey = String(u.id || '').toLowerCase();
    const emailKey = String(u.email || '').toLowerCase();
    if (seenIds.has(idKey)) throw new Error(`Duplicate user ID detected: ${u.id}`);
    if (seenEmails.has(emailKey)) throw new Error(`Duplicate email detected: ${u.email}`);
    seenIds.add(idKey);
    seenEmails.add(emailKey);
  }

  writeJson('users_db_backup.json', users);
  console.log(`✅ Migrated users_db_backup.json (${users.filter((u) => u.role === 'worker').length} workers)`);
}

function replaceWorkerRefs(records) {
  let updatedCount = 0;
  const next = records.map((rec) => {
    let changed = false;
    const copy = { ...rec };
    for (const field of ['workerId', 'assignedWorkerId', 'senderId', 'userId']) {
      if (copy[field] === 'rishigesh_W2') {
        copy[field] = 'rishigesh_W4';
        changed = true;
      }
    }
    if (copy.assignedWorkerName === 'Rishigesh' && copy.assignedWorkerId === 'rishigesh_W4') {
      copy.assignedWorkerName = 'Rishigesh K';
      changed = true;
    }
    if (copy.workerName === 'Rishigesh' && copy.workerId === 'rishigesh_W4') {
      copy.workerName = 'Rishigesh K';
      changed = true;
    }
    if (changed) updatedCount++;
    return copy;
  });
  return { next, updatedCount };
}

function main() {
  migrateUsers();
  const refFiles = [
    'tasks_db_backup.json',
    'deliveries_db_backup.json',
    'leaves_db_backup.json',
    'payslips_db_backup.json',
    'messages_db_backup.json',
    'notifications_db_backup.json',
    'projects_db_backup.json'
  ];
  for (const f of refFiles) {
    const data = readJson(f);
    if (!Array.isArray(data)) continue;
    const { next, updatedCount } = replaceWorkerRefs(data);
    if (updatedCount > 0) {
      writeJson(f, next);
      console.log(`✅ Updated ${updatedCount} record(s) in ${f} (rishigesh_W2 -> rishigesh_W4)`);
    }
  }
}

main();
