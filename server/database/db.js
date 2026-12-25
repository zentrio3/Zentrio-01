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
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET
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
  console.warn('⚠️ Firebase Admin SDK configuration is incomplete. Running in mock/offline mode.');
}

const db = isInitialized ? getFirestore() : null;
if (db) {
  try {
    db.settings({ ignoreUndefinedProperties: true });
  } catch {}
}
const auth = isInitialized ? getAuth() : null;
const bucket = isInitialized ? getStorage().bucket() : null;

// Paths
const BACKUP_DIR = path.resolve(__dirname, '../../database/backups');
const MOCK_DIR = process.env.VERCEL ? '/tmp' : BACKUP_DIR;

// On Vercel serverless, populate /tmp directory from committed repository backups if not present
if (process.env.VERCEL) {
  const filesToCopy = [
    'users_db_backup.json', 'otp_db_backup.json', 'reset_db_backup.json',
    'pending_registrations_db_backup.json', 'consents_db_backup.json',
    'projects_db_backup.json', 'payments_db_backup.json', 'messages_db_backup.json',
    'enquiries_db_backup.json', 'tasks_db_backup.json', 'leaves_db_backup.json',
    'payslips_db_backup.json', 'feedbacks_db_backup.json',
    'deliveries_db_backup.json', 'notifications_db_backup.json', 'quotations_db_backup.json', 'pricing_config_backup.json', 'audit_logs.json'
  ];
  for (const file of filesToCopy) {
    const src = path.join(BACKUP_DIR, file);
    const dest = path.join('/tmp', file);
    if (fs.existsSync(src) && !fs.existsSync(dest)) {
      try { fs.copyFileSync(src, dest); } catch (e) {}
    }
  }
}

const USERS_FILE = path.join(MOCK_DIR, 'users_db_backup.json');
const OTPs_FILE = path.join(MOCK_DIR, 'otp_db_backup.json');
const RESETS_FILE = path.join(MOCK_DIR, 'reset_db_backup.json');
const PENDING_REGS_FILE = path.join(MOCK_DIR, 'pending_registrations_db_backup.json');
const CONSENTS_FILE = path.join(MOCK_DIR, 'consents_db_backup.json');
const PROJECTS_FILE = path.join(MOCK_DIR, 'projects_db_backup.json');
const PAYMENTS_FILE = path.join(MOCK_DIR, 'payments_db_backup.json');
const MESSAGES_FILE = path.join(MOCK_DIR, 'messages_db_backup.json');
const ENQUIRIES_FILE = path.join(MOCK_DIR, 'enquiries_db_backup.json');
const TASKS_FILE = path.join(MOCK_DIR, 'tasks_db_backup.json');
const LEAVES_FILE = path.join(MOCK_DIR, 'leaves_db_backup.json');
const PAYSLIPS_FILE = path.join(MOCK_DIR, 'payslips_db_backup.json');
const FEEDBACKS_FILE = path.join(MOCK_DIR, 'feedbacks_db_backup.json');
const DELIVERIES_FILE = path.join(MOCK_DIR, 'deliveries_db_backup.json');
const NOTIFICATIONS_FILE = path.join(MOCK_DIR, 'notifications_db_backup.json');
const QUOTATIONS_FILE = path.join(MOCK_DIR, 'quotations_db_backup.json');
const PRICING_CONFIG_FILE = path.join(MOCK_DIR, 'pricing_config_backup.json');
const PUSH_SUBS_FILE = path.join(MOCK_DIR, 'push_subscriptions_backup.json');
const PAYMENT_SETTINGS_FILE = path.join(MOCK_DIR, 'payment_settings_backup.json');

// Ensure local backup directory exists and check write permission
let fsWritable = true;
try {
  if (!fs.existsSync(MOCK_DIR)) {
    fs.mkdirSync(MOCK_DIR, { recursive: true });
  }
  fs.accessSync(MOCK_DIR, fs.constants.W_OK);
} catch (e) {
  fsWritable = false;
}

const readJsonFile = (filePath, fallbackVal) => {
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      if (typeof parsed === 'object' && parsed !== null) return parsed;
    } catch (e) {}
  }
  // Try reading from original BACKUP_DIR if file in MOCK_DIR was missing or empty
  const filename = path.basename(filePath);
  const repoBackupFile = path.join(BACKUP_DIR, filename);
  if (fs.existsSync(repoBackupFile)) {
    try {
      return JSON.parse(fs.readFileSync(repoBackupFile, 'utf8'));
    } catch (e) {}
  }
  return fallbackVal;
};

const writeJsonFile = (filePath, data) => {
  if (fsWritable) {
    try {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    } catch (e) {}
  }
};

// Initial local load (from fallbacks or memory)
let localUsers = readJsonFile(USERS_FILE, []);
let localOTPs = readJsonFile(OTPs_FILE, []);
let localResets = readJsonFile(RESETS_FILE, []);
let localPendingRegs = readJsonFile(PENDING_REGS_FILE, []);
let localConsents = readJsonFile(CONSENTS_FILE, []);
let localProjects = readJsonFile(PROJECTS_FILE, []);
let localPayments = readJsonFile(PAYMENTS_FILE, []);
let localMessages = readJsonFile(MESSAGES_FILE, []);
let localEnquiries = readJsonFile(ENQUIRIES_FILE, []);
let localTasks = readJsonFile(TASKS_FILE, []);
let localLeaves = readJsonFile(LEAVES_FILE, []);
let localPayslips = readJsonFile(PAYSLIPS_FILE, []);
let localFeedbacks = readJsonFile(FEEDBACKS_FILE, []);
let localDeliveries = readJsonFile(DELIVERIES_FILE, []);
let localNotifications = readJsonFile(NOTIFICATIONS_FILE, []);
let localQuotations = readJsonFile(QUOTATIONS_FILE, []);
let localPushSubs = readJsonFile(PUSH_SUBS_FILE, []);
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
  advancePercent: 40
};
let localPaymentSettings = readJsonFile(PAYMENT_SETTINGS_FILE, DEFAULT_PAYMENT_SETTINGS);
if (!localPaymentSettings || typeof localPaymentSettings !== 'object' || Array.isArray(localPaymentSettings)) {
  localPaymentSettings = { ...DEFAULT_PAYMENT_SETTINGS };
}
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
    { id: 'svc_ml', name: 'Machine Learning', basePrice: 20000, description: 'Custom predictive ML models, training pipelines, and inference APIs', active: true }
  ],
  features: [
    { id: 'feat_auth', name: 'Authentication & Role-Based Access', price: 2500, active: true },
    { id: 'feat_payment', name: 'Payment Gateway Integration', price: 3500, active: true },
    { id: 'feat_admin', name: 'Admin Management Dashboard', price: 4500, active: true },
    { id: 'feat_api', name: 'Third-Party API & Webhook Integrations', price: 3000, active: true },
    { id: 'feat_chat', name: 'Real-Time Chat & Notifications', price: 3000, active: true },
    { id: 'feat_cloud', name: 'Cloud Deployment & CI/CD Pipeline', price: 2500, active: true },
    { id: 'feat_ai_auto', name: 'AI Workflow Automation', price: 5000, active: true },
    { id: 'feat_reports', name: 'Custom PDF & Analytics Export', price: 2000, active: true }
  ],
  optionalServices: [
    { id: 'opt_express', name: 'Priority Express Delivery', price: 4000, active: true },
    { id: 'opt_maintenance', name: 'Extended 6-Month Support & Maintenance', price: 5000, active: true },
    { id: 'opt_seo', name: 'SEO & Performance Optimization', price: 2500, active: true },
    { id: 'opt_handover', name: 'Full Source Code & Architecture Documentation', price: 1500, active: true }
  ],
  discounts: [
    { id: 'disc_bundle', code: 'BUNDLE10', name: 'Multi-Service Bundle (2+ Services)', type: 'percent', value: 10, minServices: 2, autoApply: true, active: true },
    { id: 'disc_startup', code: 'ZENTRIO500', name: 'Startup Launch Offer', type: 'flat', value: 500, minServices: 1, autoApply: false, active: true }
  ],
  complexityMultipliers: {
    basic: 0,
    intermediate: 0.2,
    advanced: 0.4
  },
  perExtraModulePrice: 500,
  includedBaseModules: 5,
  defaultPaymentMilestones: [
    { label: 'Initial Advance', percentage: 40 },
    { label: 'Development Milestone', percentage: 30 },
    { label: 'Final Delivery', percentage: 30 }
  ],
  updatedAt: new Date().toISOString()
};
let localPricingConfig = readJsonFile(PRICING_CONFIG_FILE, DEFAULT_PRICING_CONFIG);
if (!localPricingConfig || !Array.isArray(localPricingConfig.services) || localPricingConfig.services.length === 0) {
  localPricingConfig = DEFAULT_PRICING_CONFIG;
}

// Database sync handler (called from server.js startup)
const initializeFirestoreSync = async () => {
  if (!db) return;
  try {
    console.log('🔄 Initializing high-speed parallel Firestore synchronization...');

    const collections = [
      'users', 'otps', 'resets', 'pending_registrations', 'consents', 'projects', 'payments', 
      'messages', 'enquiries', 'tasks', 'leaves', 'payslips', 'feedbacks', 'deliveries', 'notifications', 'quotations', 'pricing_config'
    ];

    const results = await Promise.allSettled(
      collections.map(col => db.collection(col).get())
    );

    const [
      usersRes, otpsRes, resetsRes, pendingRegsRes, consentsRes, projectsRes, paymentsRes,
      messagesRes, enquiriesRes, tasksRes, leavesRes, payslipsRes, feedbacksRes, deliveriesRes, notificationsRes, quotationsRes, pricingConfigRes
    ] = results;

    // 1. Users
    if (usersRes.status === 'fulfilled' && !usersRes.value.empty) {
      localUsers = usersRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(USERS_FILE, localUsers);
      console.log(`✅ Synced ${localUsers.length} users from Firestore.`);
    } else if (usersRes.status === 'fulfilled' && usersRes.value.empty && localUsers.length > 0) {
      console.log('🌱 Seeding default users to Firestore...');
      const batch = db.batch();
      for (const u of localUsers) {
        batch.set(db.collection('users').doc(u.id), u);
      }
      batch.commit().catch(e => console.warn('User seed batch warning:', e.message));
    }

    // 2. OTPs
    if (otpsRes.status === 'fulfilled' && !otpsRes.value.empty) {
      localOTPs = otpsRes.value.docs.map(doc => {
        const data = doc.data();
        return {
          email: doc.id,
          ...data,
          expiresAt: data.expiresAt ? (data.expiresAt.toDate ? data.expiresAt.toDate().toISOString() : data.expiresAt) : '',
          cooldownUntil: data.cooldownUntil ? (data.cooldownUntil.toDate ? data.cooldownUntil.toDate().toISOString() : data.cooldownUntil) : ''
        };
      });
    }

    // 3. Resets
    if (resetsRes.status === 'fulfilled' && !resetsRes.value.empty) {
      localResets = resetsRes.value.docs.map(doc => {
        const data = doc.data();
        return {
          email: doc.id,
          ...data,
          expiresAt: data.expiresAt ? (data.expiresAt.toDate ? data.expiresAt.toDate().toISOString() : data.expiresAt) : ''
        };
      });
    }

    // 3.5 Pending Google Registrations
    if (pendingRegsRes.status === 'fulfilled' && !pendingRegsRes.value.empty) {
      localPendingRegs = pendingRegsRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(PENDING_REGS_FILE, localPendingRegs);
    }

    // 3.6 Consent Records
    if (consentsRes.status === 'fulfilled' && !consentsRes.value.empty) {
      localConsents = consentsRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(CONSENTS_FILE, localConsents);
    }

    // 4. Projects
    if (projectsRes.status === 'fulfilled' && !projectsRes.value.empty) {
      localProjects = projectsRes.value.docs.map(doc => doc.data());
      writeJsonFile(PROJECTS_FILE, localProjects);
      console.log(`✅ Synced ${localProjects.length} projects from Firestore.`);
    }

    // 5. Payments
    if (paymentsRes.status === 'fulfilled' && !paymentsRes.value.empty) {
      localPayments = paymentsRes.value.docs.map(doc => {
        const data = doc.data();
        return {
          ...data,
          date: data.date ? (data.date.toDate ? data.date.toDate() : new Date(data.date)) : new Date()
        };
      });
      writeJsonFile(PAYMENTS_FILE, localPayments);
      console.log(`✅ Synced ${localPayments.length} payments from Firestore.`);
    }

    // 6. Messages
    if (messagesRes.status === 'fulfilled' && !messagesRes.value.empty) {
      localMessages = messagesRes.value.docs.map(doc => {
        const data = doc.data();
        return {
          ...data,
          timestamp: data.timestamp ? (data.timestamp.toDate ? data.timestamp.toDate() : new Date(data.timestamp)) : new Date()
        };
      });
      writeJsonFile(MESSAGES_FILE, localMessages);
      console.log(`✅ Synced ${localMessages.length} messages from Firestore.`);
    }

    // 7. Enquiries
    if (enquiriesRes.status === 'fulfilled' && !enquiriesRes.value.empty) {
      localEnquiries = enquiriesRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(ENQUIRIES_FILE, localEnquiries);
    }

    // 8. Tasks
    if (tasksRes.status === 'fulfilled' && !tasksRes.value.empty) {
      localTasks = tasksRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(TASKS_FILE, localTasks);
    }

    // 9. Leaves
    if (leavesRes.status === 'fulfilled' && !leavesRes.value.empty) {
      localLeaves = leavesRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(LEAVES_FILE, localLeaves);
    }

    // 10. Payslips
    if (payslipsRes.status === 'fulfilled' && !payslipsRes.value.empty) {
      localPayslips = payslipsRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(PAYSLIPS_FILE, localPayslips);
    }

    // 11. Feedbacks
    if (feedbacksRes.status === 'fulfilled' && !feedbacksRes.value.empty) {
      localFeedbacks = feedbacksRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(FEEDBACKS_FILE, localFeedbacks);
    }

    // 12. Deliveries
    if (deliveriesRes && deliveriesRes.status === 'fulfilled' && !deliveriesRes.value.empty) {
      localDeliveries = deliveriesRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(DELIVERIES_FILE, localDeliveries);
    }

    // 13. Notifications
    if (notificationsRes && notificationsRes.status === 'fulfilled' && !notificationsRes.value.empty) {
      localNotifications = notificationsRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(NOTIFICATIONS_FILE, localNotifications);
    }

    // 14. Quotations
    if (quotationsRes && quotationsRes.status === 'fulfilled' && !quotationsRes.value.empty) {
      localQuotations = quotationsRes.value.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      writeJsonFile(QUOTATIONS_FILE, localQuotations);
    }

    // 15. Pricing Config
    if (pricingConfigRes && pricingConfigRes.status === 'fulfilled' && !pricingConfigRes.value.empty) {
      const cfgDoc = pricingConfigRes.value.docs.find(d => d.id === 'default') || pricingConfigRes.value.docs[0];
      if (cfgDoc) {
        localPricingConfig = { id: cfgDoc.id, ...cfgDoc.data() };
        writeJsonFile(PRICING_CONFIG_FILE, localPricingConfig);
      }
    }

    console.log('⚡ High-Speed Firestore Synchronization Completed (Zero Latency Active).');
  } catch (err) {
    console.error('❌ Error during Firestore synchronization:', err.message);
  }
};

// High-Performance Zero-Latency Database API
const dbHelper = {
  users: {
    find: async () => localUsers,
    getAll: async () => localUsers,
    findOne: async (field, value) => {
      if (value === undefined || value === null) return null;
      const target = typeof value === 'string' ? value.trim().toLowerCase() : value;
      const localMatch = localUsers.find(u => {
        const val = u[field];
        if (typeof val === 'string' && typeof target === 'string') {
          return val.trim().toLowerCase() === target;
        }
        return val === target;
      });
      if (localMatch) return localMatch;

      if (db && typeof target === 'string') {
        try {
          if (field === 'email' || field === 'id') {
            const docSnap = await db.collection('users').doc(target).get();
            if (docSnap.exists) {
              const found = { id: docSnap.id, ...docSnap.data() };
              localUsers.push(found);
              return found;
            }
          }
          const snap = await db.collection('users').where(field, '==', typeof value === 'string' ? value.trim() : value).limit(1).get();
          if (!snap.empty) {
            const doc = snap.docs[0];
            const found = { id: doc.id, ...doc.data() };
            localUsers.push(found);
            return found;
          }
        } catch (e) {
          console.warn('Firestore users findOne fallback error:', e.message);
        }
      }
      return null;
    },
    findById: async (id) => {
      if (!id) return null;
      const target = String(id).trim().toLowerCase();
      const localMatch = localUsers.find(u => 
        (u.id && String(u.id).trim().toLowerCase() === target) ||
        (u.email && String(u.email).trim().toLowerCase() === target)
      );
      if (localMatch) return localMatch;

      if (db) {
        try {
          const docSnap = await db.collection('users').doc(String(id).trim()).get();
          if (docSnap.exists) {
            const found = { id: docSnap.id, ...docSnap.data() };
            localUsers.push(found);
            return found;
          }
          const lowerSnap = await db.collection('users').doc(target).get();
          if (lowerSnap.exists) {
            const found = { id: lowerSnap.id, ...lowerSnap.data() };
            localUsers.push(found);
            return found;
          }
        } catch (e) {
          console.warn('Firestore users findById fallback error:', e.message);
        }
      }
      return null;
    },
    save: async (id, userData) => {
      const targetId = (id || '').trim().toLowerCase();
      const existingIdx = localUsers.findIndex(u => 
        (u.id && u.id.trim().toLowerCase() === targetId) ||
        (u.email && u.email.trim().toLowerCase() === targetId)
      );
      const dataToSave = { id, ...userData };
      if (existingIdx !== -1) {
        localUsers[existingIdx] = dataToSave;
      } else {
        localUsers.push(dataToSave);
      }
      writeJsonFile(USERS_FILE, localUsers);
      if (db) {
        try {
          await db.collection('users').doc(id).set(dataToSave, { merge: true });
        } catch (e) {
          console.warn('Firestore users sync error:', e.message);
        }
      }
    },
    delete: async (id) => {
      const targetId = String(id || '').trim().toLowerCase();
      if (!targetId) return false;
      const beforeLen = localUsers.length;
      localUsers = localUsers.filter(
        (u) => String(u.id || '').trim().toLowerCase() !== targetId
      );
      writeJsonFile(USERS_FILE, localUsers);
      if (db) {
        try {
          await db.collection('users').doc(String(id).trim()).delete();
        } catch (e) {
          console.warn('Firestore users delete error:', e.message);
        }
      }
      return localUsers.length < beforeLen;
    }
  },
  pendingRegistrations: {
    findByTokenHash: async (tokenHash) => {
      if (!tokenHash) return null;
      const localMatch = localPendingRegs.find(r => r.tokenHash === tokenHash);
      if (localMatch) return { ...localMatch };
      if (db) {
        try {
          const docSnap = await db.collection('pending_registrations').doc(tokenHash).get();
          if (docSnap.exists) {
            const found = { id: docSnap.id, ...docSnap.data() };
            localPendingRegs.push(found);
            return { ...found };
          }
        } catch (e) {
          console.warn('Firestore pendingRegistrations lookup error:', e.message);
        }
      }
      return null;
    },
    save: async (tokenHash, record) => {
      const now = Date.now();
      localPendingRegs = localPendingRegs.filter(r => !r.expiresAt || new Date(r.expiresAt).getTime() > now || r.tokenHash === tokenHash);
      const dataToSave = { id: tokenHash, tokenHash, ...record };
      const idx = localPendingRegs.findIndex(r => r.tokenHash === tokenHash);
      if (idx !== -1) {
        localPendingRegs[idx] = dataToSave;
      } else {
        localPendingRegs.push(dataToSave);
      }
      writeJsonFile(PENDING_REGS_FILE, localPendingRegs);
      if (db) {
        try {
          await db.collection('pending_registrations').doc(tokenHash).set(dataToSave);
        } catch (e) {
          console.warn('Firestore pendingRegistrations save error:', e.message);
        }
      }
    },
    consume: async (tokenHash) => {
      if (!tokenHash) return false;
      if (db) {
        try {
          const docRef = db.collection('pending_registrations').doc(tokenHash);
          const consumedInTx = await db.runTransaction(async (tx) => {
            const snap = await tx.get(docRef);
            if (!snap.exists) return false;
            const data = snap.data();
            if (data.used) return false;
            if (data.expiresAt && new Date(data.expiresAt).getTime() <= Date.now()) return false;
            tx.update(docRef, { used: true, usedAt: new Date().toISOString() });
            return true;
          });
          if (consumedInTx) {
            const idx = localPendingRegs.findIndex(r => r.tokenHash === tokenHash);
            if (idx !== -1) {
              localPendingRegs[idx] = { ...localPendingRegs[idx], used: true, usedAt: new Date().toISOString() };
              writeJsonFile(PENDING_REGS_FILE, localPendingRegs);
            }
          }
          return consumedInTx;
        } catch (e) {
          console.warn('Firestore pendingRegistrations tx consume error:', e.message);
        }
      }
      const idx = localPendingRegs.findIndex(r => r.tokenHash === tokenHash);
      if (idx === -1) return false;
      if (localPendingRegs[idx].used) return false;
      const now = Date.now();
      if (localPendingRegs[idx].expiresAt && new Date(localPendingRegs[idx].expiresAt).getTime() <= now) {
        return false;
      }
      localPendingRegs[idx] = {
        ...localPendingRegs[idx],
        used: true,
        usedAt: new Date(now).toISOString()
      };
      writeJsonFile(PENDING_REGS_FILE, localPendingRegs);
      return true;
    },
    getAll: async () => localPendingRegs
  },
  consents: {
    findByUserId: async (userId) => {
      if (!userId) return [];
      const target = String(userId).trim().toLowerCase();
      return localConsents.filter(c => c.userId && String(c.userId).trim().toLowerCase() === target);
    },
    save: async (consentRecord) => {
      const id = consentRecord.id || `consent_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const dataToSave = { id, ...consentRecord };
      localConsents.push(dataToSave);
      writeJsonFile(CONSENTS_FILE, localConsents);
      if (db) {
        db.collection('consents').doc(id).set(dataToSave).catch(e => console.warn('Async Firestore consents sync error:', e.message));
      }
      return dataToSave;
    },
    getAll: async () => localConsents
  },
  projects: {
    find: async () => localProjects,
    findOne: async (field, value) => {
      if (value === undefined || value === null) return null;
      const target = typeof value === 'string' ? value.trim().toLowerCase() : value;
      return localProjects.find(p => {
        const val = p[field];
        if (typeof val === 'string' && typeof target === 'string') {
          return val.trim().toLowerCase() === target;
        }
        return val === target;
      }) || null;
    },
    save: async (id, projectData) => {
      const existingIdx = localProjects.findIndex(p => p.id === id);
      if (existingIdx !== -1) {
        localProjects[existingIdx] = projectData;
      } else {
        localProjects.push(projectData);
      }
      writeJsonFile(PROJECTS_FILE, localProjects);
      broadcast('projects');
      if (db) {
        db.collection('projects').doc(id).set(projectData).catch(e => console.warn('Async Firestore projects sync error:', e.message));
      }
    }
  },
  payments: {
    find: async () => localPayments,
    save: async (id, paymentData) => {
      const existingIdx = localPayments.findIndex(p => p.id === id);
      if (existingIdx !== -1) {
        localPayments[existingIdx] = paymentData;
      } else {
        localPayments.push(paymentData);
      }
      writeJsonFile(PAYMENTS_FILE, localPayments);
      broadcast('payments');
      if (db) {
        db.collection('payments').doc(id).set(paymentData).catch(e => console.warn('Async Firestore payments sync error:', e.message));
      }
    }
  },
  messages: {
    find: async () => localMessages,
    save: async (id, messageData) => {
      const existingIdx = localMessages.findIndex(m => m.id === id);
      if (existingIdx !== -1) {
        localMessages[existingIdx] = messageData;
      } else {
        localMessages.push(messageData);
      }
      writeJsonFile(MESSAGES_FILE, localMessages);
      broadcast('messages');
      if (db) {
        try {
          db.collection('messages').doc(id).set(messageData).catch(e => console.warn('Async Firestore messages sync error:', e.message));
        } catch (e) {
          console.warn('Firestore messages sync validation error:', e.message);
        }
      }
    }
  },
  otps: {
    findOne: async (email) => {
      if (!email) return null;
      const target = email.trim().toLowerCase();
      const local = localOTPs.find(o => o.email && o.email.trim().toLowerCase() === target);
      if (local) {
        return {
          ...local,
          expiresAt: local.expiresAt ? new Date(local.expiresAt) : null,
          cooldownUntil: local.cooldownUntil ? new Date(local.cooldownUntil) : null
        };
      }
      return null;
    },
    save: async (email, otpData) => {
      const target = email.trim().toLowerCase();
      const dataToSave = { email: target, ...otpData };
      const existingIdx = localOTPs.findIndex(o => o.email && o.email.trim().toLowerCase() === target);
      if (existingIdx !== -1) {
        localOTPs[existingIdx] = dataToSave;
      } else {
        localOTPs.push(dataToSave);
      }
      writeJsonFile(OTPs_FILE, localOTPs);
      if (db) {
        db.collection('otps').doc(target).set(otpData).catch(e => console.warn('Async Firestore otps sync error:', e.message));
      }
    },
    delete: async (email) => {
      const target = (email || '').trim().toLowerCase();
      localOTPs = localOTPs.filter(o => !(o.email && o.email.trim().toLowerCase() === target));
      writeJsonFile(OTPs_FILE, localOTPs);
      if (db) {
        db.collection('otps').doc(target).delete().catch(() => {});
      }
    }
  },
  resets: {
    findOne: async (email) => {
      if (!email) return null;
      const target = email.trim().toLowerCase();
      const local = localResets.find(r => r.email && r.email.trim().toLowerCase() === target);
      if (local) {
        return {
          ...local,
          expiresAt: local.expiresAt ? new Date(local.expiresAt) : null
        };
      }
      return null;
    },
    save: async (email, resetData) => {
      const target = email.trim().toLowerCase();
      const dataToSave = { email: target, ...resetData };
      const existingIdx = localResets.findIndex(r => r.email && r.email.trim().toLowerCase() === target);
      if (existingIdx !== -1) {
        localResets[existingIdx] = dataToSave;
      } else {
        localResets.push(dataToSave);
      }
      writeJsonFile(RESETS_FILE, localResets);
      if (db) {
        db.collection('resets').doc(target).set(resetData).catch(e => console.warn('Async Firestore resets sync error:', e.message));
      }
    },
    delete: async (email) => {
      const target = (email || '').trim().toLowerCase();
      localResets = localResets.filter(r => !(r.email && r.email.trim().toLowerCase() === target));
      writeJsonFile(RESETS_FILE, localResets);
      if (db) {
        db.collection('resets').doc(target).delete().catch(() => {});
      }
    }
  },
  enquiries: {
    find: async () => localEnquiries,
    save: async (id, enquiryData) => {
      const existingIdx = localEnquiries.findIndex(e => e.id === id);
      if (existingIdx !== -1) {
        localEnquiries[existingIdx] = enquiryData;
      } else {
        localEnquiries.push(enquiryData);
      }
      writeJsonFile(ENQUIRIES_FILE, localEnquiries);
      broadcast('enquiries');
      if (db) {
        db.collection('enquiries').doc(id).set(enquiryData).catch(e => console.warn('Async Firestore enquiries sync error:', e.message));
      }
    }
  },
  tasks: {
    find: async () => localTasks,
    findOne: async (field, value) => {
      if (value === undefined || value === null) return null;
      const target = typeof value === 'string' ? value.trim().toLowerCase() : value;
      return localTasks.find(t => {
        const val = t[field];
        if (typeof val === 'string' && typeof target === 'string') {
          return val.trim().toLowerCase() === target;
        }
        return val === target;
      }) || null;
    },
    save: async (id, taskData) => {
      const existingIdx = localTasks.findIndex(t => t.id === id);
      if (existingIdx !== -1) {
        localTasks[existingIdx] = taskData;
      } else {
        localTasks.push(taskData);
      }
      writeJsonFile(TASKS_FILE, localTasks);
      broadcast('tasks');
      if (db) {
        db.collection('tasks').doc(id).set(taskData).catch(e => console.warn('Async Firestore tasks sync error:', e.message));
      }
    }
  },
  deliveries: {
    find: async () => localDeliveries,
    findOne: async (field, value) => {
      if (value === undefined || value === null) return null;
      const target = typeof value === 'string' ? value.trim().toLowerCase() : value;
      return localDeliveries.find(d => {
        const val = d[field];
        if (typeof val === 'string' && typeof target === 'string') {
          return val.trim().toLowerCase() === target;
        }
        return val === target;
      }) || null;
    },
    save: async (id, deliveryData) => {
      const existingIdx = localDeliveries.findIndex(d => d.id === id);
      if (existingIdx !== -1) {
        localDeliveries[existingIdx] = deliveryData;
      } else {
        localDeliveries.push(deliveryData);
      }
      writeJsonFile(DELIVERIES_FILE, localDeliveries);
      broadcast('deliveries');
      if (db) {
        db.collection('deliveries').doc(id).set(deliveryData).catch(e => console.warn('Async Firestore deliveries sync error:', e.message));
      }
    }
  },
  notifications: {
    find: async () => localNotifications,
    save: async (id, notifData) => {
      const existingIdx = localNotifications.findIndex(n => n.id === id);
      if (existingIdx !== -1) {
        localNotifications[existingIdx] = notifData;
      } else {
        localNotifications.unshift(notifData);
        if (localNotifications.length > 500) {
          localNotifications = localNotifications.slice(0, 500);
        }
      }
      writeJsonFile(NOTIFICATIONS_FILE, localNotifications);
      broadcast('notifications');
      if (db) {
        db.collection('notifications').doc(id).set(notifData).catch(e => console.warn('Async Firestore notifications sync error:', e.message));
      }
    },
    saveAll: async (nextList) => {
      localNotifications = nextList;
      writeJsonFile(NOTIFICATIONS_FILE, localNotifications);
      broadcast('notifications');
    }
  },
  quotations: {
    find: async () => localQuotations,
    findOne: async (field, value) => {
      if (value === undefined || value === null) return null;
      const target = typeof value === 'string' ? value.trim().toLowerCase() : value;
      return localQuotations.find(q => {
        const val = q[field];
        if (typeof val === 'string' && typeof target === 'string') {
          return val.trim().toLowerCase() === target;
        }
        return val === target;
      }) || null;
    },
    save: async (id, quotationData) => {
      const idx = localQuotations.findIndex(q => q.id === id);
      if (idx !== -1) {
        localQuotations[idx] = quotationData;
      } else {
        localQuotations.unshift(quotationData);
      }
      writeJsonFile(QUOTATIONS_FILE, localQuotations);
      broadcast('quotations');
      if (db) {
        db.collection('quotations').doc(id).set(quotationData).catch(e => console.warn('Async Firestore quotations sync error:', e.message));
      }
    },
    delete: async (id) => {
      const targetId = String(id || '').trim().toLowerCase();
      if (!targetId) return false;
      const beforeLen = localQuotations.length;
      localQuotations = localQuotations.filter(
        (q) => String(q.id || '').trim().toLowerCase() !== targetId
      );
      writeJsonFile(QUOTATIONS_FILE, localQuotations);
      broadcast('quotations');
      if (db) {
        db.collection('quotations').doc(String(id).trim()).delete().catch(() => {});
      }
      return localQuotations.length < beforeLen;
    }
  },
  pricingConfig: {
    get: async () => localPricingConfig,
    save: async (configData) => {
      localPricingConfig = { ...configData, id: 'default', updatedAt: new Date().toISOString() };
      writeJsonFile(PRICING_CONFIG_FILE, localPricingConfig);
      if (db) {
        db.collection('pricing_config').doc('default').set(localPricingConfig).catch(e => console.warn('Async Firestore pricing_config sync error:', e.message));
      }
      return localPricingConfig;
    }
  },
  leaves: {
    find: async () => localLeaves,
    save: async (id, leaveData) => {
      const existingIdx = localLeaves.findIndex(l => l.id === id);
      if (existingIdx !== -1) {
        localLeaves[existingIdx] = leaveData;
      } else {
        localLeaves.push(leaveData);
      }
      writeJsonFile(LEAVES_FILE, localLeaves);
      broadcast('leaves');
      if (db) {
        db.collection('leaves').doc(id).set(leaveData).catch(e => console.warn('Async Firestore leaves sync error:', e.message));
      }
    }
  },
  payslips: {
    find: async () => localPayslips,
    save: async (id, payslipData) => {
      const existingIdx = localPayslips.findIndex(p => p.id === id);
      if (existingIdx !== -1) {
        localPayslips[existingIdx] = payslipData;
      } else {
        localPayslips.push(payslipData);
      }
      writeJsonFile(PAYSLIPS_FILE, localPayslips);
      broadcast('payslips');
      if (db) {
        db.collection('payslips').doc(id).set(payslipData).catch(e => console.warn('Async Firestore payslips sync error:', e.message));
      }
    }
  },
  feedbacks: {
    find: async () => localFeedbacks,
    save: async (id, feedbackData) => {
      const existingIdx = localFeedbacks.findIndex(f => f.id === id);
      if (existingIdx !== -1) {
        localFeedbacks[existingIdx] = feedbackData;
      } else {
        localFeedbacks.push(feedbackData);
      }
      writeJsonFile(FEEDBACKS_FILE, localFeedbacks);
      if (db) {
        db.collection('feedbacks').doc(id).set(feedbackData).catch(e => console.warn('Async Firestore feedbacks sync error:', e.message));
      }
    }
  },
  pushSubscriptions: {
    find: async () => localPushSubs,
    save: async (id, subData) => {
      const record = { id, ...subData };
      const idx = localPushSubs.findIndex(s => s.id === id);
      if (idx !== -1) localPushSubs[idx] = record;
      else localPushSubs.push(record);
      writeJsonFile(PUSH_SUBS_FILE, localPushSubs);
      if (db) {
        db.collection('push_subscriptions').doc(id).set(record).catch(e => console.warn('Async Firestore push_subscriptions sync error:', e.message));
      }
      return record;
    },
    delete: async (id) => {
      const before = localPushSubs.length;
      localPushSubs = localPushSubs.filter(s => s.id !== id);
      writeJsonFile(PUSH_SUBS_FILE, localPushSubs);
      if (db) {
        db.collection('push_subscriptions').doc(String(id)).delete().catch(() => {});
      }
      return localPushSubs.length < before;
    }
  },
  paymentSettings: {
    get: async () => ({ ...DEFAULT_PAYMENT_SETTINGS, ...(localPaymentSettings || {}) }),
    save: async (data) => {
      localPaymentSettings = {
        ...DEFAULT_PAYMENT_SETTINGS,
        ...(localPaymentSettings || {}),
        ...data,
        id: 'default',
        advancePercent: 40,
        updatedAt: new Date().toISOString()
      };
      writeJsonFile(PAYMENT_SETTINGS_FILE, localPaymentSettings);
      broadcast('payments');
      if (db) {
        db.collection('payment_settings').doc('default').set(localPaymentSettings).catch(e => console.warn('Async Firestore payment_settings sync error:', e.message));
      }
      return localPaymentSettings;
    }
  }
};

module.exports = {
  db,
  auth,
  bucket,
  dbHelper,
  initializeFirestoreSync
};
