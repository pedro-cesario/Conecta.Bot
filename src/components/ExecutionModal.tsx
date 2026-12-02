import React, { useState } from 'react';
import {
  ShieldAlert,
  Play,
  Terminal,
  RotateCcw,
  FileCode2,
  CheckCircle2,
  AlertTriangle,
  X,
  Lock,
} from 'lucide-react';

export interface ExecutionModalConfig {
  mode: 'SIMULATE' | 'EXECUTE' | 'APPROVE' | 'REJECT';
  title: string;
  actionName: string;
  environment: 'HOMOLOGAÇÃO (3006)' | 'PRODUÇÃO (3001)';
  glpiTicket: string;
  runbook: string;
  impact: string;
  rollback: string;
  contextDocPath?: string;
  approvalId?: string;
  incidentId?: string;
  apiEndpointAvailable?: boolean;
}

interface ExecutionModalProps {
  config: ExecutionModalConfig | null;
  onClose: () => void;
  onConfirm: (params: {
    operator: string;
    note: string;
    token: string;
    idempotencyKey: string;
  }) => Promise<void>;
  isSubmitting: boolean;
}

export const ExecutionModal: React.FC<ExecutionModalProps> = ({
  config,
  onClose,
  onConfirm,
  isSubmitting,
}) => {
  const [operator, setOperator] = useState('coord.sre@conecta.local');
  const [note, setNote] = useState(
    'Conferido parecer AGY, evidência de homologação (3006), chamado GLPI e comando de rollback.'
  );
  const [token, setToken] = useState('');
  const [idempotencyKey] = useState(
    () => `idemp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  );

  if (!config) return null;

  const isProd = config.environment.includes('3001');
  const isNotAvailable = config.apiEndpointAvailable === false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm({
      operator,
      note,
      token,
      idempotencyKey,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-800 dark:bg-[#111827] dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            {isProd ? (
              <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            ) : (
              <Play className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            )}
            <div>
              <h2 className="font-display text-base font-semibold tracking-tight">
                {config.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Encaminhamento delegado ao Bot Atual (Fonte Única de Verdade) · Sem execução local no painel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            aria-label="Fechar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {/* Mode Banner */}
          <div
            className={`flex items-start justify-between gap-4 border p-3.5 text-xs ${
              isNotAvailable
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                : isProd
                ? 'border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-300'
                : 'border-blue-500/40 bg-blue-500/10 text-blue-800 dark:text-blue-300'
            }`}
          >
            <div className="space-y-1">
              <div className="font-semibold">
                {isNotAvailable
                  ? 'API DO BOT ATUAL PENDENTE (NOT_AVAILABLE)'
                  : config.mode === 'SIMULATE'
                  ? 'MODO SIMULAÇÃO (DRY-RUN EM HOMOLOGAÇÃO 3006 — NÃO ALTERA PRODUÇÃO)'
                  : isProd
                  ? 'EXECUÇÃO EM AMBIENTE DE PRODUÇÃO (http://192.168.4.20:3001)'
                  : 'EXECUÇÃO CONTROLADA EM HOMOLOGAÇÃO (http://192.168.4.20:3006)'}
              </div>
              <p className="opacity-90">
                {isNotAvailable
                  ? 'Este comando ainda não possui endpoint no Bot Atual. O painel registrará a tentativa como NOT_AVAILABLE na auditoria, sem criar execução paralela.'
                  : 'A tela será atualizada somente após o retorno oficial do Bot Atual com o requestId e resultado.'}
              </p>
            </div>
            <span className="font-mono text-[11px] font-medium whitespace-nowrap">
              {config.mode}
            </span>
          </div>

          {/* Mandatory Section 12 Inspection Grid */}
          <div className="grid grid-cols-1 gap-3 border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900/60">
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Ação Solicitada
              </span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {config.actionName}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Ambiente Alvo
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {config.environment}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Chamado GLPI Vinculado
              </span>
              <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                {config.glpiTicket}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Runbook Catalogado no Bot Atual
              </span>
              <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                {config.runbook}
              </span>
            </div>
            {config.contextDocPath && (
              <div className="sm:col-span-2">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  Documento Markdown de Contexto (Somente Leitura)
                </span>
                <span className="flex items-center gap-1.5 font-mono text-slate-700 dark:text-slate-300">
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                  {config.contextDocPath}
                </span>
              </div>
            )}
          </div>

          {/* Impact & Rollback */}
          <div className="space-y-3 text-xs">
            <div className="border border-slate-200 p-3 dark:border-slate-800">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                Impacto Operacional Estimado
              </div>
              <p className="text-slate-600 dark:text-slate-400">{config.impact}</p>
            </div>

            <div className="border border-slate-200 p-3 dark:border-slate-800">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <RotateCcw className="h-3.5 w-3.5 text-emerald-500" />
                Comando / Plano de Rollback no Bot Atual
              </div>
              <code className="block bg-slate-100 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:bg-slate-950 dark:text-emerald-300">
                {config.rollback}
              </code>
            </div>
          </div>

          {/* Operator, Note & Optional X-Conecta-Bot-Token */}
          <div className="grid grid-cols-1 gap-3 pt-1 text-xs sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Operador / Aprovador Responsável
              </label>
              <input
                type="text"
                required
                value={operator}
                onChange={(e) => setOperator(e.target.value)}
                className="w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                <Lock className="h-3 w-3 text-slate-400" />
                Header X-Conecta-Bot-Token (Opcional em Dev)
              </label>
              <input
                type="password"
                placeholder="Token interno para rota mutável"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Justificativa / Parecer de Auditoria (GLPI)
              </label>
              <textarea
                rows={2}
                required
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="font-mono">
              Idempotency-Key: <strong className="text-slate-700 dark:text-slate-300">{idempotencyKey}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white transition-colors ${
                  config.mode === 'REJECT'
                    ? 'bg-red-600 hover:bg-red-700'
                    : isProd && config.mode !== 'SIMULATE'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                <Terminal className="h-3.5 w-3.5" />
                {isSubmitting
                  ? 'Aguardando Bot Atual...'
                  : config.mode === 'SIMULATE'
                  ? 'Enviar Simulação ao Bot Atual'
                  : config.mode === 'APPROVE'
                  ? 'Confirmar Aprovação no Bot Atual'
                  : config.mode === 'REJECT'
                  ? 'Confirmar Recusa no Bot Atual'
                  : 'Encaminhar Execução ao Bot Atual'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
