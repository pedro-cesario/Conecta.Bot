import React, { useState, useEffect } from 'react';
import {
  FileText,
  Search,
  Shield,
  CheckCircle2,
  AlertCircle,
  Hash,
  Play,
  Database,
  Lock,
} from 'lucide-react';
import {
  ContextFileSummary,
  ContextFileDetail,
  LdapNotesEvaluation,
  apiGet,
  apiPost,
} from '../services/api.ts';

interface KnowledgeViewProps {
  initialDocId?: string | null;
}

export const KnowledgeView: React.FC<KnowledgeViewProps> = ({ initialDocId }) => {
  const [knowledgeSummary, setKnowledgeSummary] = useState<any>(null);
  const [files, setFiles] = useState<ContextFileSummary[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<ContextFileDetail | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');

  // Section 9 LDAP Notes Interactive Inspector state
  const [notesInput, setNotesInput] = useState(
    'CD_PERFIL=1918,1941,1963\nPERFIS=Enfermeiros, PA - Enfermeiros'
  );
  const [tasyActiveCodesInput, setTasyActiveCodesInput] = useState('1918,1941');
  const [userActiveInTasy, setUserActiveInTasy] = useState(true);
  const [userActiveInLdap, setUserActiveInLdap] = useState(true);
  const [ldapResult, setLdapResult] = useState<LdapNotesEvaluation | null>(null);

  useEffect(() => {
    loadContextData();
    runLdapEvaluation();
  }, []);

  useEffect(() => {
    if (initialDocId) {
      loadDocumentDetail(initialDocId);
    }
  }, [initialDocId]);

  const loadContextData = async () => {
    const res = await apiGet<{ ok: boolean; data: any }>('/api/context');
    if (res.ok && res.data) {
      setKnowledgeSummary(res.data);
      setFiles(res.data.files || []);
      const defaultId = initialDocId || res.data.files?.[0]?.id;
      if (defaultId) {
        loadDocumentDetail(defaultId);
      }
    }
  };

  const loadDocumentDetail = async (id: string) => {
    const res = await apiGet<{ ok: boolean; data: ContextFileDetail }>(
      `/api/context/files/${id}`
    );
    if (res.ok && res.data) {
      setSelectedDoc(res.data);
    }
  };

  const runLdapEvaluation = async () => {
    const codes = tasyActiveCodesInput
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    const res = await apiPost<{ ok: boolean; data: LdapNotesEvaluation }>(
      '/api/context/ldap-notes/evaluate',
      {
        notesText: notesInput,
        tasyActiveCodes: codes,
        userActiveInTasy,
        userActiveInLdap,
      }
    );
    if (res.ok && res.data) {
      setLdapResult(res.data);
    }
  };

  const allTags = Array.from(
    new Set(files.flatMap((f) => f.tags))
  );

  const filteredFiles = files.filter((f) => {
    const matchesTag = selectedTag === 'ALL' || f.tags.includes(selectedTag);
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      f.title.toLowerCase().includes(q) ||
      f.path.toLowerCase().includes(q) ||
      f.checksum.toLowerCase().includes(q) ||
      f.tags.some((t) => t.toLowerCase().includes(q));
    return matchesTag && matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-center dark:border-slate-800">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            O Que o Bot Sabe — Contexto & Regras Conhecidas
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Leitura estritamente somente leitura (`context_conecta/*.md`) com indexação SHA-256, sistemas integrados, regras de aprovação e padrão das Notes LDAP.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-xs text-slate-600 dark:text-slate-400">
          <Lock className="h-3.5 w-3.5 text-emerald-500" />
          <span>CONTEXT_ROOT: SOMENTE LEITURA (:ro)</span>
          <span>·</span>
          <span className="tabular-nums">{files.length} arquivos indexados</span>
        </div>
      </div>

      {/* Document Explorer + Markdown Reader */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 5 cols: File Index & Filters */}
        <div className="space-y-4 border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Índice de Contexto (`context_conecta/*.md`)
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {filteredFiles.length} doc(s)
            </span>
          </div>

          {/* Search input */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar por título, caminho, tag ou checksum SHA-256..."
              className="w-full border border-slate-300 bg-slate-50 py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Tag Filter Bar */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setSelectedTag('ALL')}
              className={`px-2.5 py-1 text-xs font-medium transition-colors ${
                selectedTag === 'ALL'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Todas
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(tag)}
                className={`px-2.5 py-1 font-mono text-xs transition-colors ${
                  selectedTag === tag
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>

          {/* File list */}
          <div className="space-y-2.5 pt-1">
            {filteredFiles.map((file) => {
              const isSelected = selectedDoc?.id === file.id;
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => loadDocumentDetail(file.id)}
                  className={`w-full text-left border p-3.5 transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-blue-500" />
                      <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {file.title}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {file.path}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                    {file.summary}
                  </p>
                  {/* Clean unboxed metadata per Zero-Pill rule */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    <span>tags: {file.tags.join(', ')}</span>
                    <span>·</span>
                    <span className="truncate max-w-[180px]">{file.checksum}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 7 cols: Markdown Viewer & Contract Index JSON */}
        <div className="space-y-4 border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-[#111827]">
          {selectedDoc ? (
            <>
              <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                    {selectedDoc.path}
                  </span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Atualizado: {selectedDoc.updatedAt}
                  </span>
                </div>
                <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {selectedDoc.title}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1">
                    <Hash className="h-3.5 w-3.5 text-emerald-500" />
                    {selectedDoc.checksum}
                  </span>
                  <span>·</span>
                  <span>Chamado ref: {selectedDoc.relatedTicket}</span>
                  <span>·</span>
                  <span>Tags: {selectedDoc.tags.join(' / ')}</span>
                </div>
              </div>

              {/* Section 6.1 Index Schema Preview */}
              <div className="border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Registro no Índice de Contexto (Formato Seção 6.1 do Contrato):
                </div>
                <pre className="overflow-x-auto font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {JSON.stringify(
                    {
                      id: selectedDoc.id,
                      path: selectedDoc.path,
                      title: selectedDoc.title,
                      updatedAt: selectedDoc.updatedAt,
                      checksum: selectedDoc.checksum,
                      tags: selectedDoc.tags,
                    },
                    null,
                    2
                  )}
                </pre>
              </div>

              {/* Raw Markdown Content rendered cleanly */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Conteúdo do Documento (Modo Somente Leitura):
                </div>
                <pre className="max-h-[420px] overflow-y-auto whitespace-pre-wrap border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 dark:border-slate-800">
                  {selectedDoc.content}
                </pre>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
              Selecione um documento Markdown à esquerda para inspecionar seu conteúdo e checksum.
            </div>
          )}
        </div>
      </div>

      {/* Section 9: Interactive LDAP Notes (CD_PERFIL / PERFIS) Pattern Inspector */}
      <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Padrão das Notes LDAP Conhecido pelo Painel (`CD_PERFIL` x Oracle TASY)
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Conforme Seção 9 do contrato: <code className="font-mono">CD_PERFIL</code> é a fonte principal de autorização com comparação numérica exata. <code className="font-mono">PERFIS</code> é utilizado para exibição e conferência. Usuário inativo no TASY ou LDAP não recebe grupo e grupos não gerenciados são preservados.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Atributo Notes do Usuário no LDAP
              </label>
              <textarea
                rows={3}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                className="w-full border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Códigos `CD_PERFIL` Ativos Retornados pelo Oracle TASY (separados por vírgula)
              </label>
              <input
                type="text"
                value={tasyActiveCodesInput}
                onChange={(e) => setTasyActiveCodesInput(e.target.value)}
                className="w-full border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userActiveInTasy}
                  onChange={(e) => setUserActiveInTasy(e.target.checked)}
                />
                <span>Usuário Ativo no TASY (`IE_SITUACAO = A`)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userActiveInLdap}
                  onChange={(e) => setUserActiveInLdap(e.target.checked)}
                />
                <span>Conta Ativa no LDAP</span>
              </label>
            </div>

            <button
              type="button"
              onClick={runLdapEvaluation}
              className="flex items-center gap-1.5 bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Play className="h-3.5 w-3.5" />
              Testar Regra de Comparação Exata
            </button>
          </div>

          <div className="space-y-3 border border-slate-200 bg-slate-50 p-4 text-xs lg:col-span-7 dark:border-slate-800 dark:bg-slate-900/60">
            {ldapResult && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Resultado do Processamento no Bot Atual:
                  </span>
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {ldapResult.verdict}
                  </span>
                </div>

                <p className="text-slate-700 dark:text-slate-300">{ldapResult.summary}</p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Grupos Autorizados (Código Exato)
                    </div>
                    {ldapResult.authorizedGroupsToAdd.length === 0 ? (
                      <p className="text-slate-500">Nenhum grupo gerenciado concedido.</p>
                    ) : (
                      <ul className="space-y-1 font-mono text-[11px]">
                        {ldapResult.authorizedGroupsToAdd.map((g) => (
                          <li key={g.code}>
                            + [{g.code}] {g.ldapGroup} ({g.profileName})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Grupos Removidos / Não Autorizados
                    </div>
                    {ldapResult.unauthorizedGroupsToRemove.length === 0 ? (
                      <p className="text-slate-500">Nenhuma divergência detectada.</p>
                    ) : (
                      <ul className="space-y-1 font-mono text-[11px]">
                        {ldapResult.unauthorizedGroupsToRemove.map((g) => (
                          <li key={g.code} className="text-red-600 dark:text-red-400">
                            - [{g.code}] {g.ldapGroup}: {g.reason}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-2 font-mono text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  Grupos não gerenciados preservados intactos:{' '}
                  <strong className="text-slate-900 dark:text-slate-200">
                    {ldapResult.preservedUnmanagedGroups.join(' · ')}
                  </strong>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Systems, Supported Operations & MVP Limitations */}
      {knowledgeSummary && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Database className="h-4 w-4 text-blue-500" />
              Sistemas Conhecidos pelo Bot
            </div>
            <ul className="space-y-2.5 text-xs">
              {knowledgeSummary.knownSystems.map((sys: any) => (
                <li
                  key={sys.id}
                  className="border-b border-slate-100 pb-2 last:border-b-0 dark:border-slate-800/70"
                >
                  <div className="flex items-center justify-between font-medium text-slate-900 dark:text-slate-100">
                    <span>{sys.name}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {sys.endpoint}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">{sys.role}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Shield className="h-4 w-4 text-emerald-500" />
              Regras de Aprovação e Operações
            </div>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {knowledgeSummary.approvalRules.map((rule: string, idx: number) => (
                <li key={idx} className="leading-relaxed">
                  • {rule}
                </li>
              ))}
            </ul>
          </div>

          <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              <AlertCircle className="h-4 w-4 text-amber-500" />
              Fronteiras e Limitações do MVP (Seção 3)
            </div>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {knowledgeSummary.mvpLimitations.map((lim: string, idx: number) => (
                <li key={idx} className="leading-relaxed">
                  • {lim}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
