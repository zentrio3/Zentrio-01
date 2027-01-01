const express = require('express');
const bcrypt = require('bcryptjs');
const { dbHelper } = require('../../database/db');
const { csrfCheck, writeAuditLog } = require('../../middleware/security');
const { LEGAL_POLICIES, evaluateUserConsentStatus } = require('../../config/legalPolicies');
const { sanitizeUserResponse } = require('../../utils/userProfile');
const {
  resolveAuthenticatedUser,
  validateExplicitConsent,
  resolvePresentedVersions,
  recordUserConsents
} = require('../../services/authService');

const router = express.Router();

// Public: Current legal policy versions and metadata
router.get('/legal-policies', (req, res) => {
  return res.json({
    success: true,
    policies: {
      terms: {
        version: LEGAL_POLICIES.terms.currentVersion,
        minRequiredVersion: LEGAL_POLICIES.terms.minRequiredVersion,
        effectiveDate: LEGAL_POLICIES.terms.effectiveDate,
        url: LEGAL_POLICIES.terms.url,
        title: LEGAL_POLICIES.terms.title
      },
      privacy: {
        version: LEGAL_POLICIES.privacy.currentVersion,
        minRequiredVersion: LEGAL_POLICIES.privacy.minRequiredVersion,
        effectiveDate: LEGAL_POLICIES.privacy.effectiveDate,
        url: LEGAL_POLICIES.privacy.url,
        title: LEGAL_POLICIES.privacy.title
      }
    }
  });
});

// Authenticated: View user's consent status and non-sensitive consent history
router.get('/consent-status', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req, res);
    if (!user) return;

    const status = evaluateUserConsentStatus(user);
    const rawHistory = await dbHelper.consents.findByUserId(user.id || user.email);
    const consentHistory = (Array.isArray(rawHistory) ? rawHistory : [])
      .map((entry) => ({
        id: entry.id,
        consentType: entry.consentType,
        accepted: entry.accepted === true,
        version: entry.version || null,
        timestamp: entry.timestamp || null,
        registrationMethod: entry.registrationMethod || entry.provider || 'unknown'
      }))
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

    return res.json({
      success: true,
      ...status,
      deletionRequestedAt: user.deletionRequestedAt || null,
      consentHistory
    });
  } catch (error) {
    console.error('Consent status error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve consent status.' });
  }
});

// Authenticated: Accept or renew acceptance of current legal policies
router.post('/accept-policies', csrfCheck, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req, res);
    if (!user) return;

    const body = req.body || {};
    const consentErr = validateExplicitConsent(body);
    if (consentErr) {
      return res.status(400).json({ success: false, field: consentErr.field, message: consentErr.message });
    }

    const presentedVersions = resolvePresentedVersions(body);
    const registrationMethod = user.legalAcceptance?.registrationMethod || user.provider || 'existing_account_renewal';
    const { legalAcceptance, termsConsent, privacyAcknowledgement } = await recordUserConsents(
      user.id || user.email,
      user.email,
      registrationMethod,
      presentedVersions
    );

    const priorHistory = Array.isArray(user.legalAcceptanceHistory) ? [...user.legalAcceptanceHistory] : [];
    if (user.legalAcceptance && priorHistory.length === 0) {
      priorHistory.push(user.legalAcceptance);
    }
    priorHistory.push(legalAcceptance);

    user.legalAcceptance = legalAcceptance;
    user.legalAcceptanceHistory = priorHistory;
    user.termsConsent = termsConsent;
    user.privacyAcknowledgement = privacyAcknowledgement;

    await dbHelper.users.save(user.id || user.email, user);
    await writeAuditLog(
      user.id || user.email,
      user.email,
      'POLICY_CONSENT_ACCEPTED',
      `Accepted Terms v${legalAcceptance.termsVersion} & Privacy v${legalAcceptance.privacyVersion}`,
      req
    );

    return res.json({
      success: true,
      message: 'Policy acceptance recorded successfully.',
      user: sanitizeUserResponse(user),
      legalStatus: evaluateUserConsentStatus(user)
    });
  } catch (error) {
    console.error('Accept policies error:', error);
    return res.status(500).json({ success: false, message: 'Failed to record policy acceptance.' });
  }
});

// Authenticated: Record withdrawal of optional/non-essential consent
router.post('/withdraw-consent', csrfCheck, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req, res);
    if (!user) return;

    const scope = typeof req.body?.scope === 'string' ? req.body.scope.trim() : 'optional_communications';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
    const nowIso = new Date().toISOString();

    await dbHelper.consents.save({
      userId: user.id || user.email,
      email: user.email,
      consentType: `withdrawal_${scope}`,
      accepted: false,
      timestamp: nowIso,
      version: LEGAL_POLICIES.privacy.currentVersion,
      provider: user.provider || 'local',
      registrationMethod: 'user_withdrawal',
      reason
    });

    await writeAuditLog(
      user.id || user.email,
      user.email,
      'CONSENT_WITHDRAWAL_RECORDED',
      `Recorded consent withdrawal for scope: ${scope}`,
      req
    );

    return res.json({
      success: true,
      message: 'Your consent preference update has been recorded. Essential processing required for active services can only be terminated via account deletion.',
      recordedAt: nowIso
    });
  } catch (error) {
    console.error('Withdraw consent error:', error);
    return res.status(500).json({ success: false, message: 'Failed to record consent withdrawal.' });
  }
});

// Authenticated: Request account deletion
router.post('/request-deletion', csrfCheck, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req, res);
    if (!user) return;

    const confirmEmail = String(req.body?.confirmEmail || '').trim().toLowerCase();
    const currentPassword = String(req.body?.currentPassword || '');
    if (!confirmEmail || confirmEmail !== String(user.email || '').trim().toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: 'Please enter your exact account email address to confirm the deletion request.'
      });
    }
    if (user.password) {
      if (!currentPassword) {
        return res.status(400).json({ success: false, message: 'Current password is required to confirm an account deletion request.' });
      }
      const passwordOk = await bcrypt.compare(currentPassword, user.password);
      if (!passwordOk) {
        return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
      }
    }

    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
    const nowIso = new Date().toISOString();

    user.deletionRequestedAt = nowIso;
    user.deletionRequestReason = reason;
    await dbHelper.users.save(user.id || user.email, user);

    await writeAuditLog(
      user.id || user.email,
      user.email,
      'ACCOUNT_DELETION_REQUESTED',
      reason ? `User requested account deletion: ${reason}` : 'User requested account deletion',
      req
    );

    return res.json({
      success: true,
      message: 'Your account deletion request has been logged. Our privacy team will process erasure of non-mandatory personal data subject to applicable legal retention obligations.',
      deletionRequestedAt: nowIso
    });
  } catch (error) {
    console.error('Account deletion request error:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit account deletion request.' });
  }
});

module.exports = router;
