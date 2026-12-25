const { evaluateUserConsentStatus } = require('../config/legalPolicies');

const DEFAULT_PREFERENCES = {
  language: 'en',
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  emailNotifications: {
    quotations: true,
    projectUpdates: true,
    billing: true,
    securityAlerts: true,
    marketing: false
  },
  projectNotifications: {
    milestoneUpdates: true,
    deliverablesReady: true,
    chatMessages: true
  },
  privacy: {
    showProfileInWorkspace: true,
    allowAnalytics: true
  }
};

const mergePreferences = (existing = {}, incoming = {}) => ({
  language: typeof incoming.language === 'string' && incoming.language.trim() ? incoming.language.trim() : (existing.language || DEFAULT_PREFERENCES.language),
  timezone: typeof incoming.timezone === 'string' && incoming.timezone.trim() ? incoming.timezone.trim() : (existing.timezone || DEFAULT_PREFERENCES.timezone),
  currency: typeof incoming.currency === 'string' && incoming.currency.trim() ? incoming.currency.trim() : (existing.currency || DEFAULT_PREFERENCES.currency),
  emailNotifications: {
    ...DEFAULT_PREFERENCES.emailNotifications,
    ...(existing.emailNotifications || {}),
    ...(incoming.emailNotifications || {})
  },
  projectNotifications: {
    ...DEFAULT_PREFERENCES.projectNotifications,
    ...(existing.projectNotifications || {}),
    ...(incoming.projectNotifications || {})
  },
  privacy: {
    ...DEFAULT_PREFERENCES.privacy,
    ...(existing.privacy || {}),
    ...(incoming.privacy || {})
  }
});

const computeProfileCompletion = (user = {}) => {
  const firstName = String(user.firstName || (user.name ? String(user.name).split(/\s+/)[0] : '') || '').trim();
  const lastName = String(user.lastName || (user.name ? String(user.name).split(/\s+/).slice(1).join(' ') : '') || '').trim();
  const email = String(user.email || '').trim();
  const mobile = String(user.mobile || user.phoneNumber || '').trim();
  const accountType = String(user.accountType || 'individual').trim().toLowerCase();
  const organization = String(user.organization || user.companyName || '').trim();
  const country = String(user.country || '').trim();
  const state = String(user.state || '').trim();
  const city = String(user.city || '').trim();

  const mandatoryChecks = [
    { key: 'firstName', label: 'First Name', filled: firstName.length >= 1 },
    { key: 'lastName', label: 'Last Name', filled: lastName.length >= 1 },
    { key: 'email', label: 'Email Address', filled: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) },
    { key: 'mobile', label: 'Phone Number', filled: mobile.replace(/\D/g, '').length >= 7 },
    { key: 'accountType', label: 'Account Type', filled: accountType === 'individual' || accountType === 'organization' },
    ...(accountType === 'organization'
      ? [{ key: 'organization', label: 'Organization Name', filled: organization.length >= 2 }]
      : []),
    { key: 'country', label: 'Country', filled: country.length >= 2 },
    { key: 'state', label: 'State', filled: state.length >= 2 },
    { key: 'city', label: 'City', filled: city.length >= 2 }
  ];

  const completedCount = mandatoryChecks.filter((c) => c.filled).length;
  const totalCount = mandatoryChecks.length;
  const percentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 100;
  const missingFields = mandatoryChecks.filter((c) => !c.filled).map(({ key, label }) => ({ key, label }));

  const quotationChecks = [
    { key: 'name', label: 'Customer Name', filled: firstName.length >= 1 || String(user.name || '').trim().length >= 2 },
    { key: 'email', label: 'Verified Email Address', filled: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) },
    { key: 'mobile', label: 'Phone Number', filled: mobile.replace(/\D/g, '').length >= 7 },
    ...(accountType === 'organization'
      ? [{ key: 'organization', label: 'Organization Name', filled: organization.length >= 2 }]
      : [])
  ];
  const missingQuotationFields = quotationChecks.filter((c) => !c.filled).map(({ key, label }) => ({ key, label }));

  return {
    percentage,
    completedCount,
    totalCount,
    missingFields,
    quotationReady: missingQuotationFields.length === 0,
    missingQuotationFields
  };
};

const sanitizeUserResponse = (user = {}) => {
  const fullName = String(user.name || user.username || '').trim();
  const parts = fullName ? fullName.split(/\s+/) : [];
  const firstName = user.firstName !== undefined ? String(user.firstName) : (parts[0] || '');
  const lastName = user.lastName !== undefined ? String(user.lastName) : (parts.slice(1).join(' ') || '');
  const photo = user.photoURL || user.profilePicture || user.avatar || '';
  const org = user.organization || user.companyName || '';
  const phone = user.mobile || user.phoneNumber || '';

  return {
    id: user.id || user.email,
    username: user.username || fullName,
    name: fullName || `${firstName} ${lastName}`.trim(),
    firstName,
    lastName,
    email: user.email || '',
    emailVerified: user.emailVerified === true,
    googleSub: user.googleId || user.googleSub || '',
    googleConnected: Boolean(user.googleId || user.googleSub || user.provider === 'google'),
    hasPassword: Boolean(user.password),
    photoURL: photo,
    profilePicture: photo,
    avatar: photo,
    provider: user.provider || 'local',
    role: user.role || 'client',
    status: user.status === 'inactive' ? 'inactive' : 'active',
    workerDesignation: user.workerDesignation || '',
    accountType: user.accountType || 'individual',
    companyName: org,
    organization: org,
    designation: user.designation || '',
    industry: user.industry || '',
    mobile: phone,
    phoneNumber: phone,
    alternatePhone: user.alternatePhone || '',
    country: user.country || '',
    state: user.state || '',
    city: user.city || '',
    postalCode: user.postalCode || '',
    website: user.website || '',
    linkedinProfile: user.linkedinProfile || '',
    businessDescription: user.businessDescription || '',
    preferences: mergePreferences(user.preferences || {}, {}),
    profileCompletion: computeProfileCompletion(user),
    registrationCompleted: user.registrationCompleted !== false,
    legalAcceptance: user.legalAcceptance || null,
    legalStatus: evaluateUserConsentStatus(user),
    termsConsent: user.termsConsent || null,
    privacyAcknowledgement: user.privacyAcknowledgement || null,
    deletionRequestedAt: user.deletionRequestedAt || null,
    createdAt: user.createdAt || null,
    lastLogin: user.lastLogin || null,
    lastLoginAt: user.lastLoginAt || user.lastLogin || null
  };
};

module.exports = {
  DEFAULT_PREFERENCES,
  mergePreferences,
  computeProfileCompletion,
  sanitizeUserResponse
};
