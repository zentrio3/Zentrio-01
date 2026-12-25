export const COUNTRIES = [
  'India',
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'Germany',
  'France',
  'United Arab Emirates',
  'Singapore',
  'Japan',
  'Saudi Arabia',
  'Qatar',
  'Netherlands',
  'Switzerland',
  'Brazil',
  'South Africa',
  'New Zealand',
  'Malaysia',
  'Spain'
];

export type AccountType = 'individual' | 'organization';

export interface RegistrationValidationErrors {
  name?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  mobile?: string;
  country?: string;
  accountType?: string;
  organization?: string;
  photoURL?: string;
  password?: string;
  confirmPassword?: string;
  termsAccepted?: string;
  privacyAcknowledged?: string;
}

export const isValidEmailFormat = (email: string): boolean => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
};

export const isValidPhoneNumber = (phone: string): boolean => {
  const cleaned = phone.trim();
  if (!/^[+\d()\s.-]+$/.test(cleaned)) return false;
  const digits = cleaned.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
};

export const getPasswordValidationError = (password: string): string | undefined => {
  if (!password) return 'Password is required.';
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include uppercase, lowercase, and numeric characters.';
  }
  return undefined;
};

export const getPasswordStrength = (password: string) => {
  if (!password) {
    return { score: 0, text: 'Too Short', color: '#cbd5e1' };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (score >= 4) return { score, text: 'Strong', color: '#10b981' };
  if (score >= 2) return { score, text: 'Medium', color: '#f59e0b' };
  return { score, text: 'Weak', color: '#ef4444' };
};

export const validateManualRegistrationForm = (data: {
  name: string;
  email: string;
  mobile: string;
  accountType: AccountType;
  organization: string;
  photoURL?: string;
  password: string;
  confirmPassword: string;
  termsAccepted: boolean;
  privacyAcknowledged: boolean;
}): RegistrationValidationErrors => {
  const errors: RegistrationValidationErrors = {};

  if (!data.name.trim() || data.name.trim().length < 2) {
    errors.name = 'Full name is required (at least 2 characters).';
  }
  if (!data.email.trim() || !isValidEmailFormat(data.email)) {
    errors.email = 'Please enter a valid email address.';
  }
  if (!data.mobile.trim() || !isValidPhoneNumber(data.mobile)) {
    errors.mobile = 'Please enter a valid phone number (7–15 digits).';
  }
  if (data.accountType === 'organization' && !data.organization.trim()) {
    errors.organization = 'Company or organization name is required for organization accounts.';
  }
  if (data.photoURL && data.photoURL.trim()) {
    try {
      const parsed = new URL(data.photoURL.trim());
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        errors.photoURL = 'Profile picture must be a valid http(s) URL.';
      }
    } catch {
      errors.photoURL = 'Profile picture must be a valid URL.';
    }
  }

  const pwdErr = getPasswordValidationError(data.password);
  if (pwdErr) errors.password = pwdErr;

  if (!data.confirmPassword) {
    errors.confirmPassword = 'Please confirm your password.';
  } else if (data.password !== data.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  if (!data.termsAccepted || !data.privacyAcknowledged) {
    const msg = 'You must agree to the Terms & Conditions and acknowledge the Privacy Policy to continue.';
    errors.termsAccepted = msg;
    errors.privacyAcknowledged = msg;
  }

  return errors;
};

export const validateGoogleCompletionForm = (data: {
  name?: string;
  firstName?: string;
  lastName?: string;
  mobile: string;
  country?: string;
  accountType: AccountType;
  organization: string;
  termsAccepted: boolean;
  privacyAcknowledged: boolean;
}): RegistrationValidationErrors => {
  const errors: RegistrationValidationErrors = {};

  if (data.firstName !== undefined || data.lastName !== undefined) {
    if (!data.firstName?.trim() || data.firstName.trim().length < 2) {
      errors.firstName = 'First name is required (at least 2 characters).';
    }
    if (!data.lastName?.trim()) {
      errors.lastName = 'Last name is required.';
    }
  } else if (!data.name?.trim() || data.name.trim().length < 2) {
    errors.name = 'Full name is required (at least 2 characters).';
  }
  if (data.country !== undefined && !data.country.trim()) {
    errors.country = 'Please select a country.';
  }
  if (!data.mobile.trim() || !isValidPhoneNumber(data.mobile)) {
    errors.mobile = 'Please enter a valid phone number (7–15 digits).';
  }
  if (data.accountType === 'organization' && !data.organization.trim()) {
    errors.organization = 'Company or organization name is required for organization accounts.';
  }
  if (!data.termsAccepted || !data.privacyAcknowledged) {
    const msg = 'You must agree to the Terms & Conditions and acknowledge the Privacy Policy to continue.';
    errors.termsAccepted = msg;
    errors.privacyAcknowledged = msg;
  }

  return errors;
};
