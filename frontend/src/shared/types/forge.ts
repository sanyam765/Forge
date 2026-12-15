export type OrgRole = 'OWNER' | 'MANAGER' | 'MEMBER' | 'VIEWER';

export type ProofLevel =
  | 'PEER_REVIEWED'
  | 'MACHINE_CHECKED'
  | 'INDEPENDENTLY_VERIFIED';

export interface OrganizationMembership {
  _id: string;
  name: string;
  role: OrgRole;
  department: string;
}

export interface ForgeUser {
  _id: string;
  name: string;
  email: string;
  role: 'student' | 'admin';
  emailVerified: boolean;
  mfaEnabled?: boolean;
  college?: string;
  skills: string[];
  bio?: string;
  organizations: OrganizationMembership[];
  ledProjectsCount: number;
  teamProjectsCount: number;
  isLeadOrAdmin: boolean;
  reputation?: number;
}

export interface TrialTerms {
  scope: string;
  durationDays: number;
  compensationType: 'PAID' | 'UNPAID';
  compensationAmount?: string;
}

export interface ProofReceipt {
  _id: string;
  receiptCode: string;
  taskTitle: string;
  projectTitle: string;
  contributorName: string;
  reviewerName: string;
  acceptanceCriteria: string[];
  diffText: string;
  diffStats: {
    filePath: string;
    additions: number;
    deletions: number;
  };
  testResult: {
    status: 'PENDING' | 'PASSED' | 'FAILED' | 'NOT_RUN';
    summary: string;
    ciRunUrl?: string;
    checkName?: string;
  };
  rubricFeedback: string;
  contributorExplanation: string;
  explainAnswers: Array<{ prompt: string; answer: string }>;
  aiUsed: boolean;
  aiDisclosure?: string;
  proofLevel: ProofLevel;
  awardedPoints: number;
  reversedPoints: number;
  netPoints: number;
  diminishingFactor: number;
  reciprocalFlagged: boolean;
  status: 'ACTIVE' | 'REVERSED' | 'DISPUTED';
  createdAt: string;
}

export interface StarterChallenge {
  key: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  points: number;
  language: string;
  description: string;
  acceptanceCriteria: string[];
  starterCode: string;
  clientTestsCode: string;
  explainPrompts: string[];
  completed?: boolean;
}
