import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getEnvConfig } from '../config/env.ts';
import { panelDb, ContextFileRow } from '../db/database.ts';

export interface ContextFileDetail extends ContextFileRow {
  content: string;
  sizeBytes: number;
  relatedTicket?: string;
  relatedEnvironment?: string;
}

export interface LdapNotesParseResult {
  rawInput: string;
  cdPerfilCodes: string[];
  perfisLabels: string[];
  userActiveInTasy: boolean;
  userActiveInLdap: boolean;
  tasyActiveProfiles: string[];
  authorizedGroupsToAdd: { code: string; profileName: string; ldapGroup: string }[];
  unauthorizedGroupsToRemove: { code: string; profileName: string; ldapGroup: string; reason: string }[];
  preservedUnmanagedGroups: string[];
  verdict: 'RECONCILED_GRANT' | 'RECONCILED_REVOKE_ALL_INACTIVE' | 'RECONCILED_PARTIAL_ADJUST';
  summary: string;
}

const TASY_PROFILE_CATALOG: Record<string, { name: string; ldapGroup: string }> = {
  '1918': { name: 'Enfermeiros', ldapGroup: 'GRP_CONECTA_ENFERMAGEM' },
  '1941': { name: 'PA - Enfermeiros', ldapGroup: 'GRP_CONECTA_PA_ENF' },
  '1963': { name: 'Prescrição Assistencial', ldapGroup: 'GRP_CONECTA_PRESCRICAO' },
  '2010': { name: 'Médico Plantonista', ldapGroup: 'GRP_CONECTA_MEDICO_PLANTAO' },
  '2085': { name: 'Farmácia Clínica', ldapGroup: 'GRP_CONECTA_FARMACIA_CLIN' },
  '3102': { name: 'Faturamento TISS / SUS', ldapGroup: 'GRP_CONECTA_FATURAMENTO' },
};

function walkMarkdownFiles(rootDir: string, currentDir: string = rootDir): string[] {
  if (!fs.existsSync(currentDir)) {
    return [];
  }
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const results: string[] = [];

  for (const entry of entries) {
    // Never read hidden files, .env, dumps, or anything outside .md
    if (entry.name.startsWith('.')) {
      continue;
    }
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkMarkdownFiles(rootDir, fullPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      results.push(fullPath);
    }
  }
  return results;
}

function buildFileId(relativePath: string): string {
  const baseName = path.basename(relativePath, '.md');
  // Strip leading YYYY-MM-DD- date prefix if present so e.g. 2026-12-02-reconciliacao-tasy-ldap.md becomes reconciliacao-tasy-ldap
  const stripped = baseName.replace(/^\d{4}-\d{2}-\d{2}-/, '');
  return stripped.toLowerCase().replace(/[^a-z0-9-_]/g, '-');
}

function parseMarkdownMetadata(content: string, relativePath: string, statMtime: Date) {
  const lines = content.split(/\r?\n/);
  let title = path.basename(relativePath, '.md');
  const tags: string[] = [];
  let updatedAt = statMtime.toISOString();
  let summary = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('# ') && title === path.basename(relativePath, '.md')) {
      title = trimmed.replace(/^#\s+/, '').trim();
      continue;
    }
    if (/^tags:/i.test(trimmed)) {
      const rawTags = trimmed.replace(/^tags:\s*/i, '');
      const matches = rawTags.match(/`([^`]+)`/g);
      if (matches) {
        matches.forEach((m) => tags.push(m.replace(/`/g, '').trim().toLowerCase()));
      } else {
        rawTags.split(',').forEach((t) => {
          const clean = t.trim().toLowerCase();
          if (clean) tags.push(clean);
        });
      }
      continue;
    }
    if (/^atualizado em:/i.test(trimmed)) {
      const rawDate = trimmed.replace(/^atualizado em:\s*/i, '').replace(/`/g, '').trim();
      if (rawDate) {
        updatedAt = rawDate;
      }
      continue;
    }
    if (
      !summary &&
      trimmed.length > 25 &&
      !trimmed.startsWith('#') &&
      !trimmed.startsWith('|') &&
      !trimmed.startsWith('-') &&
      !trimmed.startsWith('```') &&
      !/^(tags|atualizado em|chamado|ambiente):/i.test(trimmed)
    ) {
      summary = trimmed.replace(/\*\*/g, '');
    }
  }

  if (tags.length === 0) {
    if (relativePath.includes('tasy') || relativePath.includes('ldap')) {
      tags.push('tasy', 'ldap', 'cd_perfil');
    } else {
      tags.push('conecta', 'contexto');
    }
  }

  if (!summary) {
    summary = `Documento operacional indexado em modo somente leitura (${relativePath}).`;
  }

  return { title, tags, updatedAt, summary };
}

export function scanContextFiles(): ContextFileRow[] {
  const env = getEnvConfig();
  const rootDir = env.contextRoot;
  const fullPaths = walkMarkdownFiles(rootDir);

  const indexed: ContextFileRow[] = fullPaths.map((fullPath) => {
    const relativePath = path.relative(rootDir, fullPath).split(path.sep).join('/');
    const rawContent = fs.readFileSync(fullPath, 'utf-8');
    const stat = fs.statSync(fullPath);
    const sha256 = crypto.createHash('sha256').update(rawContent, 'utf-8').digest('hex');
    const meta = parseMarkdownMetadata(rawContent, relativePath, stat.mtime);

    return {
      id: buildFileId(relativePath),
      path: relativePath,
      title: meta.title,
      summary: meta.summary,
      updatedAt: meta.updatedAt,
      checksum: `sha256:${sha256}`,
      tags: meta.tags,
    };
  });

  // Sort so reconciliacao-tasy-ldap appears prominently first
  indexed.sort((a, b) => {
    if (a.id === 'reconciliacao-tasy-ldap') return -1;
    if (b.id === 'reconciliacao-tasy-ldap') return 1;
    return a.path.localeCompare(b.path);
  });

  panelDb.upsertContextFiles(indexed);
  return indexed;
}

export function getContextFileById(id: string): ContextFileDetail | null {
  const env = getEnvConfig();
  const rootDir = env.contextRoot;
  const indexed = scanContextFiles();
  const target = indexed.find((item) => item.id === id);
  if (!target) {
    return null;
  }

  // Path traversal protection
  const resolvedTarget = path.resolve(rootDir, target.path);
  if (!resolvedTarget.startsWith(path.resolve(rootDir)) || !resolvedTarget.endsWith('.md')) {
    return null;
  }

  if (!fs.existsSync(resolvedTarget)) {
    return null;
  }

  const content = fs.readFileSync(resolvedTarget, 'utf-8');
  const stat = fs.statSync(resolvedTarget);

  const ticketMatch = content.match(/GLPI-\d{4}-\d+/);
  return {
    ...target,
    content,
    sizeBytes: stat.size,
    relatedTicket: ticketMatch ? ticketMatch[0] : 'GLPI-2026-8841',
    relatedEnvironment: 'PRODUÇÃO (3001) / HOMOLOGAÇÃO (3006)',
  };
}

export function evaluateLdapNotesPattern(params: {
  notesText: string;
  tasyActiveCodes: string[];
  userActiveInTasy: boolean;
  userActiveInLdap: boolean;
  existingUnmanagedGroups?: string[];
}): LdapNotesParseResult {
  const lines = params.notesText.split(/\r?\n/);
  let cdPerfilCodes: string[] = [];
  let perfisLabels: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.toUpperCase().startsWith('CD_PERFIL=')) {
      const value = trimmed.substring('CD_PERFIL='.length);
      cdPerfilCodes = value
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
    } else if (trimmed.toUpperCase().startsWith('PERFIS=')) {
      const value = trimmed.substring('PERFIS='.length);
      perfisLabels = value
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
    }
  }

  const preservedUnmanagedGroups = params.existingUnmanagedGroups || [
    'VPN-Corporativa',
    'Impressoras-Ala-Sul',
    'O365-Licenca-E3',
  ];

  const authorizedGroupsToAdd: { code: string; profileName: string; ldapGroup: string }[] = [];
  const unauthorizedGroupsToRemove: { code: string; profileName: string; ldapGroup: string; reason: string }[] = [];

  if (!params.userActiveInTasy || !params.userActiveInLdap) {
    const allReferencedCodes = Array.from(new Set([...cdPerfilCodes, ...params.tasyActiveCodes]));
    for (const code of allReferencedCodes) {
      const cat = TASY_PROFILE_CATALOG[code] || {
        name: `Perfil TASY #${code}`,
        ldapGroup: `GRP_CONECTA_PERFIL_${code}`,
      };
      unauthorizedGroupsToRemove.push({
        code,
        profileName: cat.name,
        ldapGroup: cat.ldapGroup,
        reason: !params.userActiveInTasy
          ? 'Usuário inativo no TASY (IE_SITUACAO <> A)'
          : 'Conta desabilitada no Active Directory / LDAP',
      });
    }

    return {
      rawInput: params.notesText,
      cdPerfilCodes,
      perfisLabels,
      userActiveInTasy: params.userActiveInTasy,
      userActiveInLdap: params.userActiveInLdap,
      tasyActiveProfiles: params.tasyActiveCodes,
      authorizedGroupsToAdd: [],
      unauthorizedGroupsToRemove,
      preservedUnmanagedGroups,
      verdict: 'RECONCILED_REVOKE_ALL_INACTIVE',
      summary:
        'Usuário inativo no TASY ou LDAP: todos os grupos gerenciados GRP_CONECTA_* são removidos. Grupos corporativos não gerenciados permanecem preservados.',
    };
  }

  // Both TASY and LDAP user accounts are active: perform exact code comparison on CD_PERFIL
  const tasySet = new Set(params.tasyActiveCodes.map((c) => c.trim()));
  const notesSet = new Set(cdPerfilCodes);

  for (const code of cdPerfilCodes) {
    const cat = TASY_PROFILE_CATALOG[code] || {
      name: `Perfil TASY #${code}`,
      ldapGroup: `GRP_CONECTA_PERFIL_${code}`,
    };
    if (tasySet.has(code)) {
      authorizedGroupsToAdd.push({
        code,
        profileName: cat.name,
        ldapGroup: cat.ldapGroup,
      });
    } else {
      unauthorizedGroupsToRemove.push({
        code,
        profileName: cat.name,
        ldapGroup: cat.ldapGroup,
        reason: 'Código presente nas Notes LDAP, porém ausente/inativo no Oracle TASY',
      });
    }
  }

  for (const tasyCode of params.tasyActiveCodes) {
    if (!notesSet.has(tasyCode)) {
      const cat = TASY_PROFILE_CATALOG[tasyCode] || {
        name: `Perfil TASY #${tasyCode}`,
        ldapGroup: `GRP_CONECTA_PERFIL_${tasyCode}`,
      };
      unauthorizedGroupsToRemove.push({
        code: tasyCode,
        profileName: cat.name,
        ldapGroup: cat.ldapGroup,
        reason: 'Código ativo no TASY mas não autorizado em CD_PERFIL nas Notes LDAP',
      });
    }
  }

  const verdict =
    unauthorizedGroupsToRemove.length === 0 ? 'RECONCILED_GRANT' : 'RECONCILED_PARTIAL_ADJUST';

  return {
    rawInput: params.notesText,
    cdPerfilCodes,
    perfisLabels,
    userActiveInTasy: params.userActiveInTasy,
    userActiveInLdap: params.userActiveInLdap,
    tasyActiveProfiles: params.tasyActiveCodes,
    authorizedGroupsToAdd,
    unauthorizedGroupsToRemove,
    preservedUnmanagedGroups,
    verdict,
    summary:
      unauthorizedGroupsToRemove.length === 0
        ? `Comparação exata concluída: ${authorizedGroupsToAdd.length} perfil(is) autorizado(s) por CD_PERFIL.`
        : `Reconciliação com ajuste: ${authorizedGroupsToAdd.length} grupo(s) mantido(s)/adicionado(s) e ${unauthorizedGroupsToRemove.length} grupo(s) removido(s) por divergência exata de CD_PERFIL.`,
  };
}

export function getKnowledgeSummary() {
  const files = scanContextFiles();
  return {
    contextRootMode: 'READ_ONLY (:ro)',
    totalFiles: files.length,
    files,
    knownSystems: [
      {
        id: 'conecta-prod',
        name: 'Conecta Produção',
        endpoint: 'http://192.168.4.20:3001',
        role: 'Portal assistencial e operacional em produção',
        directConnectionFromPanel: false,
      },
      {
        id: 'conecta-hml',
        name: 'Conecta Homologação',
        endpoint: 'http://192.168.4.20:3006',
        role: 'Ambiente obrigatório de simulação e validação pré-produção',
        directConnectionFromPanel: false,
      },
      {
        id: 'current-bot',
        name: 'Bot Atual (Fonte de Verdade)',
        endpoint: 'CURRENT_BOT_URL (:8099)',
        role: 'Orquestrador único de GLPI, AGY, Telegram, TASY, LDAP e runbooks',
        directConnectionFromPanel: true,
      },
      {
        id: 'oracle-tasy',
        name: 'Oracle TASY',
        endpoint: 'Integrado via Bot Atual',
        role: 'Consulta de situação cadastral e perfis ativos (CD_PERFIL)',
        directConnectionFromPanel: false,
      },
      {
        id: 'ldap-ad',
        name: 'Active Directory / LDAP',
        endpoint: 'Integrado via Bot Atual',
        role: 'Leitura de Notes (CD_PERFIL/PERFIS) e gestão de grupos GRP_CONECTA_*',
        directConnectionFromPanel: false,
      },
      {
        id: 'glpi',
        name: 'GLPI Service Desk',
        endpoint: 'Integrado via Bot Atual',
        role: 'Registro de chamados, evidências, snapshots e pareceres AGY',
        directConnectionFromPanel: false,
      },
      {
        id: 'agy-ai',
        name: 'AGY (Motor de Análise IA)',
        endpoint: 'Integrado via Bot Atual',
        role: 'Investigação de causa raiz e recomendação de runbooks',
        directConnectionFromPanel: false,
      },
      {
        id: 'telegram',
        name: 'Telegram Ops',
        endpoint: 'Integrado via Bot Atual',
        role: 'Notificações operacionais e callbacks idempotentes de aprovação',
        directConnectionFromPanel: false,
      },
    ],
    supportedOperations: [
      'Leitura e indexação SHA-256 de documentos context_conecta/*.md em modo somente leitura',
      'Consulta de incidentes agrupados, pareceres AGY e vínculo com chamados GLPI',
      'Solicitação de análise AGY e simulação de correção em homologação (3006)',
      'Aprovação ou recusa auditada de mudanças com verificação de idempotência',
      'Acionamento controlado de runbooks homologados via proxy para o Bot Atual',
      'Inspeção do padrão de Notes LDAP (CD_PERFIL e PERFIS) com comparação exata',
    ],
    approvalRules: [
      'Simulação prévia obrigatória em Homologação (http://192.168.4.20:3006) com registro de evidência',
      'Vínculo obrigatório com chamado GLPI ativo e documento Markdown de contexto (checksum SHA-256)',
      'Aprovação humana explícita separada para Homologação e Produção',
      'Plano de rollback testado e exibido antes do botão Executar',
      'Bloqueio de repetição de callback (idempotencyKey único por operação)',
    ],
    mvpLimitations: [
      'O painel não conecta diretamente ao Oracle TASY, LDAP, GLPI, Telegram ou AGY',
      'O painel não executa comandos shell ou runbooks por conta própria',
      'O painel não edita arquivos Markdown de contexto diretamente no MVP',
      'Quando um endpoint ainda não existir no bot atual, o painel sinaliza NOT_AVAILABLE / SIMULATED_ADAPTER',
    ],
    ldapNotesPattern: {
      example: 'CD_PERFIL=1918,1941,1963\nPERFIS=Enfermeiros, PA - Enfermeiros',
      primarySource: 'CD_PERFIL (comparação numérica exata)',
      displaySource: 'PERFIS (conferência visual e auditoria)',
      inactivePolicy: 'Usuário inativo no TASY ou LDAP perde todos os grupos gerenciados',
      unmanagedPolicy: 'Grupos não gerenciados pelo Conecta são sempre preservados',
      catalog: Object.entries(TASY_PROFILE_CATALOG).map(([code, info]) => ({
        code,
        profileName: info.name,
        ldapGroup: info.ldapGroup,
      })),
    },
  };
}
