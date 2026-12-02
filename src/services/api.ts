export type NavPageId =
  | 'overview'
  | 'knowledge'
  | 'flows'
  | 'incidents'
  | 'approvals'
  | 'audit'
  | 'services'
  | 'config';

export interface ContextFileSummary {
  id: string;
  path: string;
  title: string;
  summary: string;
  updatedAt: string;
  checksum: string;
  tags: string[];
}

export interface ContextFileDetail extends ContextFileSummary {
  content: string;
  sizeBytes: number;
  relatedTicket?: string;
  relatedEnvironment?: string;
}

export interface FlowNodeSpec {
  id: string;
  code: string;
  label: string;
  type: 'trigger' | 'decision' | 'bot_action' | 'human_gate' | 'panel_view';
  actor: string;
  description: string;
  inputs: string[];
  outputs: string[];
  rules: string[];
  relatedContextId: string;
  samplePayload: Record<string, unknown>;
}

export interface FlowEdgeSpec {
  from: string;
  to: string;
  condition?: string;
}

export interface OperationalFlowSpec {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  category: string;
  mermaidCode: string;
  relatedContextId: string;
  nodes: FlowNodeSpec[];
  edges: FlowEdgeSpec[];
}

export interface IncidentRecord {
  id: string;
  fingerprint: string;
  title: string;
  service: string;
  environment: 'PRODUÇÃO (3001)' | 'HOMOLOGAÇÃO (3006)';
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'OPEN' | 'ANALYZED' | 'SIMULATED_HML' | 'AWAITING_APPROVAL' | 'RESOLVED';
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
  glpiTicket: string;
  glpiStatus: string;
  contextDocId: string;
  contextDocPath: string;
  agyAnalysis: {
    analysisId: string;
    model: string;
    confidence: number;
    rootCause: string;
    recommendation: string;
    suggestedRunbook: string;
    estimatedImpact: string;
    rollbackPlan: string;
    updatedAt: string;
  };
  evidenceLogs: string[];
  history: {
    timestamp: string;
    actor: string;
    event: string;
    requestId: string;
  }[];
}

export interface ApprovalRecord {
  id: string;
  incidentId: string;
  glpiTicket: string;
  title: string;
  stage:
    | 'SIMULATION_DONE'
    | 'AWAITING_HML_APPROVAL'
    | 'HML_VALIDATED'
    | 'AWAITING_PROD_APPROVAL'
    | 'APPROVED_EXECUTED'
    | 'REJECTED';
  environment: 'HOMOLOGAÇÃO (3006)' | 'PRODUÇÃO (3001)';
  runbook: string;
  contextDocId: string;
  contextDocPath: string;
  contextChecksum: string;
  agyParecer: string;
  evidenceSummary: string;
  simulationOutput: string;
  impactDescription: string;
  rollbackCommand: string;
  requestedBy: string;
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  decisionNote?: string;
  lastRequestId: string;
  apiEndpointAvailable: boolean;
}

export interface AuditEventRecord {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  environment: string;
  targetRef: string;
  glpiTicket: string;
  contextPath: string;
  result: 'SUCCESS' | 'SIMULATED' | 'APPROVED' | 'REJECTED' | 'NOT_AVAILABLE';
  origin: string;
  requestId: string;
  checksum: string;
  details: string;
  rollbackRef?: string;
}

export interface LdapNotesEvaluation {
  rawInput: string;
  cdPerfilCodes: string[];
  perfisLabels: string[];
  userActiveInTasy: boolean;
  userActiveInLdap: boolean;
  tasyActiveProfiles: string[];
  authorizedGroupsToAdd: { code: string; profileName: string; ldapGroup: string }[];
  unauthorizedGroupsToRemove: { code: string; profileName: string; ldapGroup: string; reason: string }[];
  preservedUnmanagedGroups: string[];
  verdict: string;
  summary: string;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path, {
    headers: { Accept: 'application/json' },
  });
  return res.json() as Promise<T>;
}

export async function apiPost<T>(
  path: string,
  body: Record<string, unknown>,
  options?: { token?: string; idempotencyKey?: string }
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (options?.token) {
    headers['X-Conecta-Bot-Token'] = options.token;
  }
  if (options?.idempotencyKey) {
    headers['X-Idempotency-Key'] = options.idempotencyKey;
  }

  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return res.json() as Promise<T>;
}
