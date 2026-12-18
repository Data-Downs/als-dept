/**
 * @als/schemas — Shared types and JSON schema definitions
 *
 * The contract between all packages in the Agentic Legibility Stack.
 */

// ── Capability Manifest ──

export interface CapabilityManifest {
  id: string;
  version: string;
  name: string;
  description: string;
  department: string;
  jurisdiction?: string;

  input_schema: JsonSchema;
  output_schema: JsonSchema;

  constraints?: {
    sla?: string;
    fee?: { amount: number; currency: string };
    availability?: string;
  };

  eligibility_ruleset_id?: string;
  consent_requirements?: string[];
  evidence_requirements?: string[];

  redress?: {
    complaint_url?: string;
    appeal_process?: string;
    ombudsman?: string;
  };

  audit_requirements?: {
    retention_period?: string;
    data_controller?: string;
    lawful_basis?: string;
  };

  handoff?: {
    escalation_phone?: string;
    opening_hours?: string;
    department_queue?: string;
  };

  /** Whether this service is promoted on the citizen Dashboard */
  promoted?: boolean;

  /** Data source: 'full' = hand-crafted artefacts, 'graph' = service graph */
  source?: "full" | "graph";
  /** Service type from the graph (benefit, obligation, registration, etc.) */
  serviceType?: string;
  /** Canonical GOV.UK URL */
  govuk_url?: string;
  /** One-line eligibility summary from the graph */
  eligibility_summary?: string;
  /** Agent should proactively surface this service based on life-event signals */
  proactive?: boolean;
  /** Only surface after confirming a prerequisite service */
  gated?: boolean;

  /**
   * The login this service requires and whether it needs identity
   * verification. Declared per service and read generically by the agent —
   * never hard-coded in a central switch.
   */
  auth?: ServiceAuth;
}

/** Which login a service requires. */
export type ServiceLoginType =
  | "government-gateway"
  | "one-login"
  | "none-in-person";

/** A service's declared authentication requirement (published metadata). */
export interface ServiceAuth {
  login: ServiceLoginType;
  /**
   * If the service accepts more than one login, these are offered as a choice
   * — the HMRC "One Login / Government Gateway / create new" situation.
   */
  accepts?: ServiceLoginType[];
  identityVerification?: boolean;
}

// ── Policy Ruleset ──

export interface PolicyRuleset {
  id: string;
  version: string;
  rules: PolicyRule[];
  explanation_template?: string;
  edge_cases?: PolicyEdgeCase[];
}

export interface PolicyRule {
  id: string;
  description: string;
  condition: {
    field: string;
    operator: ">=" | "<=" | "==" | "!=" | "exists" | "not-exists" | "in";
    value?: unknown;
  };
  reason_if_failed: string;
  evidence_source?: string;
  alternative_service?: string;
  triggers_handoff?: boolean;
}

export interface PolicyEdgeCase {
  id: string;
  description: string;
  detection?: string;
  action: string;
}

export interface PolicyResult {
  eligible: boolean;
  passed: PolicyRule[];
  failed: PolicyRule[];
  edgeCases: PolicyEdgeCase[];
  explanation: string;
}

// ── State Model ──

export interface StateModelDefinition {
  id: string;
  version: string;
  states: StateDefinition[];
  transitions: TransitionDefinition[];
}

export interface StateDefinition {
  id: string;
  type?: "initial" | "terminal";
  receipt?: boolean;
}

export interface TransitionDefinition {
  from: string;
  to: string;
  trigger?: string;
  condition?: string;
}

export interface TransitionResult {
  success: boolean;
  fromState: string;
  toState: string;
  trigger: string;
  error?: string;
}

// ── Consent Model ──

export interface ConsentModel {
  id: string;
  version: string;
  grants: ConsentGrant[];
  revocation?: {
    mechanism: string;
    effect: string;
  };
  delegation?: {
    agent_identity: string;
    scopes: string[];
    limitations: string;
  };
}

export interface ConsentGrant {
  id: string;
  description: string;
  data_shared: string[];
  source: string;
  purpose: string;
  duration: "session" | "until-revoked";
  required: boolean;
}

// ── Consent Preferences ──

export type ConsentScope = "once" | "service" | "department" | "cross-government";

export type ConsentDataCategory =
  | "identity"
  | "contact"
  | "financial"
  | "health"
  | "housing"
  | "employment"
  | "legal";

export interface ConsentPreference {
  id: string;
  userId: string;
  dataCategory: ConsentDataCategory;
  scope: ConsentScope;
  decision: "allow" | "deny" | "ask-each-time";
  department?: string;
  serviceId?: string;
  createdAt: string;
  updatedAt: string;
  revokedAt?: string;
}

export interface ConsentResolutionResult {
  grantId: string;
  resolved: boolean;
  decision: "granted" | "denied" | "ask";
  matchedPreferenceId?: string;
  reason?: string;
}

// ── Trace Events ──

export interface TraceEvent {
  id: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  timestamp: string;
  type: TraceEventType;
  payload: Record<string, unknown>;
  metadata: {
    userId?: string;
    sessionId: string;
    capabilityId?: string;
    modelVersion?: string;
    promptHash?: string;
    rulesetVersion?: string;
    stateModelVersion?: string;
  };
}

export type TraceEventType =
  | "llm.request"
  | "llm.response"
  | "plan.created"
  | "plan.step.started"
  | "plan.step.completed"
  | "capability.invoked"
  | "capability.result"
  | "policy.evaluated"
  | "consent.requested"
  | "consent.granted"
  | "consent.denied"
  | "consent.revoked"
  | "credential.requested"
  | "credential.presented"
  | "receipt.issued"
  | "state.transition"
  | "handoff.initiated"
  | "handoff.package.created"
  | "error.raised"
  | "redress.offered"
  | "pipeline.trace"
  | "agent.selected";

// ── Pipeline Trace ──

export interface PipelineStep {
  id: string;
  name: string;
  type: "deterministic" | "ai";
  label: string;
  status: "complete" | "skipped" | "error";
  durationMs: number;
  detail?: string;
  agentName?: string;
}

export interface PipelineTrace {
  traceId: string;
  steps: PipelineStep[];
  totalDurationMs: number;
  agentUsed: string;
}

// ── Receipts ──

export interface Receipt {
  id: string;
  traceId: string;
  capabilityId: string;
  timestamp: string;
  citizen: {
    id: string;
    name?: string;
  };
  action: string;
  outcome: "success" | "failure" | "partial" | "handoff";
  details: Record<string, unknown>;
  dataShared?: string[];
  stateTransition?: {
    from: string;
    to: string;
  };
}

// ── Invocation ──

export interface InvocationContext {
  sessionId: string;
  traceId: string;
  userId?: string;
  identityContext?: Record<string, unknown>;
  consentRecords?: Record<string, unknown>[];
}

export interface InvocationResult {
  success: boolean;
  capabilityId: string;
  output?: unknown;
  error?: string;
  receipt?: Receipt;
  traceEvents: TraceEvent[];
  stateTransition?: {
    from: string;
    to: string;
  };
}

// ── Handoff Package ──

export interface HandoffPackage {
  id: string;
  createdAt: string;
  urgency: "routine" | "priority" | "urgent" | "safeguarding";

  citizen: {
    name: string;
    contactDetails: {
      preferredChannel: string;
      phone?: string;
      email?: string;
    };
  };

  reason: {
    category: HandoffReason;
    description: string;
    agentAssessment: string;
  };

  conversationSummary: {
    serviceAttempted: string;
    stepsCompleted: string[];
    stepsBlocked: string[];
    dataCollected: string[];
    timeSpent: string;
  };

  traceId: string;
  receiptIds: string[];
  suggestedActions: string[];

  routing: {
    department: string;
    serviceArea: string;
    suggestedQueue: string;
    referenceNumber?: string;
    specialistType?: string;
  };
}

export type HandoffReason =
  | "complexity-exceeded"
  | "repeated-failure"
  | "citizen-requested"
  | "safeguarding-concern"
  | "dispute-or-complaint"
  | "technical-failure"
  | "policy-edge-case";

// ── Ledger / Service Ledger ──

export type CaseStatus =
  | "in-progress"
  | "completed"
  | "rejected"
  | "handed-off"
  | "abandoned";

export interface LedgerCase {
  caseId: string;
  userId: string;
  serviceId: string;
  currentState: string;
  status: CaseStatus;
  startedAt: string;
  lastActivityAt: string;
  statesCompleted: string[];
  progressPercent: number;
  identityVerified: boolean;
  eligibilityChecked: boolean;
  eligibilityResult: boolean | null;
  consentGranted: boolean;
  handedOff: boolean;
  handoffReason: string | null;
  agentActions: number;
  humanActions: number;
  reviewStatus: "pending" | "in-review" | "resolved" | null;
  reviewRequestedAt: string | null;
  reviewReason: string | null;
  eventCount: number;
}

export interface CaseTimelineEntry {
  caseId: string;
  traceEventId: string;
  traceId?: string;
  eventType: string;
  actor: "agent" | "citizen" | "system";
  summary: string;
  createdAt: string;
  tracePayload?: Record<string, unknown>;
}

export interface LedgerDashboard {
  serviceId: string;
  totalCases: number;
  activeCases: number;
  completedCases: number;
  rejectedCases: number;
  handedOffCases: number;
  completionRate: number;
  handoffRate: number;
  avgProgress: number;
  agentActionTotal: number;
  humanActionTotal: number;
  bottlenecks: StateBottleneck[];
  recentCases: LedgerCase[];
}

export interface StateBottleneck {
  stateId: string;
  caseCount: number;
  avgTimeInState?: number;
}

export interface HumanReviewRequest {
  caseId: string;
  reason: string;
  priority: "routine" | "priority" | "urgent";
  requestedBy: string;
}

// ── Card Types ──

export type {
  CardFieldType,
  CardFieldDef,
  CardDefinition,
  CardRequest,
  CardSubmission,
} from "./card-types";

export {
  resolveCards,
  resolveCardsWithOverrides,
  inferInteractionType,
  INTERACTION_TYPES,
  TYPOLOGY_DATA_SCHEMAS,
  resolveTypologyDataSchema,
  getRequiredFieldsForTypology,
} from "./card-registry";

export type {
  InteractionType,
  StateCardMapping,
  InteractionCardSet,
  TypologyDataField,
  TypologyDataSchema,
} from "./card-registry";

// ── Journey Outcomes ──

export type {
  OutcomeType,
  JourneyOutcome,
  OutcomeDetail,
  CredentialUpdate,
} from "./outcome-types";

// ── Outcome Templates ──

export {
  OUTCOME_TEMPLATE_REGISTRY,
  buildOutcomeFromTemplate,
} from "./outcome-templates";

export type {
  OutcomeTemplate,
  OutcomeFieldSpec,
  OutcomeContext,
  OutcomeDataSources,
} from "./outcome-templates";

// ── Orchestrator Action (LLM ↔ Orchestrator contract) ──

export interface FieldExtraction {
  key: string;
  value: unknown;
  confidence: "high" | "medium" | "low";
  source_snippet?: string;
}

export interface OrchestratorAction {
  responseText: string;
  title?: string;
  intent?: string;
  extractedFields?: FieldExtraction[];
  proposedTransition?: string;
  tasks?: Array<{
    description: string;
    detail: string;
    type: "agent" | "user";
    dueDate?: string;
    dataNeeded?: string[];
  }>;
  confidence?: number;
  uncertaintyFlags?: string[];
}

// ── State Instructions ──

export interface StateInstructions {
  version: string;
  instructions: Record<string, string>;
  forcedTransitions?: Record<string, string>;
  autoTransitions?: Array<{
    fromState: string;
    trigger: string;
    pattern: string;
  }>;
}

// ── State Instruction Templates ──

export {
  INSTRUCTION_TEMPLATE_REGISTRY,
  TERMINAL_STATE_CONFIG,
  TERMINAL_CONFIG_OVERRIDES,
  TYPOLOGY_CONSENT_FRAMING,
  TYPOLOGY_ESCALATION_CONFIG,
  TYPOLOGY_PROACTIVITY_CONFIG,
  TYPOLOGY_POLICY_RULES,
  INTERACTION_TYPE_TITLES,
  getAllTerminalStateIds,
  generateMilestonesForType,
  resolveTemplateInstructions,
  templateToStateModel,
  resolveTerminalConfig,
  resolveConsentFraming,
  resolveEscalationConfig,
  resolveProactivityConfig,
  resolveTypologyPolicies,
} from "./state-instruction-templates";

export type {
  TemplateContext,
  StateInstructionTemplate,
  TerminalStateConfig,
  ConsentFraming,
  EscalationConfig,
  ProactivityConfig,
  TypologyPolicyRule,
  TypologyPolicySet,
  MilestoneDefinition,
  ServiceMilestoneConfig,
} from "./state-instruction-templates";

// ── Decision Gates ──

export type {
  DecisionGateOption,
  DecisionGateDefinition,
  DecisionGateRequest,
  DecisionGateAnswer,
  DecisionGateRoutingEffect,
  DecisionGateFile,
} from "./decision-gate-types";

export {
  loadGatesIntoRegistry,
  resolveGate,
  getGatesForLifeEvent,
  getGatesForService,
  getAvailableGates,
  buildGatePromptFragment,
} from "./decision-gate-registry";

// ── Utility types ──

export interface JsonSchema {
  type: string;
  properties?: Record<string, unknown>;
  required?: string[];
  [key: string]: unknown;
}

// ── Service Markdown serialisation ──

export {
  serviceToMarkdown,
  servicesToLlmsTxt,
  planToMarkdown,
  plansToLlmsTxt,
} from "./service-markdown";
export type {
  ServiceMarkdownInput,
  ServiceIndexEntry,
  PlanMarkdownInput,
  PlanServiceSummary,
  PlanIndexEntry,
} from "./service-markdown";

// ── Field merge (canonical field collapse) ──

export {
  FIELD_ALIASES,
  canonicalFieldKey,
  mergeConsentFields,
} from "./field-merge";
export type {
  MergedField,
  MergedFieldSummary,
  ServiceConsentFields,
} from "./field-merge";

// ── Card logic (shared renderer contract) ──

export {
  isFieldVisible,
  getVisibleFields,
  isComplete,
  collectSubmission,
  FIELD_DESCRIPTORS,
} from "./card-logic";
export type {
  FieldValue,
  FieldValues,
  GovukControl,
  FieldDescriptor,
} from "./card-logic";

// ── Plan layer ──

export {
  DEFAULT_PLAN_SETTINGS,
  DEFAULT_POSTURE,
  EMPTY_PLAN_CONTEXT,
} from "./plan-template-types";
export type {
  ServicePlanStatus,
  PlanEdge,
  PlanFreshness,
  PlanAssembly,
  PlanSettings,
  LayerPosture,
  ServicePosture,
  PlanMembershipMode,
  PlanMembership,
  PlanSharedField,
  PlanRelevanceRule,
  PlanTemplate,
  PlanContext,
  MemberStateSnapshot,
  PlanProjection,
} from "./plan-template-types";

export {
  ageOn,
  taxYearOf,
  benefitRatesFor,
  BENEFIT_RATES,
} from "./benefit-rates";
export type { BenefitRates } from "./benefit-rates";

export {
  calculateBenefitAmount,
  statePensionAgeDate,
  withCurrentEntitlements,
  localCostsOf,
  checkLocalCosts,
} from "./persona-entitlements";

export { checkBenefitRules, checkHouseholdBenefitRules } from "./benefit-rules";

export {
  LOCAL_AREAS,
  councilTaxAnnual,
  localAreaOf,
  localCostTablesFor,
  localRent,
} from "./local-costs";
export type { LocalArea, LocalRent, HomeSize } from "./local-costs";
export { LOCAL_COST_TABLES } from "./local-cost-tables";

export {
  checkFamilyRules,
  derivedRelationships,
  recordedRelationships,
} from "./family";
export { cohortCoverage, cohortsOf, matchesCohortRule } from "./cohorts";
export type { Cohort, CohortGroup, CohortRule } from "./cohorts";
export { applyLifeEvent, applyLifeEvents } from "./life-events";
export type { LifeEvent, FamilyState, LifeEventResult } from "./life-events";
export type {
  Family,
  FamilyMember,
  Partnership,
  ParentLink,
  PartnershipType,
  ParentRole,
  ParentType,
  DerivedRelationship,
} from "./family";
