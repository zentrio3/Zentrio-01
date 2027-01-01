const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { getStorage } = require('firebase-admin/storage');
const fs = require('fs');
const path = require('path');
const { getApps, cert } = require('firebase-admin/app');
const { broadcast } = require('../services/realtime');
require('dotenv').config();

const firebaseProjectId = process.env.FIREBASE_PROJECT_ID;
const firebaseClientEmail = process.env.FIREBASE_CLIENT_EMAIL;
let firebasePrivateKey = process.env.FIREBASE_PRIVATE_KEY;
if (firebasePrivateKey) {
  if (firebasePrivateKey.startsWith('"') && firebasePrivateKey.endsWith('"')) {
    firebasePrivateKey = firebasePrivateKey.substring(1, firebasePrivateKey.length - 1);
  }
  firebasePrivateKey = firebasePrivateKey.replace(/\\n/g, '\n');
}

let isInitialized = false;

if (firebaseProjectId && firebaseClientEmail && firebasePrivateKey) {
  try {
    if (getApps().length === 0) {
      admin.initializeApp({
        credential: cert({
          projectId: firebaseProjectId,
          clientEmail: firebaseClientEmail,
          privateKey: firebasePrivateKey,
        }),
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
      });
      console.log('🔥 Firebase Admin SDK initialized successfully.');
    } else {
      console.log('🔥 Firebase Admin SDK already initialized (reusing existing instance).');
    }
    isInitialized = true;
  } catch (err) {
    console.error('❌ Failed to initialize Firebase Admin SDK:', err.message);
  }
} else {
  console.warn('⚠️ Firebase Admin SDK configuration is incomplete. Running in local JSON fallback mode.');
}

const db = isInitialized ? getFirestore() : null;
if (db) {
  try {
    db.settings({ ignoreUndefinedProperties: true });
  } catch {}
}
const auth = isInitialized ? getAuth() : null;
const bucket = isInitialized ? getStorage().bucket() : null;

const BACKUP_DIR = path.resolve(__dirname, '../../database/backups');
const isServerless = Boolean(
  process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
);
const MOCK_DIR = isServerless ? '/tmp' : BACKUP_DIR;

let fsWritable = true;
try {
  if (!fs.existsSync(MOCK_DIR)) {
    fs.mkdirSync(MOCK_DIR, { recursive: true });
  }
  fs.accessSync(MOCK_DIR, fs.constants.W_OK);
} catch {
  fsWritable = false;
}

const readJsonFile = (fileName, fallbackVal) => {
  const filePath = path.join(MOCK_DIR, fileName);
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed) || (typeof parsed === 'object' && parsed !== null)) {
        return parsed;
      }
    } catch {}
  }
  const repoBackupFile = path.join(BACKUP_DIR, fileName);
  if (repoBackupFile !== filePath && fs.existsSync(repoBackupFile)) {
    try {
      return JSON.parse(fs.readFileSync(repoBackupFile, 'utf8'));
    } catch {}
  }
  return Array.isArray(fallbackVal) ? [...fallbackVal] : { ...fallbackVal };
};

const writeJsonFile = (fileName, data) => {
  if (!fsWritable) return;
  try {
    fs.writeFileSync(path.join(MOCK_DIR, fileName), JSON.stringify(data, null, 2));
  } catch {}
};

const toDateIfTimestamp = (val) => {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate();
  return new Date(val);
};

const matchesField = (doc, field, value) => {
  const val = doc ? doc[field] : undefined;
  if (typeof val === 'string' && typeof value === 'string') {
    return val.trim().toLowerCase() === value.trim().toLowerCase();
  }
  return val === value;
};

/**
 * Creates a Firestore-first repository for a collection, with local JSON fallback
 * only when Firebase Admin SDK is not configured.
 */
const createCollectionStore = ({
  collection,
  backupFile,
  broadcastTopic = null,
  prependOnInsert = false,
  maxLocalItems = null,
  normalizeDoc = null,
}) => {
  const mapDoc = (doc) => {
    const raw = { id: doc.id, ...doc.data() };
    return normalizeDoc ? normalizeDoc(raw) : raw;
  };

  const find = async () => {
    if (db) {
      const snap = await db.collection(collection).get();
      return snap.docs.map(mapDoc);
    }
    const items = readJsonFile(backupFile, []);
    return normalizeDoc ? items.map(normalizeDoc) : items;
  };

  const findOne = async (field, value) => {
    if (value === undefined || value === null) return null;
    if (db) {
      const trimmed = typeof value === 'string' ? value.trim() : value;
      if (field === 'id' && typeof trimmed === 'string' && trimmed) {
        const direct = await db.collection(collection).doc(trimmed).get();
        if (direct.exists) return mapDoc(direct);
      }
      const exactSnap = await db.collection(collection).where(field, '==', trimmed).limit(1).get();
      if (!exactSnap.empty) return mapDoc(exactSnap.docs[0]);

      if (typeof trimmed === 'string') {
        const lower = trimmed.toLowerCase();
        if (lower !== trimmed) {
          const lowerSnap = await db.collection(collection).where(field, '==', lower).limit(1).get();
          if (!lowerSnap.empty) return mapDoc(lowerSnap.docs[0]);
        }
        // Fallback case-insensitive scan when stored casing differs
        const all = await find();
        return all.find((item) => matchesField(item, field, trimmed)) || null;
      }
      return null;
    }

    const items = await find();
    return items.find((item) => matchesField(item, field, value)) || null;
  };

  const save = async (id, data) => {
    const docId = String(id).trim();
    const record = { id: docId, ...data };
    if (db) {
      await db.collection(collection).doc(docId).set(record, { merge: true });
    } else {
      const items = readJsonFile(backupFile, []);
      const idx = items.findIndex((item) => String(item.id || '').trim() === docId);
      if (idx !== -1) {
        items[idx] = record;
      } else if (prependOnInsert) {
        items.unshift(record);
        if (maxLocalItems && items.length > maxLocalItems) {
          items.length = maxLocalItems;
        }
      } else {
        items.push(record);
      }
      writeJsonFile(backupFile, items);
    }
    if (broadcastTopic) broadcast(broadcastTopic);
    return record;
  };

  const remove = async (id) => {
    const targetId = String(id || '').trim();
    if (!targetId) return false;
    if (db) {
      const ref = db.collection(collection).doc(targetId);
      const snap = await ref.get();
      if (!snap.exists) {
        const all = await find();
        const match = all.find(
          (item) => String(item.id || '').trim().toLowerCase() === targetId.toLowerCase()
        );
        if (!match) return false;
        await db.collection(collection).doc(String(match.id)).delete();
      } else {
        await ref.delete();
      }
      if (broadcastTopic) broadcast(broadcastTopic);
      return true;
    }

    const items = readJsonFile(backupFile, []);
    const next = items.filter(
      (item) => String(item.id || '').trim().toLowerCase() !== targetId.toLowerCase()
    );
    const removed = next.length < items.length;
    if (removed) {
      writeJsonFile(backupFile, next);
      if (broadcastTopic) broadcast(broadcastTopic);
    }
    return removed;
  };

  return { find, findOne, save, delete: remove };
};

const createSingletonStore = ({ collection, docId = 'default', backupFile, defaults, broadcastTopic = null, onSaveTransform = null }) => {
  const get = async () => {
    if (db) {
      const snap = await db.collection(collection).doc(docId).get();
      if (snap.exists) {
        return { ...defaults, ...snap.data(), id: snap.id };
      }
      return { ...defaults };
    }
    const stored = readJsonFile(backupFile, defaults);
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
      return { ...defaults };
    }
    return { ...defaults, ...stored };
  };

  const save = async (data) => {
    const current = await get();
    const base = { ...defaults, ...current, ...data, id: docId, updatedAt: new Date().toISOString() };
    const next = onSaveTransform ? onSaveTransform(base) : base;
    if (db) {
      await db.collection(collection).doc(docId).set(next, { merge: true });
    } else {
      writeJsonFile(backupFile, next);
    }
    if (broadcastTopic) broadcast(broadcastTopic);
    return next;
  };

  return { get, save };
};

const DEFAULT_PAYMENT_SETTINGS = {
  id: 'default',
  upiId: '',
  upiUrl: '',
  accountHolder: 'Zentrio',
  bankName: '',
  accountNumber: '',
  ifsc: '',
  qrImageUrl: '',
  notes: 'Please include your Invoice Number in the payment remarks and upload the screenshot below.',
  advancePercent: 40,
};

const DEFAULT_PRICING_CONFIG = {
  id: 'default',
  currency: 'INR',
  services: [
    { id: 'svc_web', name: 'Web Application', basePrice: 9999, description: 'Full-stack responsive web platform with modern UI & cloud APIs', active: true },
    { id: 'svc_mobile', name: 'Mobile Application', basePrice: 15000, description: 'Cross-platform iOS & Android application with backend sync', active: true },
    { id: 'svc_ai_rag', name: 'AI Chatbot / RAG', basePrice: 18999, description: 'Custom LLM & Retrieval-Augmented Generation knowledge assistant', active: true },
    { id: 'svc_analytics', name: 'Data Analytics', basePrice: 12999, description: 'Interactive BI dashboards, ETL pipelines, and KPI reporting', active: true },
    { id: 'svc_branding', name: 'Branding & Logo', basePrice: 2000, description: 'Logo suite, color palette, typography, and brand guidelines', active: true },
    { id: 'svc_invitation', name: 'Invitation Design', basePrice: 999, description: 'Custom digital & print-ready invitation designs', active: true },
    { id: 'svc_report', name: 'Project Report', basePrice: 1500, description: 'Structured technical documentation, SRS, and academic/project report', active: true },
    { id: 'svc_uiux', name: 'UI/UX Design', basePrice: 8999, description: 'Wireframes, design system, and high-fidelity interactive prototypes', active: true },
    { id: 'svc_ml', name: 'Machine Learning', basePrice: 20000, description: 'Custom predictive ML models, training pipelines, and inference APIs', active: true },
  ],
  features: [
    { id: 'feat_auth', name: 'Authentication & Role-Based Access', price: 2500, active: true },
    { id: 'feat_payment', name: 'Payment Gateway Integration', price: 3500, active: true },
    { id: 'feat_admin', name: 'Admin Management Dashboard', price: 4500, active: true },
    { id: 'feat_api', name: 'Third-Party API & Webhook Integrations', price: 3000, active: true },
    { id: 'feat_chat', name: 'Real-Time Chat & Notifications', price: 3000, active: true },
    { id: 'feat_cloud', name: 'Cloud Deployment & CI/CD Pipeline', price: 2500, active: true },
    { id: 'feat_ai_auto', name: 'AI Workflow Automation', price: 5000, active: true },
    { id: 'feat_reports', name: 'Custom PDF & Analytics Export', price: 2000, active: true },
  ],
  optionalServices: [
    { id: 'opt_express', name: 'Priority Express Delivery', price: 4000, active: true },
    { id: 'opt_maintenance', name: 'Extended 6-Month Support & Maintenance', price: 5000, active: true },
    { id: 'opt_seo', name: 'SEO & Performance Optimization', price: 2500, active: true },
    { id: 'opt_handover', name: 'Full Source Code & Architecture Documentation', price: 1500, active: true },
  ],
  discounts: [
    { id: 'disc_bundle', code: 'BUNDLE10', name: 'Multi-Service Bundle (2+ Services)', type: 'percent', value: 10, minServices: 2, autoApply: true, active: true },
    { id: 'disc_startup', code: 'ZENTRIO500', name: 'Startup Launch Offer', type: 'flat', value: 500, minServices: 1, autoApply: false, active: true },
  ],
  complexityMultipliers: {
    basic: 0,
    intermediate: 0.2,
    advanced: 0.4,
  },
  perExtraModulePrice: 500,
  includedBaseModules: 5,
  defaultPaymentMilestones: [
    { label: 'Initial Advance', percentage: 40 },
    { label: 'Development Milestone', percentage: 30 },
    { label: 'Final Delivery', percentage: 30 },
  ],
  updatedAt: new Date().toISOString(),
};

const usersBase = createCollectionStore({ collection: 'users', backupFile: 'users_db_backup.json' });
const projectsStore = createCollectionStore({ collection: 'projects', backupFile: 'projects_db_backup.json', broadcastTopic: 'projects' });
const paymentsStore = createCollectionStore({
  collection: 'payments',
  backupFile: 'payments_db_backup.json',
  broadcastTopic: 'payments',
  normalizeDoc: (d) => ({ ...d, date: d.date ? toDateIfTimestamp(d.date) : new Date() }),
});
const messagesStore = createCollectionStore({
  collection: 'messages',
  backupFile: 'messages_db_backup.json',
  broadcastTopic: 'messages',
  normalizeDoc: (d) => ({ ...d, timestamp: d.timestamp ? toDateIfTimestamp(d.timestamp) : new Date() }),
});
const enquiriesStore = createCollectionStore({ collection: 'enquiries', backupFile: 'enquiries_db_backup.json', broadcastTopic: 'enquiries' });
const tasksStore = createCollectionStore({ collection: 'tasks', backupFile: 'tasks_db_backup.json', broadcastTopic: 'tasks' });
const deliveriesStore = createCollectionStore({ collection: 'deliveries', backupFile: 'deliveries_db_backup.json', broadcastTopic: 'deliveries' });
const notificationsStore = createCollectionStore({
  collection: 'notifications',
  backupFile: 'notifications_db_backup.json',
  broadcastTopic: 'notifications',
  prependOnInsert: true,
  maxLocalItems: 500,
});
const quotationsStore = createCollectionStore({
  collection: 'quotations',
  backupFile: 'quotations_db_backup.json',
  broadcastTopic: 'quotations',
  prependOnInsert: true,
});
const leavesStore = createCollectionStore({ collection: 'leaves', backupFile: 'leaves_db_backup.json', broadcastTopic: 'leaves' });
const payslipsStore = createCollectionStore({ collection: 'payslips', backupFile: 'payslips_db_backup.json', broadcastTopic: 'payslips' });
const feedbacksStore = createCollectionStore({ collection: 'feedbacks', backupFile: 'feedbacks_db_backup.json' });
const pushSubscriptionsStore = createCollectionStore({ collection: 'push_subscriptions', backupFile: 'push_subscriptions_backup.json' });
const consentsStore = createCollectionStore({ collection: 'consents', backupFile: 'consents_db_backup.json' });

const createEmailKeyedStore = ({ collection, backupFile, normalizeDoc }) => ({
  findOne: async (email) => {
    if (!email) return null;
    const target = email.trim().toLowerCase();
    if (db) {
      const snap = await db.collection(collection).doc(target).get();
      if (!snap.exists) return null;
      return normalizeDoc({ email: snap.id, ...snap.data() });
    }
    const items = readJsonFile(backupFile, []);
    const found = items.find((item) => item.email && item.email.trim().toLowerCase() === target);
    return found ? normalizeDoc(found) : null;
  },
  save: async (email, data) => {
    const target = email.trim().toLowerCase();
    const record = { email: target, ...data };
    if (db) {
      await db.collection(collection).doc(target).set(record);
    } else {
      const items = readJsonFile(backupFile, []);
      const idx = items.findIndex((item) => item.email && item.email.trim().toLowerCase() === target);
      if (idx !== -1) items[idx] = record;
      else items.push(record);
      writeJsonFile(backupFile, items);
    }
  },
  delete: async (email) => {
    const target = (email || '').trim().toLowerCase();
    if (!target) return;
    if (db) {
      await db.collection(collection).doc(target).delete();
    } else {
      const items = readJsonFile(backupFile, []);
      const next = items.filter((item) => !(item.email && item.email.trim().toLowerCase() === target));
      writeJsonFile(backupFile, next);
    }
  },
});

// Seed initial users into an empty Firestore project if needed (no in-memory caching)
const initializeFirestoreSync = async () => {
  if (!db) return;
  try {
    const usersSnap = await db.collection('users').limit(1).get();
    if (usersSnap.empty) {
      const seedUsers = readJsonFile('users_db_backup.json', []);
      if (Array.isArray(seedUsers) && seedUsers.length > 0) {
        console.log(`🌱 Seeding ${seedUsers.length} default users to empty Firestore...`);
        const batch = db.batch();
        for (const u of seedUsers) {
          if (u && u.id) {
            batch.set(db.collection('users').doc(String(u.id)), u);
          }
        }
        await batch.commit();
      }
    }
  } catch (err) {
    console.error('❌ Error during Firestore initialization:', err.message);
  }
};

const pricingConfigStore = createSingletonStore({
  collection: 'pricing_config',
  docId: 'default',
  backupFile: 'pricing_config_backup.json',
  defaults: DEFAULT_PRICING_CONFIG,
});

const dbHelper = {
  users: {
    find: usersBase.find,
    getAll: usersBase.find,
    findOne: usersBase.findOne,
    findById: async (id) => {
      if (!id) return null;
      const byId = await usersBase.findOne('id', id);
      if (byId) return byId;
      return usersBase.findOne('email', id);
    },
    save: usersBase.save,
    delete: usersBase.delete,
  },
  pendingRegistrations: {
    findByTokenHash: async (tokenHash) => {
      if (!tokenHash) return null;
      if (db) {
        const snap = await db.collection('pending_registrations').doc(tokenHash).get();
        return snap.exists ? { id: snap.id, ...snap.data() } : null;
      }
      const items = readJsonFile('pending_registrations_db_backup.json', []);
      const match = items.find((r) => r.tokenHash === tokenHash);
      return match ? { ...match } : null;
    },
    save: async (tokenHash, record) => {
      const dataToSave = { id: tokenHash, tokenHash, ...record };
      if (db) {
        await db.collection('pending_registrations').doc(tokenHash).set(dataToSave);
        return;
      }
      const now = Date.now();
      const items = readJsonFile('pending_registrations_db_backup.json', []).filter(
        (r) => !r.expiresAt || new Date(r.expiresAt).getTime() > now || r.tokenHash === tokenHash
      );
      const idx = items.findIndex((r) => r.tokenHash === tokenHash);
      if (idx !== -1) items[idx] = dataToSave;
      else items.push(dataToSave);
      writeJsonFile('pending_registrations_db_backup.json', items);
    },
    consume: async (tokenHash) => {
      if (!tokenHash) return false;
      if (db) {
        const docRef = db.collection('pending_registrations').doc(tokenHash);
        return db.runTransaction(async (tx) => {
          const snap = await tx.get(docRef);
          if (!snap.exists) return false;
          const data = snap.data();
          if (data.used) return false;
          if (data.expiresAt && new Date(data.expiresAt).getTime() <= Date.now()) return false;
          tx.update(docRef, { used: true, usedAt: new Date().toISOString() });
          return true;
        });
      }
      const items = readJsonFile('pending_registrations_db_backup.json', []);
      const idx = items.findIndex((r) => r.tokenHash === tokenHash);
      if (idx === -1 || items[idx].used) return false;
      const now = Date.now();
      if (items[idx].expiresAt && new Date(items[idx].expiresAt).getTime() <= now) return false;
      items[idx] = { ...items[idx], used: true, usedAt: new Date(now).toISOString() };
      writeJsonFile('pending_registrations_db_backup.json', items);
      return true;
    },
    getAll: async () => {
      if (db) {
        const snap = await db.collection('pending_registrations').get();
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      return readJsonFile('pending_registrations_db_backup.json', []);
    },
  },
  consents: {
    findByUserId: async (userId) => {
      if (!userId) return [];
      const target = String(userId).trim().toLowerCase();
      if (db) {
        const snap = await db.collection('consents').where('userId', '==', String(userId).trim()).get();
        if (!snap.empty) return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      const all = await consentsStore.find();
      return all.filter((c) => c.userId && String(c.userId).trim().toLowerCase() === target);
    },
    save: async (consentRecord) => {
      const id = consentRecord.id || `consent_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      return consentsStore.save(id, consentRecord);
    },
    getAll: consentsStore.find,
  },
  projects: projectsStore,
  payments: paymentsStore,
  messages: messagesStore,
  otps: createEmailKeyedStore({
    collection: 'otps',
    backupFile: 'otp_db_backup.json',
    normalizeDoc: (d) => ({
      ...d,
      expiresAt: d.expiresAt ? toDateIfTimestamp(d.expiresAt) : null,
      cooldownUntil: d.cooldownUntil ? toDateIfTimestamp(d.cooldownUntil) : null,
    }),
  }),
  resets: createEmailKeyedStore({
    collection: 'resets',
    backupFile: 'reset_db_backup.json',
    normalizeDoc: (d) => ({
      ...d,
      expiresAt: d.expiresAt ? toDateIfTimestamp(d.expiresAt) : null,
    }),
  }),
  enquiries: enquiriesStore,
  tasks: tasksStore,
  deliveries: deliveriesStore,
  notifications: {
    find: notificationsStore.find,
    save: notificationsStore.save,
    saveAll: async (nextList) => {
      const list = Array.isArray(nextList) ? nextList : [];
      if (db) {
        const batch = db.batch();
        for (const item of list) {
          if (item && item.id) {
            batch.set(db.collection('notifications').doc(String(item.id)), item, { merge: true });
          }
        }
        await batch.commit();
      } else {
        writeJsonFile('notifications_db_backup.json', list);
      }
      broadcast('notifications');
    },
  },
  quotations: quotationsStore,
  pricingConfig: {
    get: async () => {
      const cfg = await pricingConfigStore.get();
      if (!cfg || !Array.isArray(cfg.services) || cfg.services.length === 0) {
        return { ...DEFAULT_PRICING_CONFIG };
      }
      return cfg;
    },
    save: pricingConfigStore.save,
  },
  leaves: leavesStore,
  payslips: payslipsStore,
  feedbacks: feedbacksStore,
  pushSubscriptions: pushSubscriptionsStore,
  paymentSettings: createSingletonStore({
    collection: 'payment_settings',
    docId: 'default',
    backupFile: 'payment_settings_backup.json',
    defaults: DEFAULT_PAYMENT_SETTINGS,
    broadcastTopic: 'payments',
    onSaveTransform: (next) => ({ ...next, advancePercent: 40 }),
  }),
};

module.exports = {
  db,
  auth,
  bucket,
  dbHelper,
  initializeFirestoreSync,
};
