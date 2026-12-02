import React, { useState } from 'react';
import {
  GitBranch,
  Copy,
  Check,
  FileCode2,
  ArrowRight,
  ShieldCheck,
  Terminal,
  Cpu,
  UserCheck,
  Eye,
} from 'lucide-react';
import { OperationalFlowSpec, FlowNodeSpec, NavPageId } from '../services/api.ts';

interface FlowsViewProps {
  flows: OperationalFlowSpec[];
  onOpenContextDoc: (docId: string) => void;
  onNavigate: (page: NavPageId) => void;
}

export const FlowsView: React.FC<FlowsViewProps> = ({
  flows,
  onOpenContextDoc,
}) => {
  const [selectedFlowId, setSelectedFlowId] = useState<string>(
    flows[0]?.id || 'incidente-ate-analise'
  );
  const activeFlow = flows.find((f) => f.id === selectedFlowId) || flows[0];

  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    activeFlow?.nodes[0]?.id || 'A'
  );
  const [copiedMermaid, setCopiedMermaid] = useState(false);
  const [showMermaidSource, setShowMermaidSource] = useState(false);

  if (!activeFlow) {
    return null;
  }

  const activeNode: FlowNodeSpec =
    activeFlow.nodes.find((n) => n.id === selectedNodeId) || activeFlow.nodes[0];

  const handleSelectFlow = (flow: OperationalFlowSpec) => {
    setSelectedFlowId(flow.id);
    setSelectedNodeId(flow.nodes[0]?.id || 'A');
  };

  const handleCopyMermaid = () => {
    navigator.clipboard?.writeText(activeFlow.mermaidCode);
    setCopiedMermaid(true);
    setTimeout(() => setCopiedMermaid(false), 1800);
  };

  const getNodeTypeIcon = (type: FlowNodeSpec['type']) => {
    switch (type) {
      case 'trigger':
        return <Terminal className="h-4 w-4 text-blue-500" />;
      case 'decision':
        return <GitBranch className="h-4 w-4 text-amber-500" />;
      case 'human_gate':
        return <UserCheck className="h-4 w-4 text-emerald-500" />;
      case 'panel_view':
        return <Eye className="h-4 w-4 text-purple-500" />;
      default:
        return <Cpu className="h-4 w-4 text-sky-500" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Flow Selector */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Fluxogramas Operacionais Navegáveis
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Inspeção interativa dos 3 fluxos obrigatórios do contrato. Clique em qualquer etapa para inspecionar entradas, regras do Bot Atual e payloads.
          </p>
        </div>

        {/* Segmented Flow Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 dark:bg-slate-900">
          {flows.map((flow) => {
            const isSelected = flow.id === activeFlow.id;
            return (
              <button
                key={flow.id}
                type="button"
                onClick={() => handleSelectFlow(flow)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {flow.number}. {flow.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-column Interactive Flowchart Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 cols: Interactive Flowchart Canvas */}
        <div className="space-y-4 border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fluxo Obrigatório {activeFlow.number} · {activeFlow.category}
              </div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {activeFlow.title}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowMermaidSource((prev) => !prev)}
                className="border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {showMermaidSource ? 'Ver Grafo Interativo' : 'Código Mermaid'}
              </button>
              <button
                type="button"
                onClick={handleCopyMermaid}
                className="flex items-center gap-1.5 border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {copiedMermaid ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copiar Mermaid
                  </>
                )}
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400">
            {activeFlow.subtitle}
          </p>

          {showMermaidSource ? (
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Definição Oficial Mermaid (Seção {activeFlow.number} do Contrato):
              </div>
              <pre className="overflow-x-auto border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-300 dark:border-slate-800">
                {activeFlow.mermaidCode}
              </pre>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              {activeFlow.nodes.map((node, index) => {
                const isSelected = node.id === activeNode.id;
                const outgoingEdges = activeFlow.edges.filter((e) => e.from === node.id);

                return (
                  <div key={node.id} className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setSelectedNodeId(node.id)}
                      className={`w-full text-left border p-3.5 transition-colors ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                          : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-slate-300 bg-white font-mono text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                            {node.code}
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              {getNodeTypeIcon(node.type)}
                              <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {node.label}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                              {node.description}
                            </p>
                          </div>
                        </div>

                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {node.actor}
                        </span>
                      </div>

                      {/* Outgoing Transitions */}
                      {outgoingEdges.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-slate-200/70 pt-2 text-[11px] text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                          {outgoingEdges.map((edge) => {
                            const targetNode = activeFlow.nodes.find((n) => n.id === edge.to);
                            return (
                              <span key={`${edge.from}-${edge.to}`} className="flex items-center gap-1 font-mono">
                                <ArrowRight className="h-3 w-3 text-blue-500" />
                                {edge.condition ? `[${edge.condition}] ` : ''}
                                Para {edge.to} ({targetNode?.label})
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </button>

                    {index < activeFlow.nodes.length - 1 && (
                      <div className="flex justify-center">
                        <div className="h-3 w-px bg-slate-300 dark:bg-slate-700" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right 5 cols: Node Step Inspector */}
        <div className="space-y-4 border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                ETAPA SELECIONADA [{activeNode.code}]
              </span>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {activeNode.label}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenContextDoc(activeNode.relatedContextId)}
              className="flex items-center gap-1.5 border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <FileCode2 className="h-3.5 w-3.5 text-blue-500" />
              Ver Markdown
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Responsável pela Execução: </span>
              <strong className="font-medium text-slate-900 dark:text-slate-100">
                {activeNode.actor}
              </strong>
            </div>

            <p className="leading-relaxed text-slate-600 dark:text-slate-300">
              {activeNode.description}
            </p>

            {/* Inputs & Outputs */}
            <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2 dark:border-slate-800">
              <div>
                <h4 className="mb-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  Entradas da Etapa
                </h4>
                <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                  {activeNode.inputs.map((inp, idx) => (
                    <li key={idx}>• {inp}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="mb-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  Saídas & Artefatos
                </h4>
                <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                  {activeNode.outputs.map((out, idx) => (
                    <li key={idx}>• {out}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Governance Rules */}
            <div className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                Regra de Governança do Contrato
              </div>
              {activeNode.rules.map((rule, idx) => (
                <p key={idx} className="text-slate-600 dark:text-slate-400">
                  {rule}
                </p>
              ))}
            </div>

            {/* Sample Payload */}
            <div>
              <div className="mb-1.5 font-semibold text-slate-800 dark:text-slate-200">
                Payload / Evidência de Referência no Bot Atual
              </div>
              <pre className="overflow-x-auto border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200 dark:border-slate-800">
                {JSON.stringify(activeNode.samplePayload, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
