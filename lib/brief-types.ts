export type RequirementStatus = 'confirmed' | 'unclear' | 'missing'
export type Confidence = 'fairly_sure' | 'guessing'
export type RiskLevel = 'high' | 'medium' | 'low'
export type DeliverableStatus = 'confirmed' | 'to_be_confirmed'

export interface Requirement {
  id: string
  status: RequirementStatus
  topic: string
  statement: string
  quote: string
  unverified?: boolean
}

export interface Assumption {
  id: string
  statement: string
  confidence: Confidence
}

export interface Risk {
  id: string
  level: RiskLevel
  label: string
  explanation: string
  quote: string
}

export interface BriefSection {
  key: string
  label: string
  value: string
  unsupportedLines?: string[]
  edited?: boolean
}

export interface MindChange {
  id: string
  earlier: string
  updated: string
  quote: string
}

export interface Deliverable {
  id: string
  item: string
  status: DeliverableStatus
  quote: string
  done: boolean
}

export interface Question {
  id: string
  question: string
  reason: string
  answered?: boolean
}

export interface BriefResult {
  sourceText: string
  projectTitle: string
  projectType: string
  requirements: Requirement[]
  assumptions: Assumption[]
  risks: Risk[]
  sections: BriefSection[]
  deliverables: Deliverable[]
  questions: Question[]
  mindChanges?: MindChange[]
  hasTranscript?: boolean
  elapsedMs: number
  engine?: 'ai' | 'rules'
}

export interface ApprovalRecord {
  id: string
  briefTitle: string
  studio: string
  email: string
  clientName: string
  status: 'approved' | 'changes_requested'
  note?: string
  approvedAt: string
  deliverablesCount: number
  shareUrl?: string
}

export interface Branding {
  studio: string
  email: string
  accent: string
  terms: string
}

export interface ChangeVerdict {
  verdict: 'in_scope' | 'out_of_scope' | 'needs_discussion'
  matched: string
  reasoning: string
  reply: string
}

export const TBC = 'To be confirmed'
