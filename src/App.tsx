import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  BookOpen,
  GitBranch,
  AlertTriangle,
  CheckSquare,
  History,
  Server,
  Settings,
  Sun,
  Moon,
  RefreshCw,
  Play,
  Terminal,
  ShieldCheck,
  FileCode2,
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  Cpu,
  ArrowUpRight,
} from 'lucide-react';
import {
  NavPageId,
  IncidentRecord,
  ApprovalRecord,
  AuditEventRecord,
  OperationalFlowSpec,
  apiGet,
  apiPost,
} from './services/api.ts';
import { ExecutionModal, ExecutionModalConfig } from './components/ExecutionModal.tsx';
import { FlowsView } from './components/FlowsView.tsx';
import { KnowledgeView } from './components/KnowledgeView.tsx';

export default function App() {
  const [activePage, setActivePage] = useState<NavPageId>('overview');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmittingModal, setIsSubmittingModal] = useState(false);

  // Operational state loaded from thin backend (/api/*)
  const [statusData, setStatusData] = useState<any>(null);
  const [servicesData, setServicesData] = useState<any>(null);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>('INC-2026-0142');
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [flows, setFlows] = useState<OperationalFlowSpec[]>([]);
  const [targetContextDocId, setTargetContextDocId] = useState<string | null>(null);

  // Filters
  const [incidentEnvFilter, setIncidentEnvFilter] = useState<string>('ALL');
  const [auditEnvFilter, setAuditEnvFilter] = useState<string>('ALL');

  // Action feedback banner (shows requestId, origin, result per Section 16)
  const [lastOperationReceipt, setLastOperationReceipt] = useState<{
    ok: boolean;
    title: string;
    requestId: string;
    origin: string;
    availability: string;
    details: string;
    idempotentReplay?: boolean;
  } | null>(null);

  // Modal state for Execute / Simulate / Approve / Reject
  const [modalConfig, setModalConfig] = useState<ExecutionModalConfig | null>(null);

  const syncThemeClass = (nextTheme: 'dark' | 'light') => {
    setTheme(nextTheme);
    if (nextTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const fetchAllOperationalData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [statusRes, srvRes, incRes, aprRes, audRes, flowsRes] = await Promise.all([
        apiGet<any>('/api/status'),
        apiGet<any>('/api/services'),
        apiGet<{ ok: boolean; data: IncidentRecord[] }>('/api/incidents'),
        apiGet<{ ok: boolean; data: ApprovalRecord[] }>('/api/approvals'),
        apiGet<{ ok: boolean; data: AuditEventRecord[] }>('/api/audit'),
        apiGet<{ ok: boolean; data: OperationalFlowSpec[] }>('/api/flows'),
      ]);

      setStatusData(statusRes);
      setServicesData(srvRes?.data || null);
      if (incRes?.data) setIncidents(incRes.data);
      if (aprRes?.data) setApprovals(aprRes.data);
      if (audRes?.data) setAuditEvents(audRes.data);
      if (flowsRes?.data) setFlows(flowsRes.data);

      const savedTheme = statusRes?.preferences?.theme;
      if (savedTheme === 'light' || savedTheme === 'dark') {
        syncThemeClass(savedTheme);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllOperationalData();
  }, [fetchAllOperationalData]);

  const handleToggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    syncThemeClass(next);
    await apiPost('/api/preferences', { key: 'theme', value: next });
  };

  const handleOpenContextDoc = (docId: string) => {
    setTargetContextDocId(docId);
    setActivePage('knowledge');
  };

  const handleRequestIncidentAnalysis = async (incident: IncidentRecord) => {
    const res = await apiPost<any>(`/api/incidents/${incident.id}/analyze`, {
      operator: 'coord.sre@conecta.local',
      forceRefresh: true,
    });
    setLastOperationReceipt({
      ok: Boolean(res.ok),
      title: `Análise AGY solicitada para ${incident.id} (${incident.glpiTicket})`,
      requestId: res.requestId || 'req-agy',
      origin: res.origin || 'CURRENT_BOT',
      availability: res.availability || 'SIMULATED_ADAPTER',
      details:
        res.notAvailableReason ||
        `Parecer AGY atualizado pelo Bot Atual e vinculado ao chamado ${incident.glpiTicket}.`,
      idempotentReplay: res.idempotentReplay,
    });
    await fetchAllOperationalData();
  };

  const handleConfirmModalAction = async (params: {
    operator: string;
    note: string;
    token: string;
    idempotencyKey: string;
  }) => {
    if (!modalConfig) return;
    setIsSubmittingModal(true);
    try {
      let res: any;

      if (modalConfig.mode === 'SIMULATE' && modalConfig.incidentId) {
        res = await apiPost<any>(
          `/api/incidents/${modalConfig.incidentId}/simulate`,
          {
            operator: params.operator,
            targetEnvironment: modalConfig.environment,
            idempotencyKey: params.idempotencyKey,
          },
          { token: params.token, idempotencyKey: params.idempotencyKey }
        );
      } else if (modalConfig.mode === 'APPROVE' && modalConfig.approvalId) {
        res = await apiPost<any>(
          `/api/approvals/${modalConfig.approvalId}/approve`,
          {
            reviewer: params.operator,
            note: params.note,
            idempotencyKey: params.idempotencyKey,
          },
          { token: params.token, idempotencyKey: params.idempotencyKey }
        );
      } else if (modalConfig.mode === 'REJECT' && modalConfig.approvalId) {
        res = await apiPost<any>(
          `/api/approvals/${modalConfig.approvalId}/reject`,
          {
            reviewer: params.operator,
            note: params.note,
            idempotencyKey: params.idempotencyKey,
          },
          { token: params.token, idempotencyKey: params.idempotencyKey }
        );
      } else if (modalConfig.mode === 'SIMULATE') {
        res = await apiPost<any>(
          '/api/actions/simulate',
          {
            actionName: modalConfig.actionName,
            runbook: modalConfig.runbook,
            environment: modalConfig.environment,
            glpiTicket: modalConfig.glpiTicket,
            approvalId: modalConfig.approvalId,
            impact: modalConfig.impact,
            rollback: modalConfig.rollback,
            operator: params.operator,
            idempotencyKey: params.idempotencyKey,
          },
          { token: params.token, idempotencyKey: params.idempotencyKey }
        );
      } else {
        res = await apiPost<any>(
          '/api/actions/execute',
          {
            actionName: modalConfig.actionName,
            runbook: modalConfig.runbook,
            environment: modalConfig.environment,
            glpiTicket: modalConfig.glpiTicket,
            approvalId: modalConfig.approvalId,
            impact: modalConfig.impact,
            rollback: modalConfig.rollback,
            operator: params.operator,
            idempotencyKey: params.idempotencyKey,
          },
          { token: params.token, idempotencyKey: params.idempotencyKey }
        );
      }

      setLastOperationReceipt({
        ok: Boolean(res?.ok),
        title: `${modalConfig.title} (${modalConfig.glpiTicket})`,
        requestId: res?.requestId || 'req-mut',
        origin: res?.origin || 'CURRENT_BOT',
        availability: res?.availability || 'NOT_AVAILABLE',
        details:
          res?.notAvailableReason ||
          res?.message ||
          res?.data?.outputLog ||
          `Comando processado pelo Bot Atual no ambiente ${modalConfig.environment}.`,
        idempotentReplay: res?.idempotentReplay,
      });

      setModalConfig(null);
      await fetchAllOperationalData();
    } finally {
      setIsSubmittingModal(false);
    }
  };

  const selectedIncident =
    incidents.find((i) => i.id === selectedIncidentId) || incidents[0] || null;

  const filteredIncidents = incidents.filter((inc) =>
    incidentEnvFilter === 'ALL' ? true : inc.environment.includes(incidentEnvFilter)
  );

  const filteredAudit = auditEvents.filter((aud) =>
    auditEnvFilter === 'ALL' ? true : aud.environment.includes(auditEnvFilter)
  );

  const navItems: { id: NavPageId; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'overview', label: 'Visão Geral', icon: <LayoutDashboard className="h-4 w-4" /> },
    {
      id: 'knowledge',
      label: 'O que o bot sabe',
      icon: <BookOpen className="h-4 w-4" />,
      count: statusData?.metrics?.indexedMarkdownCount,
    },
    { id: 'flows', label: 'Fluxos', icon: <GitBranch className="h-4 w-4" />, count: 3 },
    {
      id: 'incidents',
      label: 'Incidentes',
      icon: <AlertTriangle className="h-4 w-4" />,
      count: statusData?.metrics?.openIncidentsCount,
    },
    {
      id: 'approvals',
      label: 'Aprovações',
      icon: <CheckSquare className="h-4 w-4" />,
      count: statusData?.metrics?.pendingApprovalsCount,
    },
    { id: 'audit', label: 'Auditoria', icon: <History className="h-4 w-4" /> },
    { id: 'services', label: 'Serviços', icon: <Server className="h-4 w-4" /> },
    { id: 'config', label: 'Configuração', icon: <Settings className="h-4 w-4" /> },
  ];

  const currentNavLabel = navItems.find((n) => n.id === activePage)?.label || 'Visão Geral';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Top Bar Contract (3 zones: Brand | Quick Nav / Context Breadcrumb | Primary Action) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-3.5 dark:border-slate-800 dark:bg-[#111827]">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#overview"
          onClick={(e) => {
            e.preventDefault();
            setActivePage('overview');
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
        >
          Conecta.Bot
        </a>

        {/* Zone 2: 5 concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600 dark:text-slate-300">
          <button
            type="button"
            onClick={() => setActivePage('overview')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Conecta / {currentNavLabel}
          </button>
          <button
            type="button"
            onClick={() => setActivePage('knowledge')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Contexto MD
          </button>
          <button
            type="button"
            onClick={() => setActivePage('flows')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Fluxogramas
          </button>
          <button
            type="button"
            onClick={() => setActivePage('incidents')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Incidentes GLPI
          </button>
          <button
            type="button"
            onClick={() => setActivePage('approvals')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Aprovações
          </button>
        </nav>

        {/* Zone 3: Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() =>
              setModalConfig({
                mode: 'SIMULATE',
                title: 'Simular Runbook Homologado (Ambiente 3006)',
                actionName: 'Simulação Preventiva de Reconciliação TASY x LDAP',
                environment: 'HOMOLOGAÇÃO (3006)',
                glpiTicket: 'GLPI-2026-8841',
                runbook: 'RB-LDAP-RECONCILE-01',
                impact:
                  'Execução dry-run no Conecta Homologação (http://192.168.4.20:3006). Nenhuma alteração em Produção (3001).',
                rollback: 'rb-ldap-restore --snapshot-id=SNAP-GLPI-8841 --env=hml',
                contextDocPath: 'ajustes/2026-12-02-reconciliacao-tasy-ldap.md',
                apiEndpointAvailable: true,
              })
            }
            className="bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            Simular em 3006
          </button>
        </div>
      </header>

      {/* Workspace Layout: Sidebar (250px) + Main Content */}
      <div className="flex min-h-[calc(100vh-57px)]">
        {/* Sidebar Navigation (8 Mandatory Pages) */}
        <aside className="w-64 shrink-0 border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3 px-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Porta Oficial: :8098 · Fonte: Bot Atual
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePage(item.id)}
                  className={`flex w-full items-center justify-between px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isActive ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Workspace Toolbar Utilities (Theme & Refresh) */}
          <div className="mt-6 space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={handleToggleTheme}
              className="flex w-full items-center justify-between border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <span className="flex items-center gap-2">
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-slate-600" />
                )}
                <span>Tema: {theme === 'dark' ? 'Escuro (NOC)' : 'Claro'}</span>
              </span>
              <span className="font-mono text-[10px] text-slate-400">Alternar</span>
            </button>

            <button
              type="button"
              onClick={fetchAllOperationalData}
              className="flex w-full items-center justify-between border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <span className="flex items-center gap-2">
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Sincronizar Bot Atual</span>
              </span>
              <span className="font-mono text-[10px] text-slate-400">GET /api</span>
            </button>
          </div>

          {/* Architectural Guardrail Box */}
          <div className="mt-6 border border-slate-200 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            <div className="mb-1 font-semibold text-slate-900 dark:text-slate-200">
              Fonte Única de Verdade
            </div>
            O painel não conecta diretamente a TASY, LDAP, GLPI, Telegram ou AGY. Todo comando mutável é encaminhado ao Bot Atual com <code className="font-mono">requestId</code>.
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 overflow-y-auto p-6 lg:p-8">
          <div className="mx-auto max-w-[1240px] space-y-6">
            {/* Operation Receipt Banner (RequestId, Origin, Result) */}
            {lastOperationReceipt && (
              <div
                className={`flex flex-col justify-between gap-3 border p-4 text-xs sm:flex-row sm:items-center ${
                  lastOperationReceipt.availability === 'NOT_AVAILABLE' || !lastOperationReceipt.ok
                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                    : 'border-emerald-500/50 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    <span>{lastOperationReceipt.title}</span>
                    <span>·</span>
                    <span className="font-mono">
                      requestId: {lastOperationReceipt.requestId}
                    </span>
                    <span>·</span>
                    <span className="font-mono">
                      origem: {lastOperationReceipt.origin}
                    </span>
                    {lastOperationReceipt.idempotentReplay && (
                      <>
                        <span>·</span>
                        <span className="font-mono text-amber-600 dark:text-amber-300">
                          IDEMPOTENT_REPLAY (Callback duplicado bloqueado)
                        </span>
                      </>
                    )}
                  </div>
                  <p className="opacity-90">{lastOperationReceipt.details}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setLastOperationReceipt(null)}
                  className="self-end border border-current/30 px-2.5 py-1 text-[11px] hover:bg-black/10 sm:self-center"
                >
                  Fechar recibo
                </button>
              </div>
            )}

            {/* 1. VISÃO GERAL */}
            {activePage === 'overview' && (
              <div className="space-y-6">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
                  <div>
                    <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                      Visão Geral Operacional — Conecta.Bot
                    </h1>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Saúde dos serviços Conecta (3001 Produção e 3006 Homologação), incidentes abertos no GLPI, pareceres AGY e aprovações pendentes.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                    <span>Modo Cliente: {statusData?.availability || 'SIMULATED_ADAPTER'}</span>
                    <span>·</span>
                    <span className="tabular-nums">Porta: {statusData?.configurationStatus?.[1]?.displayValue || '8098'}</span>
                  </div>
                </div>

                {/* 4 KPI Strip */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => setActivePage('services')}
                    className="border border-slate-200 bg-white p-4 text-left hover:border-blue-500 transition-colors dark:border-slate-800 dark:bg-[#111827]"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Saúde dos Serviços
                    </div>
                    <div className="mt-1 font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      4 / 4 Ativos
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      3001 Prod · 3006 Hml · Bot · :8098
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePage('incidents')}
                    className="border border-slate-200 bg-white p-4 text-left hover:border-blue-500 transition-colors dark:border-slate-800 dark:bg-[#111827]"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Incidentes Abertos (Agrupados)
                    </div>
                    <div className="mt-1 font-display text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {statusData?.metrics?.openIncidentsCount ?? 2} abertos
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      44 ocorrências correlacionadas no GLPI
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePage('approvals')}
                    className="border border-slate-200 bg-white p-4 text-left hover:border-blue-500 transition-colors dark:border-slate-800 dark:bg-[#111827]"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Aprovações Humanas Pendentes
                    </div>
                    <div className="mt-1 font-display text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      {statusData?.metrics?.pendingApprovalsCount ?? 2} pendentes
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      1 Homologação (3006) · 1 Produção (3001)
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePage('knowledge')}
                    className="border border-slate-200 bg-white p-4 text-left hover:border-blue-500 transition-colors dark:border-slate-800 dark:bg-[#111827]"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Base Markdown (`context_conecta`)
                    </div>
                    <div className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {statusData?.metrics?.indexedMarkdownCount ?? 5} docs
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      SHA-256 verificado · Somente leitura
                    </div>
                  </button>
                </div>

                {/* Split Row: Active Incidents & Pending Approvals */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  {/* Left 7 cols: Active Incidents Summary */}
                  <div className="border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-[#111827]">
                    <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                      <div>
                        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Incidentes Recentes e Pareceres AGY
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Fonte de verdade: Bot Atual · Chamados GLPI vinculados
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActivePage('incidents')}
                        className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Ver todos
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="space-y-3">
                      {incidents.map((inc) => (
                        <div
                          key={inc.id}
                          className="border border-slate-200 p-3.5 dark:border-slate-800"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 font-mono">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {inc.id}
                              </span>
                              <span>·</span>
                              <span className="text-blue-600 dark:text-blue-400">
                                {inc.glpiTicket}
                              </span>
                              <span>·</span>
                              <span>{inc.environment}</span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {inc.occurrences} ocorrências agrupadas
                            </span>
                          </div>

                          <h3 className="mt-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {inc.title}
                          </h3>

                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                            <strong>Parecer AGY ({Math.round(inc.agyAnalysis.confidence * 100)}%):</strong>{' '}
                            {inc.agyAnalysis.recommendation}
                          </p>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800/80">
                            <span className="font-mono text-[11px] text-slate-500">
                              Runbook: {inc.agyAnalysis.suggestedRunbook} · Status: {inc.status}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedIncidentId(inc.id);
                                  setActivePage('incidents');
                                }}
                                className="border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                Inspecionar
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setModalConfig({
                                    mode: 'SIMULATE',
                                    title: `Simular Correção em Homologação (${inc.id})`,
                                    actionName: inc.title,
                                    environment: 'HOMOLOGAÇÃO (3006)',
                                    glpiTicket: inc.glpiTicket,
                                    runbook: inc.agyAnalysis.suggestedRunbook,
                                    impact: inc.agyAnalysis.estimatedImpact,
                                    rollback: inc.agyAnalysis.rollbackPlan,
                                    contextDocPath: inc.contextDocPath,
                                    incidentId: inc.id,
                                    apiEndpointAvailable: true,
                                  })
                                }
                                className="bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
                              >
                                Simular em 3006
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Right 5 cols: Pending Approvals & Known Environments */}
                  <div className="space-y-6 lg:col-span-5">
                    <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                      <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Fila de Aprovação Humana
                        </h2>
                        <button
                          type="button"
                          onClick={() => setActivePage('approvals')}
                          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Gerenciar
                        </button>
                      </div>

                      <div className="space-y-3">
                        {approvals.map((apr) => (
                          <div
                            key={apr.id}
                            className="border border-slate-200 p-3 text-xs dark:border-slate-800"
                          >
                            <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                              <span>
                                {apr.id} · {apr.glpiTicket}
                              </span>
                              <span>{apr.environment}</span>
                            </div>
                            <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                              {apr.title}
                            </div>
                            <div className="mt-1 font-mono text-[11px] text-slate-500">
                              Estágio: {apr.stage} · Runbook: {apr.runbook}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Section 4 Known Environments Table */}
                    <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                      <h2 className="mb-3 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Ambientes Conhecidos (Seção 4 do Contrato)
                      </h2>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                              <th className="pb-2 font-medium">Recurso</th>
                              <th className="pb-2 font-medium">Endereço / Porta</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono text-[11px] dark:divide-slate-800/70">
                            {(statusData?.knownEnvironments || []).map((envRow: any, idx: number) => (
                              <tr key={idx}>
                                <td className="py-2 font-sans text-slate-700 dark:text-slate-300">
                                  {envRow.resource}
                                </td>
                                <td className="py-2 text-slate-900 dark:text-slate-100 tabular-nums">
                                  {envRow.address}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. O QUE O BOT SABE */}
            {activePage === 'knowledge' && (
              <KnowledgeView initialDocId={targetContextDocId} />
            )}

            {/* 3. FLUXOS */}
            {activePage === 'flows' && (
              <FlowsView
                flows={flows}
                onOpenContextDoc={handleOpenContextDoc}
                onNavigate={setActivePage}
              />
            )}

            {/* 4. INCIDENTES */}
            {activePage === 'incidents' && (
              <div className="space-y-6">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
                  <div>
                    <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                      Incidentes Agrupados, Análise AGY e Chamados GLPI
                    </h1>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      O agrupamento e a correlação acontecem no Bot Atual. O painel consulta a fila oficial e encaminha solicitações de análise ou simulação em homologação (3006).
                    </p>
                  </div>

                  {/* Environment Filter */}
                  <div className="flex items-center gap-1 bg-slate-100 p-1 dark:bg-slate-900">
                    {['ALL', '3001', '3006'].map((envKey) => (
                      <button
                        key={envKey}
                        type="button"
                        onClick={() => setIncidentEnvFilter(envKey)}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                          incidentEnvFilter === envKey
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-700 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {envKey === 'ALL'
                          ? 'Todos Ambientes'
                          : envKey === '3001'
                          ? 'Produção (3001)'
                          : 'Homologação (3006)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  {/* Left 5 cols: Incident List */}
                  <div className="space-y-3 lg:col-span-5">
                    {filteredIncidents.map((inc) => {
                      const isSelected = selectedIncident?.id === inc.id;
                      return (
                        <button
                          key={inc.id}
                          type="button"
                          onClick={() => setSelectedIncidentId(inc.id)}
                          className={`w-full text-left border p-4 transition-colors ${
                            isSelected
                              ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#111827]'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono text-xs">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {inc.id} · {inc.glpiTicket}
                            </span>
                            <span className="text-slate-500 tabular-nums">
                              {inc.occurrences}x
                            </span>
                          </div>
                          <h3 className="mt-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {inc.title}
                          </h3>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{inc.environment}</span>
                            <span>·</span>
                            <span>Severidade: {inc.severity}</span>
                            <span>·</span>
                            <span>Status: {inc.status}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right 7 cols: Incident Detail, AGY Parecer, Evidence Logs & History */}
                  <div className="border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-[#111827]">
                    {selectedIncident && (
                      <div className="space-y-5">
                        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {selectedIncident.id}
                              </span>
                              <span>·</span>
                              <span className="text-blue-600 dark:text-blue-400">
                                Chamado {selectedIncident.glpiTicket}
                              </span>
                              <span>·</span>
                              <span>{selectedIncident.environment}</span>
                            </div>
                            <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                              {selectedIncident.title}
                            </h2>
                            <div className="mt-1 font-mono text-xs text-slate-500">
                              Fingerprint: {selectedIncident.fingerprint} · Ocorrências agrupadas:{' '}
                              <strong className="tabular-nums">{selectedIncident.occurrences}</strong>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleRequestIncidentAnalysis(selectedIncident)}
                              className="border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              Solicitar Reanálise AGY
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setModalConfig({
                                  mode: 'SIMULATE',
                                  title: `Simular Correção (${selectedIncident.id})`,
                                  actionName: selectedIncident.title,
                                  environment: 'HOMOLOGAÇÃO (3006)',
                                  glpiTicket: selectedIncident.glpiTicket,
                                  runbook: selectedIncident.agyAnalysis.suggestedRunbook,
                                  impact: selectedIncident.agyAnalysis.estimatedImpact,
                                  rollback: selectedIncident.agyAnalysis.rollbackPlan,
                                  contextDocPath: selectedIncident.contextDocPath,
                                  incidentId: selectedIncident.id,
                                  apiEndpointAvailable: true,
                                })
                              }
                              className="bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                            >
                              Simular em Homologação (3006)
                            </button>
                          </div>
                        </div>

                        {/* AGY Analysis Box */}
                        <div className="border border-slate-200 bg-slate-50 p-4 text-xs space-y-2.5 dark:border-slate-800 dark:bg-slate-900/60">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                              <Cpu className="h-4 w-4 text-blue-500" />
                              Parecer Técnico AGY ({selectedIncident.agyAnalysis.analysisId})
                            </span>
                            <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                              Confiança: {Math.round(selectedIncident.agyAnalysis.confidence * 100)}%
                            </span>
                          </div>

                          <div>
                            <strong className="text-slate-700 dark:text-slate-300">Causa Raiz Investigada: </strong>
                            <span className="text-slate-600 dark:text-slate-400">
                              {selectedIncident.agyAnalysis.rootCause}
                            </span>
                          </div>

                          <div>
                            <strong className="text-slate-700 dark:text-slate-300">Recomendação do Bot Atual: </strong>
                            <span className="text-slate-600 dark:text-slate-400">
                              {selectedIncident.agyAnalysis.recommendation}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-2 border-t border-slate-200 pt-2 sm:grid-cols-2 dark:border-slate-800">
                            <div>
                              <span className="text-slate-500">Runbook Recomendado: </span>
                              <code className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {selectedIncident.agyAnalysis.suggestedRunbook}
                              </code>
                            </div>
                            <div>
                              <span className="text-slate-500">Markdown Vinculado: </span>
                              <button
                                type="button"
                                onClick={() => handleOpenContextDoc(selectedIncident.contextDocId)}
                                className="font-mono text-blue-600 hover:underline dark:text-blue-400"
                              >
                                {selectedIncident.contextDocPath}
                              </button>
                            </div>
                            <div className="sm:col-span-2">
                              <span className="text-slate-500">Rollback Planejado: </span>
                              <code className="font-mono text-slate-800 dark:text-emerald-300">
                                {selectedIncident.agyAnalysis.rollbackPlan}
                              </code>
                            </div>
                          </div>
                        </div>

                        {/* Evidence Logs returned by Current Bot */}
                        <div>
                          <h3 className="mb-2 font-display text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Logs e Evidências Devolvidos pelo Bot Atual
                          </h3>
                          <pre className="overflow-x-auto border border-slate-200 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-200 dark:border-slate-800">
                            {selectedIncident.evidenceLogs.join('\n')}
                          </pre>
                        </div>

                        {/* Incident History */}
                        <div>
                          <h3 className="mb-2 font-display text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Histórico do Chamado ({selectedIncident.glpiTicket} — {selectedIncident.glpiStatus})
                          </h3>
                          <div className="space-y-2">
                            {selectedIncident.history.map((h, idx) => (
                              <div
                                key={idx}
                                className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs last:border-b-0 dark:border-slate-800/70"
                              >
                                <div>
                                  <span className="font-medium text-slate-900 dark:text-slate-100">
                                    {h.event}
                                  </span>
                                  <span className="ml-2 text-slate-500">({h.actor})</span>
                                </div>
                                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                  {h.requestId} · {h.timestamp}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 5. APROVAÇÕES */}
            {activePage === 'approvals' && (
              <div className="space-y-6">
                <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
                  <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    Governança de Aprovações, Simulação e Execução Controlada
                  </h1>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Separação explícita entre Simulação (3006), Aprovação Humana, Execução e Resultado. Comandos sem API no Bot Atual exibem <code className="font-mono">NOT_AVAILABLE</code>.
                  </p>
                </div>

                {/* Lifecycle Pipeline Visual Indicator */}
                <div className="grid grid-cols-1 gap-3 border border-slate-200 bg-white p-4 text-xs sm:grid-cols-4 dark:border-slate-800 dark:bg-[#111827]">
                  <div className="border-r border-slate-200 pr-3 last:border-r-0 dark:border-slate-800">
                    <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                      01. SIMULAÇÃO (HML 3006)
                    </div>
                    <div className="mt-0.5 font-semibold">Dry-Run sem alterar Produção</div>
                  </div>
                  <div className="border-r border-slate-200 pr-3 last:border-r-0 dark:border-slate-800">
                    <div className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                      02. APROVAÇÃO HUMANA
                    </div>
                    <div className="mt-0.5 font-semibold">Conferência de Evidência e Rollback</div>
                  </div>
                  <div className="border-r border-slate-200 pr-3 last:border-r-0 dark:border-slate-800">
                    <div className="font-mono text-[11px] text-purple-600 dark:text-purple-400">
                      03. EXECUÇÃO NO BOT ATUAL
                    </div>
                    <div className="mt-0.5 font-semibold">Idempotência & Token Verificados</div>
                  </div>
                  <div>
                    <div className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                      04. RESULTADO & AUDITORIA
                    </div>
                    <div className="mt-0.5 font-semibold">Fechamento GLPI + Checksum MD</div>
                  </div>
                </div>

                {/* Approval Cards */}
                <div className="space-y-4">
                  {approvals.map((apr) => {
                    const isProd = apr.environment.includes('3001');
                    return (
                      <div
                        key={apr.id}
                        className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-3.5 dark:border-slate-800">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {apr.id}
                              </span>
                              <span>·</span>
                              <span className="text-blue-600 dark:text-blue-400">
                                {apr.glpiTicket}
                              </span>
                              <span>·</span>
                              <span
                                className={
                                  isProd
                                    ? 'font-semibold text-amber-600 dark:text-amber-400'
                                    : 'text-sky-600 dark:text-sky-400'
                                }
                              >
                                {apr.environment}
                              </span>
                              <span>·</span>
                              <span>Estágio: {apr.stage}</span>
                              {!apr.apiEndpointAvailable && (
                                <>
                                  <span>·</span>
                                  <span className="font-semibold text-amber-600 dark:text-amber-400">
                                    API: NOT_AVAILABLE
                                  </span>
                                </>
                              )}
                            </div>
                            <h2 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                              {apr.title}
                            </h2>
                          </div>

                          {/* Action Buttons */}
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setModalConfig({
                                  mode: 'SIMULATE',
                                  title: `Re-Simular em Homologação (${apr.id})`,
                                  actionName: apr.title,
                                  environment: 'HOMOLOGAÇÃO (3006)',
                                  glpiTicket: apr.glpiTicket,
                                  runbook: apr.runbook,
                                  impact: apr.impactDescription,
                                  rollback: apr.rollbackCommand,
                                  contextDocPath: apr.contextDocPath,
                                  approvalId: apr.id,
                                  apiEndpointAvailable: apr.apiEndpointAvailable,
                                })
                              }
                              className="border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              Simular (Dry-Run)
                            </button>

                            {apr.stage !== 'APPROVED_EXECUTED' && apr.stage !== 'REJECTED' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalConfig({
                                      mode: 'REJECT',
                                      title: `Recusar Mudança (${apr.id})`,
                                      actionName: apr.title,
                                      environment: apr.environment,
                                      glpiTicket: apr.glpiTicket,
                                      runbook: apr.runbook,
                                      impact: apr.impactDescription,
                                      rollback: apr.rollbackCommand,
                                      contextDocPath: apr.contextDocPath,
                                      approvalId: apr.id,
                                      apiEndpointAvailable: apr.apiEndpointAvailable,
                                    })
                                  }
                                  className="border border-red-600/40 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                                >
                                  Recusar
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalConfig({
                                      mode: 'APPROVE',
                                      title: `Aprovar Mudança (${apr.id})`,
                                      actionName: apr.title,
                                      environment: apr.environment,
                                      glpiTicket: apr.glpiTicket,
                                      runbook: apr.runbook,
                                      impact: apr.impactDescription,
                                      rollback: apr.rollbackCommand,
                                      contextDocPath: apr.contextDocPath,
                                      approvalId: apr.id,
                                      apiEndpointAvailable: apr.apiEndpointAvailable,
                                    })
                                  }
                                  className="bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                                >
                                  Aprovar
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setModalConfig({
                                  mode: 'EXECUTE',
                                  title: `Executar Runbook via Bot Atual (${apr.id})`,
                                  actionName: apr.title,
                                  environment: apr.environment,
                                  glpiTicket: apr.glpiTicket,
                                  runbook: apr.runbook,
                                  impact: apr.impactDescription,
                                  rollback: apr.rollbackCommand,
                                  contextDocPath: apr.contextDocPath,
                                  approvalId: apr.id,
                                  apiEndpointAvailable: apr.apiEndpointAvailable,
                                })
                              }
                              className="flex items-center gap-1.5 bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                            >
                              <Terminal className="h-3.5 w-3.5" />
                              Executar
                            </button>
                          </div>
                        </div>

                        {/* Details Grid: Parecer, Evidence, Impact, Rollback, Context MD */}
                        <div className="mt-4 grid grid-cols-1 gap-4 text-xs lg:grid-cols-2">
                          <div className="space-y-2">
                            <div>
                              <strong className="text-slate-700 dark:text-slate-300">Parecer AGY / Técnico: </strong>
                              <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                                {apr.agyParecer}
                              </p>
                            </div>
                            <div>
                              <strong className="text-slate-700 dark:text-slate-300">Evidências Registradas no GLPI: </strong>
                              <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                                {apr.evidenceSummary}
                              </p>
                            </div>
                            <div>
                              <strong className="text-slate-700 dark:text-slate-300">Impacto Esperado: </strong>
                              <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                                {apr.impactDescription}
                              </p>
                            </div>
                          </div>

                          <div className="space-y-2.5 border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
                            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                              <span>Runbook: <strong>{apr.runbook}</strong></span>
                              <button
                                type="button"
                                onClick={() => handleOpenContextDoc(apr.contextDocId)}
                                className="flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                              >
                                <FileCode2 className="h-3.5 w-3.5" />
                                {apr.contextDocPath}
                              </button>
                            </div>

                            <div>
                              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                Output da Simulação / Validação Devolvido pelo Bot Atual:
                              </div>
                              <pre className="mt-1 overflow-x-auto bg-slate-950 p-2.5 font-mono text-[11px] text-emerald-300">
                                {apr.simulationOutput}
                              </pre>
                            </div>

                            <div>
                              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                Plano e Comando de Rollback:
                              </div>
                              <code className="mt-0.5 block bg-slate-200/70 px-2 py-1 font-mono text-[11px] text-slate-900 dark:bg-slate-950 dark:text-amber-300">
                                {apr.rollbackCommand}
                              </code>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 6. AUDITORIA */}
            {activePage === 'audit' && (
              <div className="space-y-6">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
                  <div>
                    <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                      Trilha de Auditoria e Timeline de Eventos
                    </h1>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Registro cronológico com ator, ambiente, chamado GLPI, documento Markdown, <code className="font-mono">requestId</code>, origem e checksum SHA-256.
                    </p>
                  </div>

                  <div className="flex items-center gap-1 bg-slate-100 p-1 dark:bg-slate-900">
                    {['ALL', '3001', '3006'].map((envKey) => (
                      <button
                        key={envKey}
                        type="button"
                        onClick={() => setAuditEnvFilter(envKey)}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                          auditEnvFilter === envKey
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-700 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {envKey === 'ALL'
                          ? 'Todos'
                          : envKey === '3001'
                          ? 'Produção (3001)'
                          : 'Homologação (3006)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                        <th className="px-4 py-3 font-medium">Timestamp / RequestId</th>
                        <th className="px-4 py-3 font-medium">Ator & Origem</th>
                        <th className="px-4 py-3 font-medium">Ação & Alvo</th>
                        <th className="px-4 py-3 font-medium">Ambiente / GLPI</th>
                        <th className="px-4 py-3 font-medium">Resultado & Checksum</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredAudit.map((aud) => (
                        <tr key={aud.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40">
                          <td className="px-4 py-3 font-mono text-[11px] tabular-nums">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {aud.id} · {aud.requestId}
                            </div>
                            <div className="text-slate-500">{aud.timestamp}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {aud.actor}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {aud.origin}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {aud.action}
                            </div>
                            <div className="text-slate-600 dark:text-slate-400">
                              {aud.details}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                              Contexto: {aud.contextPath}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px]">
                            <div className="text-slate-900 dark:text-slate-100">
                              {aud.environment}
                            </div>
                            <div className="text-blue-600 dark:text-blue-400">
                              {aud.glpiTicket}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px]">
                            <div className="flex items-center gap-1.5 font-semibold">
                              {aud.result === 'SUCCESS' || aud.result === 'APPROVED' ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                              ) : aud.result === 'REJECTED' ? (
                                <XCircle className="h-3.5 w-3.5 text-red-500" />
                              ) : (
                                <Clock className="h-3.5 w-3.5 text-amber-500" />
                              )}
                              <span>{aud.result}</span>
                            </div>
                            <div className="mt-0.5 text-slate-500">{aud.checksum}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 7. SERVIÇOS */}
            {activePage === 'services' && (
              <div className="space-y-6">
                <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
                  <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    Serviços Monitorados e Dependências Informadas pelo Bot Atual
                  </h1>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Conecta 3001 (Produção), Conecta 3006 (Homologação), Bot Atual e integrações reportadas pela fonte de verdade.
                  </p>
                </div>

                {/* Core Services Grid */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {(servicesData?.services || []).map((srv: any) => (
                    <div
                      key={srv.id}
                      className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                        <div>
                          <span className="font-mono text-xs text-slate-500">
                            {srv.environment}
                          </span>
                          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                            {srv.name}
                          </h2>
                        </div>
                        <span className="flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-4 w-4" />
                          {srv.status}
                        </span>
                      </div>

                      <div className="mt-3 space-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-500">URL / Endpoint:</span>
                          <code className="font-mono text-slate-900 dark:text-slate-100">
                            {srv.url}
                          </code>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Versão Reportada:</span>
                          <span className="font-mono tabular-nums">{srv.version}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Latência de Leitura:</span>
                          <span className="font-mono tabular-nums">{srv.latencyMs} ms</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Diretório de Contexto:</span>
                          <code className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {srv.contextPath}
                          </code>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Dependencies Reported by Current Bot */}
                <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                  <h2 className="mb-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Dependências Externas Operadas Exclusivamente pelo Bot Atual
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                          <th className="pb-2.5 font-medium">Integração</th>
                          <th className="pb-2.5 font-medium">Responsável pela Conexão</th>
                          <th className="pb-2.5 font-medium">Acesso Direto pelo Painel (:8098)</th>
                          <th className="pb-2.5 font-medium">Estado Informado pelo Bot</th>
                          <th className="pb-2.5 font-medium">Papel</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(servicesData?.dependenciesReportedByBot || []).map((dep: any) => (
                          <tr key={dep.id}>
                            <td className="py-3 font-semibold text-slate-900 dark:text-slate-100">
                              {dep.name}
                            </td>
                            <td className="py-3 font-mono">{dep.owner}</td>
                            <td className="py-3 font-mono text-emerald-600 dark:text-emerald-400">
                              DESABILITADO (Isolado no Bot Atual)
                            </td>
                            <td className="py-3 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                              {dep.status}
                            </td>
                            <td className="py-3 text-slate-600 dark:text-slate-400">
                              {dep.details}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 8. CONFIGURAÇÃO (ZERO-SECRET) */}
            {activePage === 'config' && (
              <div className="space-y-6">
                <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
                  <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    Status de Configuração & Banco Local (Zero-Secret)
                  </h1>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Conforme Seções 6.8 e 13 do contrato: esta tela exibe exclusivamente o estado das variáveis do painel e nunca expõe tokens, senhas ou credenciais de TASY, LDAP, GLPI, Telegram ou AGY.
                  </p>
                </div>

                {/* Environment Variables Status Table */}
                <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Variáveis de Ambiente do Container (`conecta-bot`)
                    </h2>
                    <span className="flex items-center gap-1.5 font-mono text-xs text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="h-4 w-4" />
                      Zero Segredos Expostos
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                          <th className="pb-2.5 font-medium">Variável</th>
                          <th className="pb-2.5 font-medium">Status</th>
                          <th className="pb-2.5 font-medium">Valor / Máscara Segura</th>
                          <th className="pb-2.5 font-medium">Finalidade</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(statusData?.configurationStatus || []).map((cfg: any) => (
                          <tr key={cfg.variable}>
                            <td className="py-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {cfg.variable}
                            </td>
                            <td className="py-3 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                              {cfg.status}
                            </td>
                            <td className="py-3 font-mono text-[11px]">
                              {cfg.secret ? (
                                <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                                  <Lock className="h-3 w-3" />
                                  {cfg.displayValue}
                                </span>
                              ) : (
                                cfg.displayValue
                              )}
                            </td>
                            <td className="py-3 text-slate-600 dark:text-slate-400">
                              {cfg.description}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Local SQLite Cache & Tables Inspection (Section 11) */}
                <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                  <h2 className="mb-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Banco SQLite Local do Painel (Seção 11 — Somente Cache e Preferências)
                  </h2>
                  <p className="mb-4 text-xs text-slate-600 dark:text-slate-400">
                    Caminho configurado: <code className="font-mono">{statusData?.database?.sqlitePath}</code> · Engine: <code className="font-mono">{statusData?.database?.engine}</code>
                  </p>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                    {['bot_refs', 'ui_preferences', 'context_files', 'service_registry', 'audit_view_cache'].map(
                      (tableName) => (
                        <div
                          key={tableName}
                          className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60"
                        >
                          <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {tableName}
                          </div>
                          <div className="mt-1 font-mono text-lg font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                            {statusData?.database?.counts?.[tableName] ?? 0} registros
                          </div>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Controlled Execution & Approval Modal */}
      <ExecutionModal
        config={modalConfig}
        onClose={() => setModalConfig(null)}
        onConfirm={handleConfirmModalAction}
        isSubmitting={isSubmittingModal}
      />
    </div>
  );
}
