export type TrustZoneId = 'untrusted' | 'server' | 'data' | 'external-ai';

export interface ArchitectureLayer {
  id: string;
  label: string;
  shortTitle: string;
  zone: TrustZoneId;
  zoneLabel: string;
  phase: string;
  summary: string;
  beginnerAnalogy: string;
  responsibilities: string[];
  securityRules: string[];
  communicatesWith: string[];
  technologies: string[];
}

export interface DataFlowStep {
  id: number;
  title: string;
  from: string;
  to: string;
  description: string;
  guardrail: string;
}

export type DatabaseDomainId =
  | 'identity'
  | 'academic'
  | 'templates'
  | 'grading'
  | 'assessment'
  | 'results';

export interface PlannedTable {
  name: string;
  purpose: string;
  isolationKey: string;
  historyPolicy: string;
}

export interface DatabaseDomain {
  id: DatabaseDomainId;
  title: string;
  shortTitle: string;
  targetPhase: string;
  summary: string;
  ownershipRule: string;
  keyConstraints: string[];
  tables: PlannedTable[];
}

export interface PolicyAuthorityTier {
  rank: number;
  title: string;
  authorityLevel: string;
  description: string;
  canPublishDirectly: boolean;
  exampleInPractice: string;
}

export interface AssessmentApproach {
  id: string;
  title: string;
  tagline: string;
  description: string;
  keyElements: string[];
  compatibilityNote: string;
  k12Example: string;
}

export type RoadmapStatus = 'active' | 'planned';

export interface RoadmapPhase {
  id: string;
  phaseNumber: number;
  title: string;
  status: RoadmapStatus;
  goal: string;
  deliverables: string[];
  exitCriteria: string;
  moduleRoute?: string;
}

export interface ChecklistItem {
  id: string;
  category: 'Architecture' | 'Environment' | 'Foundation UI' | 'Review';
  label: string;
  howToVerify: string;
}

export interface EnvRequirement {
  name: string;
  scope: 'Client' | 'Server Only';
  requiredInPhase: string;
  purpose: string;
}

export interface AccountRequirement {
  service: string;
  roleInSystem: string;
  whenNeeded: string;
  costTierNote: string;
}

export interface PlannedModuleSpec {
  id: string;
  title: string;
  route: string;
  targetPhase: string;
  statusLabel: string;
  summary: string;
  plannedRoles: string[];
  coreCapabilities: string[];
  nonNegotiableRules: string[];
  prerequisites: string[];
}
