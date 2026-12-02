import { Router, Request, Response } from 'express';
import { getEnvConfig } from '../config/env.ts';
import { panelDb } from '../db/database.ts';
import {
  scanContextFiles,
  getContextFileById,
  getKnowledgeSummary,
  evaluateLdapNotesPattern,
} from '../services/contextService.ts';
import { getAllFlows, getFlowById } from '../services/flowService.ts';
import { currentBotClient } from '../services/currentBotClient.ts';
import {
  listIncidentsView,
  getIncidentDetailView,
  triggerIncidentAnalysisView,
  triggerIncidentSimulationView,
} from '../services/incidentViewService.ts';
import { getAuditView } from '../services/auditViewService.ts';

export const apiRouter = Router();

// GET /api/status
apiRouter.get('/status', async (_req: Request, res: Response) => {
  const env = getEnvConfig();
  const servicesEnvelope = await currentBotClient.getServicesHealth();
  const incidentsEnvelope = await listIncidentsView();
  const ticketsEnvelope = await currentBotClient.getTicketSummary();
  const approvalsEnvelope = await currentBotClient.getApprovals();
  const auditEnvelope = await getAuditView();
  const contextFiles = scanContextFiles();

  // Zero-secret configuration status report (Section 6.8 & Section 13)
  const configurationStatus = [
    {
      variable: 'NODE_ENV',
      status: 'CONFIGURADO',
      displayValue: env.nodeEnv,
      secret: false,
      description: 'Modo de execução do processo Node.js',
    },
    {
      variable: 'BOT_PORT',
      status: 'CONFIGURADO',
      displayValue: String(env.botPort),
      secret: false,
      description: 'Porta oficial do container conecta-bot (padrão 8098)',
    },
    {
      variable: 'CONTEXT_ROOT',
      status: 'SOMENTE_LEITURA (:ro)',
      displayValue: env.contextRoot,
      secret: false,
      description: 'Diretório montado com os documentos Markdown de contexto',
    },
    {
      variable: 'SQLITE_PATH',
      status: 'ATIVO',
      displayValue: env.sqlitePath,
      secret: false,
      description: 'Banco local exclusivo para cache, preferências e referências (bot_refs)',
    },
    {
      variable: 'BOT_INTERNAL_TOKEN',
      status: env.botInternalTokenConfigured ? 'CONFIGURADO (OCULTO)' : 'PADRÃO (SEM RESTRIÇÃO LOCAL)',
      displayValue: '•••••••• (Nunca exibido na interface)',
      secret: true,
      description: 'Header X-Conecta-Bot-Token exigido para rotas mutáveis',
    },
    {
      variable: 'CURRENT_BOT_URL',
      status: 'CONFIGURADO',
      displayValue: env.currentBotUrl,
      secret: false,
      description: 'Endereço da API do Bot Atual (fonte única de verdade)',
    },
    {
      variable: 'CURRENT_BOT_API_TOKEN',
      status: env.currentBotApiTokenConfigured ? 'CONFIGURADO (OCULTO)' : 'NÃO DEFINIDO (MODO HÍBRIDO)',
      displayValue: '•••••••• (Nunca exibido na interface)',
      secret: true,
      description: 'Token de autenticação do painel junto ao Bot Atual',
    },
    {
      variable: 'CURRENT_BOT_TIMEOUT_MS',
      status: 'CONFIGURADO',
      displayValue: `${env.currentBotTimeoutMs} ms`,
      secret: false,
      description: 'Timeout máximo do cliente HTTP para o Bot Atual',
    },
    {
      variable: 'CONNECTA_PROD_URL',
      status: 'CONFIGURADO',
      displayValue: env.conectaProdUrl,
      secret: false,
      description: 'Endereço conhecido do Conecta Produção (3001)',
    },
    {
      variable: 'CONNECTA_HML_URL',
      status: 'CONFIGURADO',
      displayValue: env.conectaHmlUrl,
      secret: false,
      description: 'Endereço conhecido do Conecta Homologação (3006)',
    },
  ];

  res.json({
    ok: true,
    service: 'conecta-bot-panel',
    version: '1.1.0',
    timezone: env.timezone,
    availability: servicesEnvelope.availability,
    origin: servicesEnvelope.origin,
    requestId: servicesEnvelope.requestId,
    timestamp: new Date().toISOString(),
    metrics: {
      openIncidentsCount: incidentsEnvelope.data.filter((i) => i.status !== 'RESOLVED').length,
      totalIncidentsCount: incidentsEnvelope.data.length,
      botTicketsTotal: ticketsEnvelope.data.total,
      botTicketsInProgress: ticketsEnvelope.data.inProgress,
      botTicketsPending: ticketsEnvelope.data.pending,
      botTicketsResolved: ticketsEnvelope.data.resolved,
      pendingApprovalsCount: approvalsEnvelope.data.filter(
        (a) => a.stage === 'AWAITING_HML_APPROVAL' || a.stage === 'AWAITING_PROD_APPROVAL'
      ).length,
      indexedMarkdownCount: contextFiles.length,
      auditEventsCount: auditEnvelope.data.length,
    },
    database: panelDb.getDatabaseStatus(),
    preferences: panelDb.getPreferences(),
    configurationStatus,
    knownEnvironments: [
      { resource: 'Conecta produção', address: 'http://192.168.4.20:3001' },
      { resource: 'Conecta homologação', address: 'http://192.168.4.20:3006' },
      { resource: 'Bot atual', address: env.currentBotUrl },
      { resource: 'Novo painel', address: `http://192.168.4.20:${env.botPort}` },
      { resource: 'Contexto local', address: '/home/matrix/context_conecta' },
      { resource: 'Contexto produção', address: '/opt/Conecta_Heal_1.1/context_conecta' },
      { resource: 'Contexto homologação', address: '/opt/HML_Conecta_Heal_1.1/context_conecta' },
    ],
  });
});

// GET /api/context
apiRouter.get('/context', (_req: Request, res: Response) => {
  const summary = getKnowledgeSummary();
  res.json({
    ok: true,
    requestId: `req-ctx-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    data: summary,
  });
});

// GET /api/context/files
apiRouter.get('/context/files', (_req: Request, res: Response) => {
  const files = scanContextFiles();
  res.json({
    ok: true,
    requestId: `req-ctx-files-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    data: files,
  });
});

// GET /api/context/files/:id
apiRouter.get('/context/files/:id', (req: Request, res: Response) => {
  const detail = getContextFileById(String(req.params.id));
  if (!detail) {
    res.status(404).json({
      ok: false,
      availability: 'NOT_AVAILABLE',
      message: `Documento Markdown "${req.params.id}" não encontrado em CONTEXT_ROOT.`,
    });
    return;
  }
  res.json({
    ok: true,
    requestId: `req-ctx-doc-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    data: detail,
  });
});

// POST /api/context/ldap-notes/evaluate (Helper to inspect CD_PERFIL & PERFIS pattern per Section 9)
apiRouter.post('/context/ldap-notes/evaluate', (req: Request, res: Response) => {
  const { notesText, tasyActiveCodes, userActiveInTasy, userActiveInLdap } = req.body || {};
  const evaluation = evaluateLdapNotesPattern({
    notesText:
      typeof notesText === 'string'
        ? notesText
        : 'CD_PERFIL=1918,1941,1963\nPERFIS=Enfermeiros, PA - Enfermeiros',
    tasyActiveCodes: Array.isArray(tasyActiveCodes) ? tasyActiveCodes : ['1918', '1941'],
    userActiveInTasy: userActiveInTasy !== false,
    userActiveInLdap: userActiveInLdap !== false,
  });

  res.json({
    ok: true,
    requestId: `req-ldap-eval-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    data: evaluation,
  });
});

// GET /api/flows
apiRouter.get('/flows', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    requestId: `req-flows-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    data: getAllFlows(),
  });
});

// GET /api/flows/:id
apiRouter.get('/flows/:id', (req: Request, res: Response) => {
  const flow = getFlowById(String(req.params.id));
  if (!flow) {
    res.status(404).json({
      ok: false,
      availability: 'NOT_AVAILABLE',
      message: `Fluxograma "${req.params.id}" não encontrado.`,
    });
    return;
  }
  res.json({
    ok: true,
    requestId: `req-flow-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    data: flow,
  });
});

// GET /api/services
apiRouter.get('/services', async (_req: Request, res: Response) => {
  const result = await currentBotClient.getServicesHealth();
  res.json(result);
});

// GET /api/audit
apiRouter.get('/audit', async (_req: Request, res: Response) => {
  const result = await getAuditView();
  res.json(result);
});

// GET /api/incidents
apiRouter.get('/incidents', async (_req: Request, res: Response) => {
  const result = await listIncidentsView();
  res.json(result);
});

// GET /api/incidents/:id
apiRouter.get('/incidents/:id', async (req: Request, res: Response) => {
  const result = await getIncidentDetailView(String(req.params.id));
  if (!result.data) {
    res.status(404).json(result);
    return;
  }
  res.json(result);
});

// POST /api/incidents/:id/analyze
apiRouter.post('/incidents/:id/analyze', async (req: Request, res: Response) => {
  const headerToken = req.header('X-Conecta-Bot-Token');
  const tokenCheck = currentBotClient.validateMutableToken(headerToken);
  if (!tokenCheck.valid) {
    res.status(401).json({ ok: false, message: tokenCheck.message });
    return;
  }

  const result = await triggerIncidentAnalysisView(String(req.params.id), {
    operator: req.body?.operator,
    forceRefresh: Boolean(req.body?.forceRefresh),
    idempotencyKey: req.body?.idempotencyKey || req.header('X-Idempotency-Key'),
    token: headerToken,
  });
  res.json(result);
});

// POST /api/incidents/:id/simulate
apiRouter.post('/incidents/:id/simulate', async (req: Request, res: Response) => {
  const headerToken = req.header('X-Conecta-Bot-Token');
  const tokenCheck = currentBotClient.validateMutableToken(headerToken);
  if (!tokenCheck.valid) {
    res.status(401).json({ ok: false, message: tokenCheck.message });
    return;
  }

  const result = await triggerIncidentSimulationView(String(req.params.id), {
    operator: req.body?.operator,
    targetEnvironment: req.body?.targetEnvironment || 'HOMOLOGAÇÃO (3006)',
    idempotencyKey: req.body?.idempotencyKey || req.header('X-Idempotency-Key'),
    token: headerToken,
  });
  res.json(result);
});

// GET /api/approvals
apiRouter.get('/approvals', async (_req: Request, res: Response) => {
  const result = await currentBotClient.getApprovals();
  res.json(result);
});

// POST /api/approvals/:id/approve
apiRouter.post('/approvals/:id/approve', async (req: Request, res: Response) => {
  const headerToken = req.header('X-Conecta-Bot-Token');
  const tokenCheck = currentBotClient.validateMutableToken(headerToken);
  if (!tokenCheck.valid) {
    res.status(401).json({ ok: false, message: tokenCheck.message });
    return;
  }

  const result = await currentBotClient.decideApproval(String(req.params.id), 'APPROVE', {
    reviewer: req.body?.reviewer,
    note: req.body?.note,
    idempotencyKey: req.body?.idempotencyKey || req.header('X-Idempotency-Key'),
    token: headerToken,
  });
  res.json(result);
});

// POST /api/approvals/:id/reject
apiRouter.post('/approvals/:id/reject', async (req: Request, res: Response) => {
  const headerToken = req.header('X-Conecta-Bot-Token');
  const tokenCheck = currentBotClient.validateMutableToken(headerToken);
  if (!tokenCheck.valid) {
    res.status(401).json({ ok: false, message: tokenCheck.message });
    return;
  }

  const result = await currentBotClient.decideApproval(String(req.params.id), 'REJECT', {
    reviewer: req.body?.reviewer,
    note: req.body?.note,
    idempotencyKey: req.body?.idempotencyKey || req.header('X-Idempotency-Key'),
    token: headerToken,
  });
  res.json(result);
});

// POST /api/actions/simulate
apiRouter.post('/actions/simulate', async (req: Request, res: Response) => {
  const headerToken = req.header('X-Conecta-Bot-Token');
  const tokenCheck = currentBotClient.validateMutableToken(headerToken);
  if (!tokenCheck.valid) {
    res.status(401).json({ ok: false, message: tokenCheck.message });
    return;
  }

  const result = await currentBotClient.executeOrSimulateAction('SIMULATE', {
    actionName: req.body?.actionName || 'Simulação de Runbook em Homologação',
    runbook: req.body?.runbook || 'RB-LDAP-RECONCILE-01',
    environment: req.body?.environment || 'HOMOLOGAÇÃO (3006)',
    glpiTicket: req.body?.glpiTicket || 'GLPI-2026-8841',
    approvalId: req.body?.approvalId,
    impact: req.body?.impact || 'Modo simulação (dry-run): nenhuma alteração em Produção (3001).',
    rollback: req.body?.rollback || 'rb-ldap-restore --snapshot-id=SNAP-GLPI-8841',
    operator: req.body?.operator,
    idempotencyKey: req.body?.idempotencyKey || req.header('X-Idempotency-Key'),
    token: headerToken,
  });
  res.json(result);
});

// POST /api/actions/execute
apiRouter.post('/actions/execute', async (req: Request, res: Response) => {
  const headerToken = req.header('X-Conecta-Bot-Token');
  const tokenCheck = currentBotClient.validateMutableToken(headerToken);
  if (!tokenCheck.valid) {
    res.status(401).json({ ok: false, message: tokenCheck.message });
    return;
  }

  const result = await currentBotClient.executeOrSimulateAction('EXECUTE', {
    actionName: req.body?.actionName || 'Execução Controlada via Bot Atual',
    runbook: req.body?.runbook || 'RB-LDAP-RECONCILE-01',
    environment: req.body?.environment || 'HOMOLOGAÇÃO (3006)',
    glpiTicket: req.body?.glpiTicket || 'GLPI-2026-8841',
    approvalId: req.body?.approvalId,
    impact: req.body?.impact || 'Aplicação controlada pelo Bot Atual com snapshot prévio.',
    rollback: req.body?.rollback || 'rb-ldap-restore --snapshot-id=SNAP-GLPI-8841',
    operator: req.body?.operator,
    idempotencyKey: req.body?.idempotencyKey || req.header('X-Idempotency-Key'),
    token: headerToken,
  });
  res.json(result);
});

// Local UI preferences endpoint (Section 3 & Section 11: ui_preferences in SQLite local)
apiRouter.post('/preferences', (req: Request, res: Response) => {
  const { key, value } = req.body || {};
  if (!key || typeof key !== 'string') {
    res.status(400).json({ ok: false, message: 'Chave de preferência inválida.' });
    return;
  }
  const updated = panelDb.setPreference(key, String(value ?? ''));
  res.json({
    ok: true,
    preferences: updated,
  });
});
