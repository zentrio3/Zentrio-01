export interface ProfileMissingField {
  key: string;
  label: string;
}

export interface ProfileCompletionResult {
  percentage: number;
  completedCount: number;
  totalCount: number;
  missingFields: ProfileMissingField[];
  quotationReady: boolean;
  missingQuotationFields: ProfileMissingField[];
}

export interface ProfileCompletableUser {
  name?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  emailVerified?: boolean;
  mobile?: string;
  phoneNumber?: string;
  accountType?: string;
  organization?: string;
  companyName?: string;
  country?: string;
  state?: string;
  city?: string;
}

export function computeProfileCompletion(user?: ProfileCompletableUser | null): ProfileCompletionResult {
  const u = user || {};
  const fullName = String(u.name || '').trim();
  const parts = fullName ? fullName.split(/\s+/) : [];
  const firstName = String(u.firstName ?? parts[0] ?? '').trim();
  const lastName = String(u.lastName ?? parts.slice(1).join(' ') ?? '').trim();
  const email = String(u.email || '').trim();
  const mobile = String(u.mobile || u.phoneNumber || '').trim();
  const accountType = String(u.accountType || 'individual').trim().toLowerCase();
  const organization = String(u.organization || u.companyName || '').trim();
  const country = String(u.country || '').trim();
  const state = String(u.state || '').trim();
  const city = String(u.city || '').trim();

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
    { key: 'city', label: 'City', filled: city.length >= 2 },
  ];

  const completedCount = mandatoryChecks.filter((c) => c.filled).length;
  const totalCount = mandatoryChecks.length;
  const percentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 100;
  const missingFields = mandatoryChecks.filter((c) => !c.filled).map(({ key, label }) => ({ key, label }));

  const quotationChecks = [
    { key: 'name', label: 'Customer Name', filled: firstName.length >= 1 || fullName.length >= 2 },
    { key: 'email', label: 'Verified Email Address', filled: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) },
    { key: 'mobile', label: 'Phone Number', filled: mobile.replace(/\D/g, '').length >= 7 },
    ...(accountType === 'organization'
      ? [{ key: 'organization', label: 'Organization Name', filled: organization.length >= 2 }]
      : []),
  ];
  const missingQuotationFields = quotationChecks.filter((c) => !c.filled).map(({ key, label }) => ({ key, label }));

  return {
    percentage,
    completedCount,
    totalCount,
    missingFields,
    quotationReady: missingQuotationFields.length === 0,
    missingQuotationFields,
  };
}
