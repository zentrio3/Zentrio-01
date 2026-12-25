/**
 * Centralized Legal Policy Version Management
 *
 * Update TERMS_VERSION / PRIVACY_VERSION when policy documents change.
 * Bump MIN_REQUIRED_TERMS_VERSION / MIN_REQUIRED_PRIVACY_VERSION ONLY for material
 * legal changes that require existing users to review and renew acceptance.
 * Minor editorial or typographical updates should not block existing users.
 */

const LEGAL_POLICIES = {
  terms: {
    currentVersion: process.env.TERMS_VERSION || '2026-12-01',
    minRequiredVersion: process.env.MIN_REQUIRED_TERMS_VERSION || '2026-08-01',
    effectiveDate: '2026-12-01',
    url: '/terms',
    title: 'Terms & Conditions',
    history: [
      {
        version: '2026-08-01',
        effectiveDate: '2026-08-01',
        requiresReacceptance: true,
        summary: 'Initial platform Terms & Conditions and registration consent baseline.'
      },
      {
        version: '2026-12-01',
        effectiveDate: '2026-12-01',
        requiresReacceptance: false,
        summary: 'Expanded platform role definitions, project delivery terms, and Indian legal alignment.'
      }
    ]
  },
  privacy: {
    currentVersion: process.env.PRIVACY_VERSION || '2026-12-01',
    minRequiredVersion: process.env.MIN_REQUIRED_PRIVACY_VERSION || '2026-08-01',
    effectiveDate: '2026-12-01',
    url: '/privacy',
    title: 'Privacy Policy',
    history: [
      {
        version: '2026-08-01',
        effectiveDate: '2026-08-01',
        requiresReacceptance: true,
        summary: 'Initial Privacy Policy and registration acknowledgement baseline.'
      },
      {
        version: '2026-12-01',
        effectiveDate: '2026-12-01',
        requiresReacceptance: false,
        summary: 'Aligned disclosures with India DPDP Act, 2023 and DPDP Rules, 2025.'
      }
    ]
  }
};

/**
 * Compare two YYYY-MM-DD or semver-like version strings.
 * Returns -1 if a < b, 0 if a === b, 1 if a > b.
 */
function comparePolicyVersions(a, b) {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  const partsA = String(a).split(/[.-]/).map((n) => parseInt(n, 10));
  const partsB = String(b).split(/[.-]/).map((n) => parseInt(n, 10));
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const va = Number.isNaN(partsA[i]) ? 0 : partsA[i];
    const vb = Number.isNaN(partsB[i]) ? 0 : partsB[i];
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

/**
 * Evaluate a user's stored legalAcceptance (or legacy termsConsent/privacyAcknowledgement)
 * against the active policy configuration. Never mutates or auto-accepts.
 */
function evaluateUserConsentStatus(user, policiesConfig = LEGAL_POLICIES) {
  const legal = user?.legalAcceptance || null;
  const legacyTerms = user?.termsConsent || null;
  const legacyPrivacy = user?.privacyAcknowledgement || null;

  const termsAccepted = Boolean(
    (legal && legal.termsAccepted === true) ||
    (legacyTerms && legacyTerms.accepted === true)
  );
  const privacyAcknowledged = Boolean(
    (legal && legal.privacyAcknowledged === true) ||
    (legacyPrivacy && legacyPrivacy.acknowledged === true)
  );

  const acceptedTermsVersion = legal?.termsVersion || legacyTerms?.version || null;
  const acceptedPrivacyVersion = legal?.privacyVersion || legacyPrivacy?.version || null;
  const acceptedAt = legal?.acceptedAt || legacyTerms?.timestamp || legacyPrivacy?.timestamp || null;
  const registrationMethod = legal?.registrationMethod || user?.provider || 'unknown';

  const reasons = [];
  if (!termsAccepted || !acceptedTermsVersion) {
    reasons.push('no_terms_acceptance_record');
  } else if (comparePolicyVersions(acceptedTermsVersion, policiesConfig.terms.minRequiredVersion) < 0) {
    reasons.push('terms_version_outdated');
  }

  if (!privacyAcknowledged || !acceptedPrivacyVersion) {
    reasons.push('no_privacy_acknowledgement_record');
  } else if (comparePolicyVersions(acceptedPrivacyVersion, policiesConfig.privacy.minRequiredVersion) < 0) {
    reasons.push('privacy_version_outdated');
  }

  const hasOutdatedNonBlockingUpdate =
    reasons.length === 0 &&
    (comparePolicyVersions(acceptedTermsVersion, policiesConfig.terms.currentVersion) < 0 ||
      comparePolicyVersions(acceptedPrivacyVersion, policiesConfig.privacy.currentVersion) < 0);

  return {
    hasRecordedConsent: termsAccepted && privacyAcknowledged,
    needsReacceptance: reasons.length > 0,
    hasMinorUpdate: hasOutdatedNonBlockingUpdate,
    reasons,
    currentAcceptance: termsAccepted || privacyAcknowledged
      ? {
          termsAccepted,
          privacyAcknowledged,
          termsVersion: acceptedTermsVersion,
          privacyVersion: acceptedPrivacyVersion,
          acceptedAt,
          registrationMethod
        }
      : null,
    activePolicies: {
      termsVersion: policiesConfig.terms.currentVersion,
      minRequiredTermsVersion: policiesConfig.terms.minRequiredVersion,
      termsEffectiveDate: policiesConfig.terms.effectiveDate,
      termsUrl: policiesConfig.terms.url,
      privacyVersion: policiesConfig.privacy.currentVersion,
      minRequiredPrivacyVersion: policiesConfig.privacy.minRequiredVersion,
      privacyEffectiveDate: policiesConfig.privacy.effectiveDate,
      privacyUrl: policiesConfig.privacy.url
    }
  };
}

module.exports = {
  LEGAL_POLICIES,
  comparePolicyVersions,
  evaluateUserConsentStatus
};
