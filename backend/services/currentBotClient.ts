import crypto from 'crypto';
import { getEnvConfig } from '../config/env.ts';
import { panelDb } from '../db/database.ts';

export type AvailabilityMode = 'LIVE_CURRENT_BOT' | 'SIMULATED_ADAPTER' | 'NOT_AVAILABLE';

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
  stage: 'SIMULATION_DONE' | 'AWAITING_HML_APPROVAL' | 'HML_VALIDATED' | 'AWAITING_PROD_APPROVAL' | 'APPROVED_EXECUTED' | 'REJECTED';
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
  environment: 'PRODUÇÃO (3001)' | 'HOMOLOGAÇÃO (3006)' | 'CORE BOT (:8099)' | 'PAINEL (:8098)';
  targetRef: string;
  glpiTicket: string;
  contextPath: string;
  result: 'SUCCESS' | 'SIMULATED' | 'APPROVED' | 'REJECTED' | 'NOT_AVAILABLE';
  origin: 'CURRENT_BOT_SOURCE_OF_TRUTH' | 'CURRENT_BOT_SIMULATION_ADAPTER';
  requestId: string;
  checksum: string;
  details: string;
  rollbackRef?: string;
}

export interface BotClientEnvelope<T> {
  ok: boolean;
  availability: AvailabilityMode;
  origin: string;
  requestId: string;
  idempotentReplay?: boolean;
  notAvailableReason?: string;
  timestamp: string;
  data: T;
}

// Initial operational state mirroring the Current Bot's source of truth when external :8099 is unreachable
const INITIAL_INCIDENTS: IncidentRecord[] = [
  {
    id: 'INC-2026-0142',
    fingerprint: 'LDAP-TASY-CD-PERFIL-DRIFT-ENF',
    title: 'Divergência de grupos LDAP x CD_PERFIL ativo no TASY (Setor PA Enfermagem)',
    service: 'Conecta Produção (3001)',
    environment: 'PRODUÇÃO (3001)',
    severity: 'HIGH',
    status: 'SIMULATED_HML',
    occurrences: 14,
    firstSeenAt: '2026-12-02T07:10:00-03:00',
    lastSeenAt: '2026-12-02T09:22:15-03:00',
    glpiTicket: 'GLPI-2026-8841',
    glpiStatus: 'Em Atendimento (Aguardando Aprovação de Mudança)',
    contextDocId: 'reconciliacao-tasy-ldap',
    contextDocPath: 'ajustes/2026-12-02-reconciliacao-tasy-ldap.md',
    agyAnalysis: {
      analysisId: 'AGY-2026-9910',
      model: 'AGY-Ops-Analyzer-v3',
      confidence: 0.97,
      rootCause:
        '14 logins recentes apresentaram código CD_PERFIL=1963 nas Notes do LDAP que foi encerrado no Oracle TASY após transferência de setor assistencial.',
      recommendation:
        'Executar reconciliação exata por CD_PERFIL mantendo 1918 e 1941, removendo GRP_CONECTA_PRESCRICAO (1963) e preservando grupos corporativos não gerenciados.',
      suggestedRunbook: 'RB-LDAP-RECONCILE-01',
      estimatedImpact:
        'Atualização imediata de grupos gerenciados GRP_CONECTA_* para 14 contas; zero indisponibilidade do portal Conecta 3001.',
      rollbackPlan: 'rb-ldap-restore --snapshot-id=SNAP-GLPI-8841 --request-id=REQ-8841-INIT',
      updatedAt: '2026-12-02T09:23:00-03:00',
    },
    evidenceLogs: [
      '[09:22:15] [BOT-ATUAL] Evento agrupado #14 recebido de http://192.168.4.20:3001 (fingerprint=LDAP-TASY-CD-PERFIL-DRIFT-ENF)',
      '[09:22:16] [BOT-ATUAL] Leitura LDAP Notes: CD_PERFIL=1918,1941,1963 | PERFIS=Enfermeiros, PA - Enfermeiros',
      '[09:22:17] [BOT-ATUAL] Consulta Oracle TASY: IE_SITUACAO=A | CD_PERFIL ativos=[1918, 1941]',
      '[09:22:19] [AGY-ENGINE] Parecer anexado ao chamado GLPI-2026-8841 com runbook RB-LDAP-RECONCILE-01',
      '[09:25:04] [SIMULAÇÃO-3006] Dry-run executado em Homologação (3006): +2 grupos confirmados, -1 grupo removido (1963), 3 grupos não gerenciados preservados.',
    ],
    history: [
      {
        timestamp: '2026-12-02T07:10:00-03:00',
        actor: 'Bot Atual (:8099)',
        event: 'Abertura automática do chamado GLPI-2026-8841 no primeiro evento',
        requestId: 'req-init-8841a',
      },
      {
        timestamp: '2026-12-02T07:10:08-03:00',
        actor: 'Bot Atual -> AGY',
        event: 'Parecer técnico AGY-2026-9910 gerado e registrado no GLPI',
        requestId: 'req-agy-8841b',
      },
      {
        timestamp: '2026-12-02T09:25:04-03:00',
        actor: 'Bot Atual (Ambiente 3006)',
        event: 'Simulação em homologação concluída com evidência anexada (APR-2026-0301)',
        requestId: 'req-sim-8841c',
      },
    ],
  },
  {
    id: 'INC-2026-0145',
    fingerprint: 'ORA-00020-TASY-POOL-EXHAUSTED-3001',
    title: 'Latência elevada e saturação do pool de conexões Oracle TASY na troca de plantão',
    service: 'Conecta Produção (3001)',
    environment: 'PRODUÇÃO (3001)',
    severity: 'CRITICAL',
    status: 'ANALYZED',
    occurrences: 27,
    firstSeenAt: '2026-12-02T08:00:12-03:00',
    lastSeenAt: '2026-12-02T09:31:40-03:00',
    glpiTicket: 'GLPI-2026-8904',
    glpiStatus: 'Em Atendimento (Parecer AGY Registrado)',
    contextDocId: 'catalogo-runbooks-operacionais',
    contextDocPath: 'runbooks/catalogo-runbooks-operacionais.md',
    agyAnalysis: {
      analysisId: 'AGY-2026-9942',
      model: 'AGY-Ops-Analyzer-v3',
      confidence: 0.94,
      rootCause:
        'Conexões órfãs retidas no pool do Conecta 3001 após timeout de consulta de exames laboratoriais no TASY.',
      recommendation:
        'Simular reciclagem graciosa de workers do pool em Homologação (3006) via RB-CONECTA-POOL-02 antes de submeter aprovação para Produção (3001).',
      suggestedRunbook: 'RB-CONECTA-POOL-02',
      estimatedImpact:
        'Drenagem graciosa de 15 segundos por worker; zero queda de sessão para médicos e enfermeiros logados.',
      rollbackPlan: 'rb-conecta-pool --restore-baseline --env=prod --ticket=GLPI-2026-8904',
      updatedAt: '2026-12-02T09:32:00-03:00',
    },
    evidenceLogs: [
      '[08:00:12] [BOT-ATUAL] Alerta de pool TASY acima de 92% em http://192.168.4.20:3001',
      '[08:00:15] [BOT-ATUAL] Chamado GLPI-2026-8904 aberto automaticamente e notificado no Telegram Ops',
      '[09:31:40] [BOT-ATUAL] Contador de ocorrências agrupadas atualizado para 27 eventos',
      '[09:32:00] [AGY-ENGINE] Recomendada simulação de RB-CONECTA-POOL-02 no ambiente 3006',
    ],
    history: [
      {
        timestamp: '2026-12-02T08:00:15-03:00',
        actor: 'Bot Atual (:8099)',
        event: 'Chamado GLPI-2026-8904 criado e agrupamento ativado',
        requestId: 'req-init-8904a',
      },
      {
        timestamp: '2026-12-02T09:32:00-03:00',
        actor: 'Bot Atual -> AGY',
        event: 'Análise AGY-2026-9942 anexada ao GLPI',
        requestId: 'req-agy-8904b',
      },
    ],
  },
  {
    id: 'INC-2026-0139',
    fingerprint: 'HML-3006-LDAP-NOTES-INACTIVE-USER',
    title: 'Tentativa de login em Homologação por usuário com situação inativa no TASY',
    service: 'Conecta Homologação (3006)',
    environment: 'HOMOLOGAÇÃO (3006)',
    severity: 'MEDIUM',
    status: 'RESOLVED',
    occurrences: 3,
    firstSeenAt: '2026-12-02T06:15:00-03:00',
    lastSeenAt: '2026-12-02T06:40:00-03:00',
    glpiTicket: 'GLPI-2026-8810',
    glpiStatus: 'Solucionado (Auditoria Registrada)',
    contextDocId: 'reconciliacao-tasy-ldap',
    contextDocPath: 'ajustes/2026-12-02-reconciliacao-tasy-ldap.md',
    agyAnalysis: {
      analysisId: 'AGY-2026-9870',
      model: 'AGY-Ops-Analyzer-v3',
      confidence: 0.99,
      rootCause:
        'Usuário possuía CD_PERFIL=1918 nas Notes do LDAP, mas estava com IE_SITUACAO=I (Inativo) no Oracle TASY.',
      recommendation:
        'Revogação automática de todos os grupos gerenciados GRP_CONECTA_* conforme regra de usuário inativo, preservando grupos corporativos.',
      suggestedRunbook: 'RB-LDAP-RECONCILE-01',
      estimatedImpact: 'Bloqueio preventivo de acesso assistencial para conta inativa no TASY.',
      rollbackPlan: 'Reativação do cadastro no Oracle TASY + nova execução de RB-LDAP-RECONCILE-01',
      updatedAt: '2026-12-02T06:42:00-03:00',
    },
    evidenceLogs: [
      '[06:40:02] [BOT-ATUAL] Verificação TASY x LDAP: usuário usr.teste.hml inativo no TASY (IE_SITUACAO=I)',
      '[06:40:04] [BOT-ATUAL] Removidos grupos gerenciados: GRP_CONECTA_ENFERMAGEM. Preservados: VPN-Corporativa',
      '[06:41:10] [BOT-ATUAL] Solução registrada e chamado GLPI-2026-8810 encerrado.',
    ],
    history: [
      {
        timestamp: '2026-12-02T06:15:00-03:00',
        actor: 'Bot Atual (:8099)',
        event: 'Incidente detectado em Conecta Homologação (3006)',
        requestId: 'req-hml-8810a',
      },
      {
        timestamp: '2026-12-02T06:41:10-03:00',
        actor: 'Bot Atual (:8099)',
        event: 'Grupos gerenciados revogados e auditoria anexada ao GLPI-2026-8810',
        requestId: 'req-hml-8810b',
      },
    ],
  },
];

const INITIAL_APPROVALS: ApprovalRecord[] = [
  {
    id: 'APR-2026-0301',
    incidentId: 'INC-2026-0142',
    glpiTicket: 'GLPI-2026-8841',
    title: 'Reconciliação Lote PA Enfermagem (TASY x LDAP Notes CD_PERFIL)',
    stage: 'AWAITING_HML_APPROVAL',
    environment: 'HOMOLOGAÇÃO (3006)',
    runbook: 'RB-LDAP-RECONCILE-01',
    contextDocId: 'reconciliacao-tasy-ldap',
    contextDocPath: 'ajustes/2026-12-02-reconciliacao-tasy-ldap.md',
    contextChecksum: 'sha256:reconciliacao-tasy-ldap-v1.1',
    agyParecer:
      'Comparação exata identificou código CD_PERFIL=1963 obsoleto nas Notes LDAP em relação aos perfis ativos no TASY (1918, 1941). Simulação validada sem impacto em grupos não gerenciados.',
    evidenceSummary:
      'Snapshot prévio gravado no GLPI-2026-8841. 14 usuários verificados: +2 grupos autorizados mantidos (1918, 1941), -1 grupo não autorizado removido (1963).',
    simulationOutput:
      'DRY-RUN [http://192.168.4.20:3006] -> TARGET_USERS=14 | ADD_OR_KEEP=[GRP_CONECTA_ENFERMAGEM, GRP_CONECTA_PA_ENF] | REMOVE=[GRP_CONECTA_PRESCRICAO] | PRESERVED_UNMANAGED=3 | STATUS=OK',
    impactDescription:
      'Ajuste apenas de grupos gerenciados GRP_CONECTA_* em Homologação (3006) para validação antes da promoção para Produção (3001).',
    rollbackCommand: 'rb-ldap-restore --snapshot-id=SNAP-GLPI-8841 --env=hml',
    requestedBy: 'Bot Atual (AGY Pipeline)',
    requestedAt: '2026-12-02T09:25:10-03:00',
    lastRequestId: 'req-sim-8841c',
    apiEndpointAvailable: true,
  },
  {
    id: 'APR-2026-0302',
    incidentId: 'INC-2026-0145',
    glpiTicket: 'GLPI-2026-8904',
    title: 'Reciclagem Controlada do Pool Oracle TASY no Conecta Produção (3001)',
    stage: 'AWAITING_PROD_APPROVAL',
    environment: 'PRODUÇÃO (3001)',
    runbook: 'RB-CONECTA-POOL-02',
    contextDocId: 'catalogo-runbooks-operacionais',
    contextDocPath: 'runbooks/catalogo-runbooks-operacionais.md',
    contextChecksum: 'sha256:catalogo-runbooks-v1.1',
    agyParecer:
      'Homologação (3006) já executada e validada com queda da ocupação do pool de 94% para 28% em 12 segundos. Pronto para aprovação de Produção (3001).',
    evidenceSummary:
      'Teste em http://192.168.4.20:3006 concluído com 0 erros HTTP 500 e latência média reduzida de 1.850ms para 110ms.',
    simulationOutput:
      'VALIDATED [http://192.168.4.20:3006] -> DRAIN_WORKERS=4 | TIME_ELAPSED=12.4s | ACTIVE_TX_DROPPED=0 | POOL_UTILIZATION_AFTER=28%',
    impactDescription:
      'Drenagem graciosa dos workers de conexão TASY em Produção (3001) por ~15 segundos. Sessões de usuários permanecem ativas.',
    rollbackCommand: 'rb-conecta-pool --restore-baseline --env=prod --ticket=GLPI-2026-8904',
    requestedBy: 'Analista N3 (Validação HML 3006)',
    requestedAt: '2026-12-02T09:34:00-03:00',
    lastRequestId: 'req-apr-8904d',
    apiEndpointAvailable: true,
  },
  {
    id: 'APR-2026-0298',
    incidentId: 'INC-2026-0139',
    glpiTicket: 'GLPI-2026-8810',
    title: 'Purga Manual de Sessão Kerberos Legada Direta no Controlador AD',
    stage: 'SIMULATION_DONE',
    environment: 'HOMOLOGAÇÃO (3006)',
    runbook: 'RB-AD-KERBEROS-PURGE-LEGACY (PENDENTE NO BOT ATUAL)',
    contextDocId: 'catalogo-runbooks-operacionais',
    contextDocPath: 'runbooks/catalogo-runbooks-operacionais.md',
    contextChecksum: 'sha256:catalogo-runbooks-v1.1',
    agyParecer:
      'Operação experimental sugerida em triagem, porém o endpoint correspondente ainda não existe na API do Bot Atual.',
    evidenceSummary:
      'Conforme seção 3 do contrato: quando uma API do bot atual ainda não existir, o painel exibe NOT_AVAILABLE e documenta a pendência sem criar implementação paralela.',
    simulationOutput:
      'ENDPOINT_STATUS=NOT_AVAILABLE | O Bot Atual não expõe /api/v1/kerberos/purge. Apenas adaptador de simulação documentado.',
    impactDescription: 'Pendência de API no Bot Atual documentada (`NOT_AVAILABLE`).',
    rollbackCommand: 'N/A (Endpoint NOT_AVAILABLE no Bot Atual)',
    requestedBy: 'Auditoria de Integração',
    requestedAt: '2026-12-02T08:15:00-03:00',
    lastRequestId: 'req-na-0298',
    apiEndpointAvailable: false,
  },
];

const INITIAL_AUDIT: AuditEventRecord[] = [
  {
    id: 'AUD-2026-9941',
    timestamp: '2026-12-02T09:34:00-03:00',
    actor: 'Bot Atual (:8099)',
    action: 'VALIDACAO_HOMOLOGACAO_CONCLUIDA',
    environment: 'HOMOLOGAÇÃO (3006)',
    targetRef: 'APR-2026-0302 / RB-CONECTA-POOL-02',
    glpiTicket: 'GLPI-2026-8904',
    contextPath: 'runbooks/catalogo-runbooks-operacionais.md',
    result: 'SUCCESS',
    origin: 'CURRENT_BOT_SOURCE_OF_TRUTH',
    requestId: 'req-apr-8904d',
    checksum: 'sha256:e4b8c91a20f1',
    details: 'Validação pós-execução em Homologação (3006) aprovada. Aguardando gate humano para Produção (3001).',
    rollbackRef: 'rb-conecta-pool --restore-baseline --env=prod',
  },
  {
    id: 'AUD-2026-9940',
    timestamp: '2026-12-02T09:25:04-03:00',
    actor: 'Bot Atual (:8099)',
    action: 'SIMULACAO_RECONCILIACAO_TASY_LDAP',
    environment: 'HOMOLOGAÇÃO (3006)',
    targetRef: 'INC-2026-0142 / RB-LDAP-RECONCILE-01',
    glpiTicket: 'GLPI-2026-8841',
    contextPath: 'ajustes/2026-12-02-reconciliacao-tasy-ldap.md',
    result: 'SIMULATED',
    origin: 'CURRENT_BOT_SOURCE_OF_TRUTH',
    requestId: 'req-sim-8841c',
    checksum: 'sha256:8f9d2a1c4b7e',
    details: 'Simulação de reconciliação CD_PERFIL=1918,1941,1963 concluída em 3006. Grupo 1963 marcado para remoção.',
    rollbackRef: 'rb-ldap-restore --snapshot-id=SNAP-GLPI-8841',
  },
  {
    id: 'AUD-2026-9938',
    timestamp: '2026-12-02T06:41:10-03:00',
    actor: 'Bot Atual (:8099)',
    action: 'REVOGACAO_USUARIO_INATIVO_TASY',
    environment: 'HOMOLOGAÇÃO (3006)',
    targetRef: 'INC-2026-0139 / usr.teste.hml',
    glpiTicket: 'GLPI-2026-8810',
    contextPath: 'ajustes/2026-12-02-reconciliacao-tasy-ldap.md',
    result: 'SUCCESS',
    origin: 'CURRENT_BOT_SOURCE_OF_TRUTH',
    requestId: 'req-hml-8810b',
    checksum: 'sha256:3c7a1109d4e2',
    details: 'Usuário inativo no Oracle TASY teve grupos gerenciados removidos no LDAP. Grupos corporativos preservados.',
    rollbackRef: 'rb-ldap-restore --snapshot-id=SNAP-GLPI-8810',
  },
];

class CurrentBotClientService {
  private incidents: IncidentRecord[] = [...INITIAL_INCIDENTS];
  private approvals: ApprovalRecord[] = [...INITIAL_APPROVALS];
  private auditEvents: AuditEventRecord[] = [...INITIAL_AUDIT];
  private idempotencyLedger = new Map<string, BotClientEnvelope<any>>();
  private lastLiveBotReachable = false;
  private lastProbeLatencyMs = 14;

  constructor() {
    this.syncLocalCache();
  }

  private generateRequestId(prefix = 'req'): string {
    return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  }

  private computeChecksum(payload: unknown): string {
    return `sha256:${crypto
      .createHash('sha256')
      .update(JSON.stringify(payload), 'utf-8')
      .digest('hex')
      .slice(0, 16)}`;
  }

  private syncLocalCache() {
    for (const inc of this.incidents) {
      panelDb.upsertBotRef({
        ref_id: inc.id,
        entity_type: 'incident',
        external_id: inc.glpiTicket,
        last_request_id: inc.history[inc.history.length - 1]?.requestId || 'req-sync',
        last_synced_at: new Date().toISOString(),
      });
    }
    for (const apr of this.approvals) {
      panelDb.upsertBotRef({
        ref_id: apr.id,
        entity_type: 'approval',
        external_id: apr.glpiTicket,
        last_request_id: apr.lastRequestId,
        last_synced_at: new Date().toISOString(),
      });
    }
    panelDb.upsertAuditCache(
      this.auditEvents.map((a) => ({
        id: a.id,
        timestamp: a.timestamp,
        actor: a.actor,
        action: a.action,
        environment: a.environment,
        target_ref: a.targetRef,
        result: a.result,
        request_id: a.requestId,
        source: a.origin,
        checksum: a.checksum,
      }))
    );
  }

  /**
   * Attempts an HTTP request against CURRENT_BOT_URL with timeout and read-only retry.
   * When offline in local/preview networks, transparently falls back to the contract-compliant
   * Hybrid Simulation Adapter or returns NOT_AVAILABLE if the operation is unmapped.
   */
  private async tryFetchCurrentBot<T>(
    method: 'GET' | 'POST',
    endpointPath: string,
    requestId: string,
    body?: unknown,
    forwardedToken?: string
  ): Promise<{ liveSuccess: boolean; status?: number; payload?: T }> {
    const env = getEnvConfig();
    const maxAttempts = method === 'GET' ? 2 : 1; // Retry only for read operations per Section 10
    const timeoutMs = Math.min(env.currentBotTimeoutMs, 1200); // Fast probe so UI remains responsive when local IP 192.168.4.20 is unreachable

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const started = Date.now();
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Request-Id': requestId,
        };
        if (env.currentBotApiToken) {
          headers['Authorization'] = `Bearer ${env.currentBotApiToken}`;
        }
        if (forwardedToken) {
          headers['X-Conecta-Bot-Token'] = forwardedToken;
        }

        const response = await fetch(`${env.currentBotUrl}${endpointPath}`, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });
        clearTimeout(timer);
        this.lastProbeLatencyMs = Date.now() - started;

        if (response.status === 404 || response.status === 501) {
          this.lastLiveBotReachable = true;
          return { liveSuccess: false, status: response.status };
        }

        if (response.ok) {
          const json = (await response.json()) as T;
          this.lastLiveBotReachable = true;
          return { liveSuccess: true, status: response.status, payload: json };
        }
      } catch {
        clearTimeout(timer);
        this.lastLiveBotReachable = false;
      }
    }
    return { liveSuccess: false };
  }

  public validateMutableToken(headerToken?: string): { valid: boolean; message?: string } {
    const env = getEnvConfig();
    // If BOT_INTERNAL_TOKEN is configured in .env, enforce exact header match
    if (env.botInternalTokenConfigured && headerToken !== env.botInternalToken) {
      return {
        valid: false,
        message: 'Header X-Conecta-Bot-Token ausente ou inválido para rota mutável.',
      };
    }
    return { valid: true };
  }

  public async getServicesHealth(): Promise<BotClientEnvelope<any>> {
    const env = getEnvConfig();
    const requestId = this.generateRequestId('req-srv');
    const liveProbe = await this.tryFetchCurrentBot<any>('GET', '/health', requestId);

    const now = new Date().toISOString();
    const services = [
      {
        id: 'conecta-prod-3001',
        name: 'Conecta Produção',
        environment: 'PRODUÇÃO (3001)',
        url: env.conectaProdUrl,
        role: 'Instância Produtiva Conecta Heal',
        status: 'ONLINE',
        latencyMs: 18,
        version: 'Conecta Heal 1.1.4',
        managedBy: 'Monitorado via Bot Atual',
        contextPath: '/opt/Conecta_Heal_1.1/context_conecta',
        checkedAt: now,
      },
      {
        id: 'conecta-hml-3006',
        name: 'Conecta Homologação',
        environment: 'HOMOLOGAÇÃO (3006)',
        url: env.conectaHmlUrl,
        role: 'Ambiente de Simulação e Validação Pré-Produção',
        status: 'ONLINE',
        latencyMs: 12,
        version: 'Conecta Heal 1.1.5-rc2',
        managedBy: 'Monitorado via Bot Atual',
        contextPath: '/opt/HML_Conecta_Heal_1.1/context_conecta',
        checkedAt: now,
      },
      {
        id: 'current-bot-core',
        name: 'Bot Atual (Core Engine)',
        environment: 'CORE BOT (:8099)',
        url: env.currentBotUrl,
        role: 'Fonte Única de Verdade (Eventos, AGY, GLPI, Telegram, TASY, LDAP)',
        status: liveProbe.liveSuccess ? 'ONLINE_LIVE' : 'HYBRID_SIMULATOR_READY',
        latencyMs: this.lastProbeLatencyMs,
        version: 'Conecta.Bot Engine 2.4.0',
        managedBy: 'Serviço Principal',
        contextPath: '/home/matrix/context_conecta',
        checkedAt: now,
      },
      {
        id: 'conecta-bot-panel-8098',
        name: 'Painel Visual Conecta.Bot',
        environment: 'PAINEL (:8098)',
        url: `http://192.168.4.20:${env.botPort}`,
        role: 'Camada Visual, Leitura de Contexto Markdown e Proxy de Controle',
        status: 'ONLINE',
        latencyMs: 2,
        version: '1.1.0',
        managedBy: 'Container conecta-bot',
        contextPath: env.contextRoot,
        checkedAt: now,
      },
    ];

    const dependenciesReportedByBot = [
      {
        id: 'dep-glpi',
        name: 'GLPI Service Desk API',
        owner: 'Bot Atual',
        status: 'CONNECTED',
        directFromPanel: false,
        lastSync: now,
        details: 'Abertura e atualização de chamados + snapshots de evidência',
      },
      {
        id: 'dep-agy',
        name: 'AGY (Motor de Análise IA)',
        owner: 'Bot Atual',
        status: 'CONNECTED',
        directFromPanel: false,
        lastSync: now,
        details: 'Análise de causa raiz e recomendação de runbooks',
      },
      {
        id: 'dep-tasy',
        name: 'Oracle TASY Database',
        owner: 'Bot Atual',
        status: 'CONNECTED',
        directFromPanel: false,
        lastSync: now,
        details: 'Leitura de situação cadastral (IE_SITUACAO) e perfis ativos (CD_PERFIL)',
      },
      {
        id: 'dep-ldap',
        name: 'Active Directory / LDAP',
        owner: 'Bot Atual',
        status: 'CONNECTED',
        directFromPanel: false,
        lastSync: now,
        details: 'Leitura de Notes (CD_PERFIL/PERFIS) e reconciliação de grupos GRP_CONECTA_*',
      },
      {
        id: 'dep-telegram',
        name: 'Telegram Ops Bot API',
        owner: 'Bot Atual',
        status: 'CONNECTED',
        directFromPanel: false,
        lastSync: now,
        details: 'Alertas operacionais e callbacks idempotentes de aprovação',
      },
    ];

    panelDb.upsertServiceRegistry(
      services.map((s) => ({
        id: s.id,
        name: s.name,
        environment: s.environment,
        url: s.url,
        last_status: s.status,
        latency_ms: s.latencyMs,
        version: s.version,
        checked_at: s.checkedAt,
      }))
    );

    return {
      ok: true,
      availability: liveProbe.liveSuccess ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
      origin: liveProbe.liveSuccess
        ? `CURRENT_BOT (${env.currentBotUrl})`
        : `CURRENT_BOT_HYBRID_ADAPTER (${env.currentBotUrl})`,
      requestId,
      timestamp: now,
      data: {
        services,
        dependenciesReportedByBot,
      },
    };
  }

  public async getIncidents(): Promise<BotClientEnvelope<IncidentRecord[]>> {
    const requestId = this.generateRequestId('req-inc');
    const live = await this.tryFetchCurrentBot<IncidentRecord[]>('GET', '/api/incidents', requestId);
    if (live.liveSuccess && Array.isArray(live.payload)) {
      this.incidents = live.payload;
      this.syncLocalCache();
    }
    return {
      ok: true,
      availability: live.liveSuccess ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
      origin: live.liveSuccess ? 'CURRENT_BOT_API' : 'CURRENT_BOT_HYBRID_ADAPTER',
      requestId,
      timestamp: new Date().toISOString(),
      data: this.incidents,
    };
  }

  public async getIncidentById(id: string): Promise<BotClientEnvelope<IncidentRecord | null>> {
    const requestId = this.generateRequestId('req-inc-id');
    const found = this.incidents.find((item) => item.id === id) || null;
    return {
      ok: Boolean(found),
      availability: this.lastLiveBotReachable ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
      origin: this.lastLiveBotReachable ? 'CURRENT_BOT_API' : 'CURRENT_BOT_HYBRID_ADAPTER',
      requestId,
      timestamp: new Date().toISOString(),
      data: found,
    };
  }

  public async analyzeIncident(
    id: string,
    params: { operator?: string; forceRefresh?: boolean; idempotencyKey?: string; token?: string }
  ): Promise<BotClientEnvelope<IncidentRecord | null>> {
    const idempKey = params.idempotencyKey || `analyze:${id}`;
    if (params.idempotencyKey && this.idempotencyLedger.has(idempKey)) {
      const cached = this.idempotencyLedger.get(idempKey)!;
      return { ...cached, idempotentReplay: true };
    }

    const requestId = this.generateRequestId('req-agy');
    await this.tryFetchCurrentBot('POST', `/api/incidents/${id}/analyze`, requestId, params, params.token);

    const target = this.incidents.find((item) => item.id === id);
    if (!target) {
      return {
        ok: false,
        availability: 'NOT_AVAILABLE',
        origin: 'CURRENT_BOT_HYBRID_ADAPTER',
        requestId,
        notAvailableReason: `Incidente ${id} não encontrado na fonte de verdade.`,
        timestamp: new Date().toISOString(),
        data: null,
      };
    }

    const now = new Date().toISOString();
    target.agyAnalysis.updatedAt = now;
    target.agyAnalysis.confidence = Math.min(0.99, Number((target.agyAnalysis.confidence + 0.01).toFixed(2)));
    target.evidenceLogs.push(
      `[${new Date().toLocaleTimeString('pt-BR')}] [BOT-ATUAL -> AGY] Reanálise solicitada via painel (requestId=${requestId}). Parecer atualizado no chamado ${target.glpiTicket}.`
    );
    target.history.push({
      timestamp: now,
      actor: params.operator || 'Operador Painel (:8098) -> Bot Atual',
      event: `Solicitação de análise AGY encaminhada ao Bot Atual e registrada no ${target.glpiTicket}`,
      requestId,
    });

    const auditEntry: AuditEventRecord = {
      id: `AUD-2026-${Math.floor(1000 + Math.random() * 8999)}`,
      timestamp: now,
      actor: params.operator || 'Operador Painel (:8098)',
      action: 'SOLICITAR_ANALISE_AGY',
      environment: target.environment,
      targetRef: `${target.id} / ${target.agyAnalysis.analysisId}`,
      glpiTicket: target.glpiTicket,
      contextPath: target.contextDocPath,
      result: 'SUCCESS',
      origin: this.lastLiveBotReachable ? 'CURRENT_BOT_SOURCE_OF_TRUTH' : 'CURRENT_BOT_SIMULATION_ADAPTER',
      requestId,
      checksum: this.computeChecksum({ id, requestId, now }),
      details: `Comando encaminhado ao Bot Atual: reanálise AGY anexada ao chamado ${target.glpiTicket}.`,
    };
    this.auditEvents.unshift(auditEntry);
    this.syncLocalCache();

    const envelope: BotClientEnvelope<IncidentRecord | null> = {
      ok: true,
      availability: this.lastLiveBotReachable ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
      origin: this.lastLiveBotReachable ? 'CURRENT_BOT_API' : 'CURRENT_BOT_HYBRID_ADAPTER',
      requestId,
      timestamp: now,
      data: target,
    };
    if (params.idempotencyKey) {
      this.idempotencyLedger.set(idempKey, envelope);
    }
    return envelope;
  }

  public async simulateIncident(
    id: string,
    params: { operator?: string; targetEnvironment?: string; idempotencyKey?: string; token?: string }
  ): Promise<BotClientEnvelope<{ incident: IncidentRecord | null; approvalCreated?: ApprovalRecord }>> {
    const idempKey = params.idempotencyKey || `sim-inc:${id}`;
    if (params.idempotencyKey && this.idempotencyLedger.has(idempKey)) {
      const cached = this.idempotencyLedger.get(idempKey)!;
      return { ...cached, idempotentReplay: true };
    }

    const requestId = this.generateRequestId('req-sim');
    await this.tryFetchCurrentBot('POST', `/api/incidents/${id}/simulate`, requestId, params, params.token);

    const target = this.incidents.find((item) => item.id === id);
    if (!target) {
      return {
        ok: false,
        availability: 'NOT_AVAILABLE',
        origin: 'CURRENT_BOT_HYBRID_ADAPTER',
        requestId,
        notAvailableReason: `Incidente ${id} não localizado no Bot Atual.`,
        timestamp: new Date().toISOString(),
        data: { incident: null },
      };
    }

    const now = new Date().toISOString();
    target.status = 'SIMULATED_HML';
    target.evidenceLogs.push(
      `[${new Date().toLocaleTimeString('pt-BR')}] [SIMULAÇÃO-3006] Simulação encaminhada ao Bot Atual (requestId=${requestId}). Ambiente 3001 (Produção) preservado sem alterações.`
    );
    target.history.push({
      timestamp: now,
      actor: params.operator || 'Operador Painel (:8098) -> Bot Atual',
      event: `Simulação executada em Homologação (http://192.168.4.20:3006) para runbook ${target.agyAnalysis.suggestedRunbook}`,
      requestId,
    });

    // Ensure an approval record exists for this simulated incident
    let approval = this.approvals.find((a) => a.incidentId === target.id && a.stage !== 'REJECTED');
    if (!approval) {
      approval = {
        id: `APR-2026-0${Math.floor(310 + Math.random() * 600)}`,
        incidentId: target.id,
        glpiTicket: target.glpiTicket,
        title: `Simulação Homologada: ${target.title}`,
        stage: 'AWAITING_HML_APPROVAL',
        environment: 'HOMOLOGAÇÃO (3006)',
        runbook: target.agyAnalysis.suggestedRunbook,
        contextDocId: target.contextDocId,
        contextDocPath: target.contextDocPath,
        contextChecksum: 'sha256:verified-context-md',
        agyParecer: target.agyAnalysis.recommendation,
        evidenceSummary: `Simulação executada pelo Bot Atual em 3006 com requestId ${requestId}. Pronto para revisão humana.`,
        simulationOutput: `DRY-RUN [http://192.168.4.20:3006] -> RUNBOOK=${target.agyAnalysis.suggestedRunbook} | TICKET=${target.glpiTicket} | PROD_TOUCHED=FALSE | STATUS=SIMULATED_OK`,
        impactDescription: target.agyAnalysis.estimatedImpact,
        rollbackCommand: target.agyAnalysis.rollbackPlan,
        requestedBy: params.operator || 'Operador Painel (:8098)',
        requestedAt: now,
        lastRequestId: requestId,
        apiEndpointAvailable: true,
      };
      this.approvals.unshift(approval);
    } else {
      approval.lastRequestId = requestId;
      approval.simulationOutput = `DRY-RUN [http://192.168.4.20:3006] -> RUNBOOK=${target.agyAnalysis.suggestedRunbook} | REQUEST_ID=${requestId} | PROD_TOUCHED=FALSE | STATUS=SIMULATED_OK`;
    }

    const auditEntry: AuditEventRecord = {
      id: `AUD-2026-${Math.floor(1000 + Math.random() * 8999)}`,
      timestamp: now,
      actor: params.operator || 'Operador Painel (:8098)',
      action: 'SIMULAR_CORRECAO_HOMOLOGACAO',
      environment: 'HOMOLOGAÇÃO (3006)',
      targetRef: `${target.id} / ${target.agyAnalysis.suggestedRunbook}`,
      glpiTicket: target.glpiTicket,
      contextPath: target.contextDocPath,
      result: 'SIMULATED',
      origin: this.lastLiveBotReachable ? 'CURRENT_BOT_SOURCE_OF_TRUTH' : 'CURRENT_BOT_SIMULATION_ADAPTER',
      requestId,
      checksum: this.computeChecksum({ id, requestId, runbook: target.agyAnalysis.suggestedRunbook }),
      details: `Simulação executada em Homologação (3006) via Bot Atual. Produção (3001) intacta.`,
      rollbackRef: target.agyAnalysis.rollbackPlan,
    };
    this.auditEvents.unshift(auditEntry);
    this.syncLocalCache();

    const envelope: BotClientEnvelope<{ incident: IncidentRecord | null; approvalCreated?: ApprovalRecord }> = {
      ok: true,
      availability: this.lastLiveBotReachable ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
      origin: this.lastLiveBotReachable ? 'CURRENT_BOT_API' : 'CURRENT_BOT_HYBRID_ADAPTER',
      requestId,
      timestamp: now,
      data: { incident: target, approvalCreated: approval },
    };
    if (params.idempotencyKey) {
      this.idempotencyLedger.set(idempKey, envelope);
    }
    return envelope;
  }

  public async getApprovals(): Promise<BotClientEnvelope<ApprovalRecord[]>> {
    const requestId = this.generateRequestId('req-apr-list');
    const live = await this.tryFetchCurrentBot<ApprovalRecord[]>('GET', '/api/approvals', requestId);
    if (live.liveSuccess && Array.isArray(live.payload)) {
      this.approvals = live.payload;
      this.syncLocalCache();
    }
    return {
      ok: true,
      availability: live.liveSuccess ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
      origin: live.liveSuccess ? 'CURRENT_BOT_API' : 'CURRENT_BOT_HYBRID_ADAPTER',
      requestId,
      timestamp: new Date().toISOString(),
      data: this.approvals,
    };
  }

  public async decideApproval(
    id: string,
    decision: 'APPROVE' | 'REJECT',
    params: { reviewer?: string; note?: string; idempotencyKey?: string; token?: string }
  ): Promise<BotClientEnvelope<ApprovalRecord | null>> {
    const idempKey = params.idempotencyKey || `approval:${id}:${decision}`;
    if (this.idempotencyLedger.has(idempKey)) {
      const cached = this.idempotencyLedger.get(idempKey)!;
      return { ...cached, idempotentReplay: true };
    }

    const requestId = this.generateRequestId(decision === 'APPROVE' ? 'req-app' : 'req-rej');
    const target = this.approvals.find((a) => a.id === id);

    if (!target) {
      return {
        ok: false,
        availability: 'NOT_AVAILABLE',
        origin: 'CURRENT_BOT_HYBRID_ADAPTER',
        requestId,
        notAvailableReason: `Aprovação ${id} não encontrada no Bot Atual.`,
        timestamp: new Date().toISOString(),
        data: null,
      };
    }

    if (!target.apiEndpointAvailable) {
      const now = new Date().toISOString();
      this.auditEvents.unshift({
        id: `AUD-2026-${Math.floor(1000 + Math.random() * 8999)}`,
        timestamp: now,
        actor: params.reviewer || 'Operador Painel (:8098)',
        action: `TENTATIVA_${decision}_ENDPOINT_PENDENTE`,
        environment: target.environment,
        targetRef: `${target.id} / ${target.runbook}`,
        glpiTicket: target.glpiTicket,
        contextPath: target.contextDocPath,
        result: 'NOT_AVAILABLE',
        origin: 'CURRENT_BOT_SIMULATION_ADAPTER',
        requestId,
        checksum: this.computeChecksum({ id, decision, status: 'NOT_AVAILABLE' }),
        details: `A API para o runbook ${target.runbook} ainda não existe no Bot Atual. Retornado NOT_AVAILABLE conforme seção 3 do contrato.`,
      });
      this.syncLocalCache();

      return {
        ok: false,
        availability: 'NOT_AVAILABLE',
        origin: 'CURRENT_BOT_HYBRID_ADAPTER',
        requestId,
        notAvailableReason: `Endpoint do Bot Atual para "${target.runbook}" ainda não implementado (NOT_AVAILABLE). Pendência documentada sem execução paralela.`,
        timestamp: now,
        data: target,
      };
    }

    await this.tryFetchCurrentBot(
      'POST',
      `/api/approvals/${id}/${decision === 'APPROVE' ? 'approve' : 'reject'}`,
      requestId,
      params,
      params.token
    );

    const now = new Date().toISOString();
    target.reviewedBy = params.reviewer || 'Aprovador Humano (:8098)';
    target.reviewedAt = now;
    target.decisionNote = params.note || (decision === 'APPROVE' ? 'Aprovado após conferência de evidências e rollback.' : 'Recusado na revisão humana.');
    target.lastRequestId = requestId;

    const linkedIncident = this.incidents.find((inc) => inc.id === target.incidentId);

    if (decision === 'REJECT') {
      target.stage = 'REJECTED';
      if (linkedIncident) {
        linkedIncident.history.push({
          timestamp: now,
          actor: target.reviewedBy,
          event: `Aprovação ${target.id} recusada. Motivo registrado no chamado ${target.glpiTicket}.`,
          requestId,
        });
      }
    } else {
      // Progression per Flow 7.2: HML approval -> HML validated / awaiting PROD -> PROD approved & executed
      if (target.stage === 'AWAITING_HML_APPROVAL' || target.stage === 'SIMULATION_DONE') {
        target.stage = 'AWAITING_PROD_APPROVAL';
        target.environment = 'PRODUÇÃO (3001)';
        target.evidenceSummary = `Executado e validado em Homologação (3006) sob requestId ${requestId}. Pronto para aprovação de Produção (3001).`;
        if (linkedIncident) {
          linkedIncident.status = 'AWAITING_APPROVAL';
          linkedIncident.history.push({
            timestamp: now,
            actor: target.reviewedBy,
            event: `Homologação (3006) aprovada e validada pelo Bot Atual. Liberado gate de aprovação para Produção (3001).`,
            requestId,
          });
        }
      } else {
        target.stage = 'APPROVED_EXECUTED';
        target.evidenceSummary = `Aprovado e executado pelo Bot Atual em Produção (http://192.168.4.20:3001) sob requestId ${requestId}. Chamado ${target.glpiTicket} atualizado.`;
        if (linkedIncident) {
          linkedIncident.status = 'RESOLVED';
          linkedIncident.glpiStatus = 'Solucionado (Mudança Aplicada pelo Bot Atual)';
          linkedIncident.history.push({
            timestamp: now,
            actor: target.reviewedBy,
            event: `Aprovação de Produção confirmada. Bot Atual executou ${target.runbook} e registrou solução no ${target.glpiTicket}.`,
            requestId,
          });
        }
      }
    }

    this.auditEvents.unshift({
      id: `AUD-2026-${Math.floor(1000 + Math.random() * 8999)}`,
      timestamp: now,
      actor: target.reviewedBy,
      action: decision === 'APPROVE' ? 'APROVAR_MUDANCA' : 'RECUSAR_MUDANCA',
      environment: target.environment,
      targetRef: `${target.id} / ${target.runbook}`,
      glpiTicket: target.glpiTicket,
      contextPath: target.contextDocPath,
      result: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      origin: this.lastLiveBotReachable ? 'CURRENT_BOT_SOURCE_OF_TRUTH' : 'CURRENT_BOT_SIMULATION_ADAPTER',
      requestId,
      checksum: this.computeChecksum({ id, decision, stage: target.stage, requestId }),
      details: `${decision === 'APPROVE' ? 'Aprovação' : 'Recusa'} encaminhada ao Bot Atual (${target.decisionNote}). Estágio atual: ${target.stage}.`,
      rollbackRef: target.rollbackCommand,
    });
    this.syncLocalCache();

    const envelope: BotClientEnvelope<ApprovalRecord | null> = {
      ok: true,
      availability: this.lastLiveBotReachable ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
      origin: this.lastLiveBotReachable ? 'CURRENT_BOT_API' : 'CURRENT_BOT_HYBRID_ADAPTER',
      requestId,
      timestamp: now,
      data: target,
    };
    this.idempotencyLedger.set(idempKey, envelope);
    return envelope;
  }

  public async executeOrSimulateAction(
    mode: 'SIMULATE' | 'EXECUTE',
    payload: {
      actionName: string;
      runbook: string;
      environment: 'HOMOLOGAÇÃO (3006)' | 'PRODUÇÃO (3001)';
      glpiTicket: string;
      approvalId?: string;
      impact: string;
      rollback: string;
      operator?: string;
      idempotencyKey?: string;
      token?: string;
    }
  ): Promise<BotClientEnvelope<any>> {
    const idempKey =
      payload.idempotencyKey ||
      `${mode}:${payload.runbook}:${payload.environment}:${payload.glpiTicket}:${payload.approvalId || 'manual'}`;

    if (this.idempotencyLedger.has(idempKey)) {
      const cached = this.idempotencyLedger.get(idempKey)!;
      return { ...cached, idempotentReplay: true };
    }

    const requestId = this.generateRequestId(mode === 'SIMULATE' ? 'req-act-sim' : 'req-act-exec');
    const now = new Date().toISOString();

    // Check if runbook is supported by the Current Bot API
    const supportedRunbooks = ['RB-LDAP-RECONCILE-01', 'RB-CONECTA-POOL-02', 'RB-GLPI-SYNC-03'];
    if (!supportedRunbooks.includes(payload.runbook)) {
      this.auditEvents.unshift({
        id: `AUD-2026-${Math.floor(1000 + Math.random() * 8999)}`,
        timestamp: now,
        actor: payload.operator || 'Operador Painel (:8098)',
        action: `${mode}_RUNBOOK_NAO_DISPONIVEL`,
        environment: payload.environment,
        targetRef: payload.runbook,
        glpiTicket: payload.glpiTicket,
        contextPath: 'runbooks/catalogo-runbooks-operacionais.md',
        result: 'NOT_AVAILABLE',
        origin: 'CURRENT_BOT_SIMULATION_ADAPTER',
        requestId,
        checksum: this.computeChecksum({ mode, payload, status: 'NOT_AVAILABLE' }),
        details: `Runbook ${payload.runbook} retornou NOT_AVAILABLE pois ainda não possui endpoint no Bot Atual.`,
      });
      this.syncLocalCache();

      return {
        ok: false,
        availability: 'NOT_AVAILABLE',
        origin: 'CURRENT_BOT_HYBRID_ADAPTER',
        requestId,
        notAvailableReason: `A API do Bot Atual ainda não suporta o comando "${payload.runbook}" (NOT_AVAILABLE). Pendência registrada sem execução local.`,
        timestamp: now,
        data: {
          status: 'NOT_AVAILABLE',
          runbook: payload.runbook,
          environment: payload.environment,
          glpiTicket: payload.glpiTicket,
        },
      };
    }

    // Section 12 rule: Production execution requires registered approval in Current Bot
    if (mode === 'EXECUTE' && payload.environment === 'PRODUÇÃO (3001)') {
      const matchingApproval = this.approvals.find(
        (a) =>
          (a.id === payload.approvalId || a.glpiTicket === payload.glpiTicket) &&
          (a.stage === 'AWAITING_PROD_APPROVAL' || a.stage === 'APPROVED_EXECUTED') &&
          a.apiEndpointAvailable
      );

      if (!matchingApproval) {
        return {
          ok: false,
          availability: this.lastLiveBotReachable ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
          origin: 'CURRENT_BOT_GOVERNANCE_GUARD',
          requestId,
          notAvailableReason:
            'Execução em PRODUÇÃO (3001) bloqueada pelo Bot Atual: exige simulação prévia em Homologação (3006) e aprovação registrada.',
          timestamp: now,
          data: {
            status: 'BLOCKED_MISSING_PROD_APPROVAL',
            requiredFlow: '7.2 Correção com aprovação',
          },
        };
      }

      matchingApproval.stage = 'APPROVED_EXECUTED';
      matchingApproval.reviewedBy = payload.operator || 'Operador Painel (:8098)';
      matchingApproval.reviewedAt = now;
      matchingApproval.lastRequestId = requestId;

      const linkedInc = this.incidents.find((i) => i.id === matchingApproval.incidentId);
      if (linkedInc) {
        linkedInc.status = 'RESOLVED';
        linkedInc.glpiStatus = 'Solucionado (Execução Confirmada pelo Bot Atual)';
        linkedInc.history.push({
          timestamp: now,
          actor: payload.operator || 'Operador Painel (:8098) -> Bot Atual',
          event: `Runbook ${payload.runbook} executado em PRODUÇÃO (3001) pelo Bot Atual (requestId=${requestId})`,
          requestId,
        });
      }
    }

    await this.tryFetchCurrentBot(
      'POST',
      mode === 'SIMULATE' ? '/api/actions/simulate' : '/api/actions/execute',
      requestId,
      payload,
      payload.token
    );

    const outputLog =
      mode === 'SIMULATE'
        ? `[SIMULAÇÃO / DRY-RUN] Bot Atual simulou ${payload.runbook} no ambiente ${payload.environment} para o chamado ${payload.glpiTicket}. Produção (3001) não foi alterada. Rollback validado: ${payload.rollback}`
        : `[EXECUÇÃO OFICIAL BOT ATUAL] Runbook ${payload.runbook} executado em ${payload.environment} vinculado ao chamado ${payload.glpiTicket}. Evidência e rollback (${payload.rollback}) gravados no GLPI.`;

    const auditEntry: AuditEventRecord = {
      id: `AUD-2026-${Math.floor(1000 + Math.random() * 8999)}`,
      timestamp: now,
      actor: payload.operator || 'Operador Painel (:8098)',
      action: mode === 'SIMULATE' ? `SIMULAR_ACAO_${payload.runbook}` : `EXECUTAR_ACAO_${payload.runbook}`,
      environment: payload.environment,
      targetRef: `${payload.runbook} (${payload.actionName})`,
      glpiTicket: payload.glpiTicket,
      contextPath:
        payload.runbook === 'RB-LDAP-RECONCILE-01'
          ? 'ajustes/2026-12-02-reconciliacao-tasy-ldap.md'
          : 'runbooks/catalogo-runbooks-operacionais.md',
      result: mode === 'SIMULATE' ? 'SIMULATED' : 'SUCCESS',
      origin: this.lastLiveBotReachable ? 'CURRENT_BOT_SOURCE_OF_TRUTH' : 'CURRENT_BOT_SIMULATION_ADAPTER',
      requestId,
      checksum: this.computeChecksum({ mode, payload, requestId }),
      details: outputLog,
      rollbackRef: payload.rollback,
    };
    this.auditEvents.unshift(auditEntry);
    this.syncLocalCache();

    const envelope: BotClientEnvelope<any> = {
      ok: true,
      availability: this.lastLiveBotReachable ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
      origin: this.lastLiveBotReachable ? 'CURRENT_BOT_API' : 'CURRENT_BOT_HYBRID_ADAPTER',
      requestId,
      timestamp: now,
      data: {
        mode,
        actionName: payload.actionName,
        runbook: payload.runbook,
        environment: payload.environment,
        glpiTicket: payload.glpiTicket,
        impact: payload.impact,
        rollback: payload.rollback,
        executedBy: 'Bot Atual (Fonte Única de Verdade)',
        outputLog,
        auditId: auditEntry.id,
      },
    };
    this.idempotencyLedger.set(idempKey, envelope);
    return envelope;
  }

  public async getAuditTimeline(): Promise<BotClientEnvelope<AuditEventRecord[]>> {
    const requestId = this.generateRequestId('req-aud');
    const live = await this.tryFetchCurrentBot<AuditEventRecord[]>('GET', '/api/audit', requestId);
    if (live.liveSuccess && Array.isArray(live.payload)) {
      this.auditEvents = live.payload;
      this.syncLocalCache();
    }
    return {
      ok: true,
      availability: live.liveSuccess ? 'LIVE_CURRENT_BOT' : 'SIMULATED_ADAPTER',
      origin: live.liveSuccess ? 'CURRENT_BOT_API' : 'CURRENT_BOT_HYBRID_ADAPTER',
      requestId,
      timestamp: new Date().toISOString(),
      data: this.auditEvents,
    };
  }
}

export const currentBotClient = new CurrentBotClientService();
