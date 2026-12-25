export type UserRole = 'admin' | 'worker' | 'client';

export interface WorkspaceUser {
  id: string;
  username?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  email: string;
  role: UserRole | string;
  workerDesignation?: string;
  companyName?: string;
  organization?: string;
  mobile?: string;
  phoneNumber?: string;
  alternatePhone?: string;
  accountType?: string;
  designation?: string;
  industry?: string;
  country?: string;
  state?: string;
  city?: string;
  postalCode?: string;
  website?: string;
  linkedinProfile?: string;
  businessDescription?: string;
  preferences?: {
    language?: string;
    timezone?: string;
    currency?: string;
    emailNotifications?: {
      quotations?: boolean;
      projectUpdates?: boolean;
      billing?: boolean;
      securityAlerts?: boolean;
      marketing?: boolean;
    };
    projectNotifications?: {
      milestoneUpdates?: boolean;
      deliverablesReady?: boolean;
      chatMessages?: boolean;
    };
    privacy?: {
      showProfileInWorkspace?: boolean;
      allowAnalytics?: boolean;
    };
  };
  status?: string;
  provider?: string;
  emailVerified?: boolean;
  photoURL?: string;
  profilePicture?: string;
  avatar?: string;
  createdAt?: string;
}

export interface AttachmentFile {
  id?: string;
  fileName?: string;
  originalName?: string;
  name?: string;
  url: string;
  size?: number;
}

export interface Project {
  id: string;
  title: string;
  category: string;
  criticality?: string;
  description: string;
  techRequired?: string[];
  expectedAmount?: number;
  budget: number;
  deadline?: string;
  additionalNotes?: string;
  clientId: string;
  clientName?: string;
  clientCompany?: string;
  assignedWorkerId?: string;
  assignedWorkerName?: string;
  status: string;
  progress: number;
  milestones?: { id: string; title: string; status: string }[];
  deliverables?: { id: string; name: string; url: string; uploadedAt?: string }[];
  approvedDeliveries?: {
    id: string;
    title: string;
    description: string;
    version: number;
    liveUrl?: string;
    files: AttachmentFile[];
    approvedAt?: string;
  }[];
  createdAt?: string;
}

export interface TaskAssignment {
  id: string;
  projectId: string;
  projectTitle: string;
  workerId: string;
  workerIds?: string[];
  title: string;
  description?: string;
  instructions?: string;
  expectedDeliverables?: string;
  priority: string;
  deadline?: string;
  status: string;
  progress: number;
  deliveryCount?: number;
  createdAt?: string;
}

export interface Delivery {
  id: string;
  projectId: string;
  projectName?: string;
  assignmentId: string;
  assignmentTitle?: string;
  workerId: string;
  workerName?: string;
  version: number;
  title: string;
  description: string;
  completionNotes?: string;
  githubUrl?: string;
  liveUrl?: string;
  files: AttachmentFile[];
  status: string;
  feedback?: { id: string; action: string; message: string; byUserName: string; createdAt: string }[];
  submittedAt: string;
}

export interface Quotation {
  id: string;
  projectId?: string;
  userId: string;
  clientName?: string;
  clientEmail?: string;
  projectTitle: string;
  projectCategory?: string;
  category?: string;
  description?: string;
  criticality?: string;
  expectedAmount?: number;
  quotedAmount?: number;
  complexity?: string;
  selectedServices?: any[];
  selectedFeatures?: any[];
  optionalServices?: any[];
  breakdown?: { finalEstimatedAmount?: number; currency?: string; customQuote?: boolean };
  paymentPhases?: { phase: string; label: string; optional: boolean; amount: number }[];
  totalAmount?: number;
  finalAmount?: number;
  adminNotes?: string;
  clientFeedback?: string;
  validUntil?: string;
  status: string;
  createdAt: string;
}

export interface PaymentProof {
  url: string;
  fileName?: string;
  storageProvider?: string;
  utrReference?: string;
  note?: string;
  uploadedBy?: string;
  uploadedAt?: string;
}

export interface PaymentSettings {
  id?: string;
  upiId: string;
  upiUrl: string;
  accountHolder: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  qrImageUrl: string;
  notes: string;
  advancePercent?: number;
  updatedAt?: string;
}

export interface ProjectBillingSummary {
  projectId: string;
  projectTotal: number;
  advancePercent: number;
  advanceTarget: number;
  advancePaid: number;
  advanceDue: number;
  remainingPaid: number;
  corePaid: number;
  remainingDue: number;
  suggestedRemaining: number;
  optionalTotal: number;
  optionalPaid: number;
  totalObtained: number;
  grandTotalWithOptional: number;
  grandRemainingWithOptional: number;
}

export interface PaymentRecord {
  id: string;
  projectId?: string;
  projectTitle?: string;
  clientId?: string;
  clientName?: string;
  phase?: 'advance' | 'remaining' | 'per_change' | 'maintenance' | string;
  phaseLabel?: string;
  optional?: boolean;
  projectTotalSnapshot?: number;
  advancePercent?: number;
  description?: string;
  amount: number;
  paymentMethod?: string;
  status: string;
  invoiceNumber?: string;
  dueDate?: string;
  date?: string;
  proof?: PaymentProof;
  rejectionNote?: string;
  verifiedAt?: string;
}

export interface LeaveRequest {
  id: string;
  workerId: string;
  workerName: string;
  startDate: string;
  endDate: string;
  reason: string;
  type: string;
  status: string;
  createdAt?: string;
}

export interface Payslip {
  id: string;
  workerId: string;
  workerName: string;
  month: string;
  year: number;
  baseSalary: number;
  bonuses: number;
  deductions: number;
  netSalary: number;
  status: string;
  createdAt?: string;
}

export interface ChatAttachment {
  type: 'image' | 'audio';
  url: string;
  fileName?: string;
  mimeType?: string;
  size?: number;
  durationSec?: number;
  expiresAt?: string;
}

export interface ChatConversation {
  conversationId: string;
  clientEmail: string;
  clientName: string;
  lastMessage: string;
  lastMessageAt: string | null;
  lastSenderRole?: string;
  count: number;
}

export interface ChatMessage {
  id: string;
  conversationId?: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  recipientId: string;
  content: string;
  attachment?: ChatAttachment;
  timestamp: string;
}

export interface SystemNotification {
  id: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface EnquiryItem {
  id: string;
  name: string;
  email: string;
  company?: string;
  subject?: string;
  message: string;
  createdAt?: string;
}
