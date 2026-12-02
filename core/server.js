const express = require('express');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const multer = require('multer');
const app = express();
const PORT = process.env.PORT || 8099;

const N8N_BASE = process.env.N8N_BASE || 'http://192.168.4.20:5678';
const OLLAMA_BASE = process.env.OLLAMA_BASE || 'http://192.168.4.40:11434';
const VISION_MODEL = process.env.VISION_MODEL || 'moondream:latest';
const TEXT_MODEL = process.env.TEXT_MODEL || 'qwen2.5:3b';
const PORTAL_API = process.env.PORTAL_API || 'http://192.168.4.20:8000';
const RAMAIS_API = process.env.RAMAIS_API || 'http://192.168.4.20:3005/ramais';
const TASY_MANAGER_URL = process.env.TASY_MANAGER_URL || 'http://192.168.4.20:3015';
const CONECTA_INTERNAL_URL = process.env.CONECTA_INTERNAL_URL || 'http://192.168.4.20:3001';
const CONTEXT_CONECTA_DIR = process.env.CONTEXT_CONECTA_DIR || path.join(__dirname, 'context_conecta');
const CONTEXT_CONECTA_MAX_CHARS = Math.max(4000, Number(process.env.CONTEXT_CONECTA_MAX_CHARS || 10000));
const GLPI_API_BASE = process.env.GLPI_API_BASE || 'http://192.168.4.20:2010/apirest.php';
const GLPI_APP_TOKEN = String(process.env.GLPI_APP_TOKEN || '').trim();
const GLPI_USER_TOKEN = String(process.env.GLPI_USER_TOKEN || '').trim();
const GLPI_PROFILE_ID = Number(process.env.GLPI_PROFILE_ID || 3);
const GLPI_BOT_USER_ID = Number(process.env.GLPI_BOT_USER_ID || 2113);
const GLPI_HUMAN_TECHNICIAN_ID = Number(process.env.GLPI_HUMAN_TECHNICIAN_ID || 0);
const GLPI_CONECTA_CATEGORY_ID = 406;
const GLPI_AI_EXISTING_TICKET_EXCEPTION = String(process.env.GLPI_AI_EXISTING_TICKET_EXCEPTION || '').trim();
const TELEGRAM_BOT_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const TELEGRAM_CHAT_ID = String(process.env.TELEGRAM_CHAT_ID || '').trim();
const TELEGRAM_APPROVER_USER_ID = String(process.env.TELEGRAM_APPROVER_USER_ID || '').trim();
const TELEGRAM_APPROVAL_POLLING = String(process.env.TELEGRAM_APPROVAL_POLLING || 'false').toLowerCase() === 'true';
const telegramPollingState = { offset: 0, running: false };

let cachedBotStatus = { botEnabled: true, message: 'Bot habilitado', lastChecked: 0 };

async function getBotStatus() {
  const now = Date.now();
  if (now - cachedBotStatus.lastChecked < 2000) {
    return cachedBotStatus;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const resp = await fetch(`${TASY_MANAGER_URL}/api/bot/status`, {
      signal: controller.signal,
      headers: { 'Accept': 'application/json' }
    });
    clearTimeout(timer);
    if (resp.ok) {
      const data = await resp.json();
      cachedBotStatus = {
        botEnabled: data.botEnabled !== false,
        message: data.message || (data.botEnabled === false ? 'Andrezinho está desabilitado nesse momento' : 'Bot habilitado'),
        lastChecked: now
      };
    } else {
      cachedBotStatus.lastChecked = now;
    }
  } catch (err) {
    cachedBotStatus.lastChecked = now;
  }
  return cachedBotStatus;
}

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const name = crypto.randomUUID() + ext;
    cb(null, name);
  }
});
const upload = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } });

app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0, etag: false, lastModified: false }));
app.use('/uploads', express.static(uploadsDir));

// O processo principal do container Conecta.Bot consulta este endpoint para
// confirmar que o núcleo legado foi iniciado. Não expõe credenciais.
app.get('/health', (_req, res) => {
  res.json({
    status: 'UP',
    service: 'conecta-bot-core',
    port: PORT,
    capabilities: ['chat', 'glpi', 'agy', 'telegram', 'tasy', 'ldap', 'n8n']
  });
});

function panelIncidentId(incident) {
  const env = incident.environment === 'HOMOLOGAÇÃO' ? 'HML' : 'PRD';
  const botId = String(incident.botId || '').trim();
  const ref = String(incident.reference || '').trim();
  if (botId && ref && !botId.includes(':') && !ref.includes(':')) {
    return `${env}:${botId}:${ref}`;
  }
  return Buffer.from(JSON.stringify({
    environment: env,
    botId,
    reference: ref,
    fingerprint: String(incident.fingerprint || '')
  })).toString('base64url');
}

function parsePanelIncidentId(id) {
  const raw = String(id || '').trim();
  if (/^(PRD|HML):[^:]+:.+$/.test(raw)) {
    const [environment, botId, ...rest] = raw.split(':');
    return {
      environment,
      botId,
      reference: rest.join(':'),
    };
  }
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!parsed?.botId || !['PRD', 'HML'].includes(parsed?.environment)) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function panelIncidentFromMain(incident) {
  const isHml = String(incident.environment || '').toUpperCase() === 'HOMOLOGAÇÃO';
  const recovered = String(incident.incidentStatus || '').toUpperCase() === 'RECUPERADO';
  const hasTicket = Boolean(String(incident.ticketId || '').trim());
  const hasAnalysis = Boolean(String(incident.analysis || '').trim());
  const statusCode = Number(incident.statusCode || 0);
  return {
    id: panelIncidentId(incident),
    fingerprint: String(incident.fingerprint || `${incident.botId}:${incident.reference}`),
    title: `${String(incident.operation || 'Operação Conecta')} — HTTP ${statusCode || 'N/D'}`,
    service: isHml ? 'Conecta Homologação (3006)' : 'Conecta Produção (3001)',
    environment: isHml ? 'HOMOLOGAÇÃO (3006)' : 'PRODUÇÃO (3001)',
    severity: statusCode >= 500 ? 'HIGH' : statusCode >= 400 ? 'MEDIUM' : 'LOW',
    status: recovered ? 'RESOLVED' : hasTicket ? (hasAnalysis ? 'ANALYZED' : 'AWAITING_APPROVAL') : 'OPEN',
    occurrences: Number(incident.occurrences || 1),
    firstSeenAt: String(incident.firstOccurredAt || incident.dateTime || new Date().toISOString()),
    lastSeenAt: String(incident.lastOccurredAt || incident.dateTime || new Date().toISOString()),
    glpiTicket: hasTicket ? `#${incident.ticketId}` : 'Não aberto',
    glpiStatus: String(incident.ticketStatus || (recovered ? 'Recuperado' : 'Sem chamado')),
    contextDocId: 'migracao-nucleo-conecta-bot-8098',
    contextDocPath: 'ajustes/2026-12-02-migracao-nucleo-conecta-bot-8098.md',
    agyAnalysis: {
      analysisId: hasTicket ? `GLPI-${incident.ticketId}` : 'PENDENTE',
      model: 'AGY configurado no Conecta',
      confidence: hasAnalysis ? 0.8 : 0,
      rootCause: String(incident.analysis || 'Análise AGY ainda não solicitada.'),
      recommendation: hasAnalysis ? 'Consultar parecer completo registrado no GLPI.' : 'Abrir chamado e iniciar análise com IA.',
      suggestedRunbook: 'A definir após análise AGY',
      estimatedImpact: 'Conforme parecer técnico do chamado.',
      rollbackPlan: 'A definir no plano aprovado.',
      updatedAt: String(incident.lastOccurredAt || new Date().toISOString())
    },
    evidenceLogs: [
      `Mensagem: ${String(incident.message || 'não informada')}`,
      `Usuário: ${String(incident.user || 'não autenticado')} | Origem: ${String(incident.ip || 'não informada')}`,
      `Referência Telegram: ${String(incident.reference || 'não informada')}`
    ],
    history: [{
      timestamp: String(incident.lastOccurredAt || new Date().toISOString()),
      actor: 'Conecta.Bot',
      event: recovered ? 'Incidente recuperado pelo monitoramento.' : 'Incidente recebido do monitoramento do Conecta.',
      requestId: String(incident.reference || 'sem-referencia')
    }]
  };
}

async function listMainIncidentsForPanel() {
  const response = await fetch(`${CONECTA_INTERNAL_URL}/api/internal/notifications/incidents?limit=100`, {
    headers: { Accept: 'application/json', 'X-Conecta-Internal-Client': 'suporte-ia-chat' },
    signal: AbortSignal.timeout(15000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !Array.isArray(payload?.incidents)) {
    throw new Error(payload?.message || `Falha ao carregar incidentes reais (HTTP ${response.status})`);
  }
  return payload.incidents.map(panelIncidentFromMain);
}

async function getMainTicketSummaryForPanel() {
  const response = await fetch(`${CONECTA_INTERNAL_URL}/api/internal/notifications/ticket-summary`, {
    headers: { Accept: 'application/json', 'X-Conecta-Internal-Client': 'suporte-ia-chat' },
    signal: AbortSignal.timeout(15000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload?.summary) {
    throw new Error(payload?.message || `Falha ao carregar resumo de chamados (HTTP ${response.status})`);
  }
  return payload.summary;
}

app.get('/api/incidents', async (_req, res) => {
  try {
    res.json(await listMainIncidentsForPanel());
  } catch (error) {
    res.status(502).json({ success: false, message: error.message || 'Falha ao carregar incidentes do Conecta.' });
  }
});

app.get('/api/tickets/summary', async (_req, res) => {
  try {
    res.json(await getMainTicketSummaryForPanel());
  } catch (error) {
    res.status(502).json({ success: false, message: error.message || 'Falha ao carregar resumo de chamados do Conecta.' });
  }
});

app.post('/api/incidents/:id/analyze', async (req, res) => {
  const reference = parsePanelIncidentId(req.params.id);
  if (!reference) return res.status(400).json({ success: false, message: 'Identificador de incidente inválido.' });
  if (!reference.reference) return res.status(409).json({ success: false, message: 'Incidente histórico sem referência acionável pelo Telegram.' });
  try {
    const result = await createAnalyzeIncidentFromTelegram(reference.environment, reference.botId, reference.reference);
    const incident = await incidentFromMain(reference.environment, reference.botId, reference.reference);
    res.json({ ...panelIncidentFromMain(incident), workflow: result });
  } catch (error) {
    res.status(502).json({ success: false, message: error.message || 'Falha ao iniciar análise do incidente.' });
  }
});

// Aprovações e auditoria ainda são registradas no GLPI/Telegram. Até existir
// uma leitura histórica própria, retornamos listas vazias em vez de dados demo.
app.get('/api/approvals', (_req, res) => res.json([]));
app.get('/api/audit', (_req, res) => res.json([]));

const sessions = new Map();
const SESSION_TTL = 30 * 60 * 1000;

function getSession(sessionId) {
  if (!sessionId) sessionId = crypto.randomUUID();
  if (!sessions.has(sessionId)) sessions.set(sessionId, { messages: [], flow: null, createdAt: Date.now() });
  const session = sessions.get(sessionId);
  session.lastAccess = Date.now();
  return { sessionId, session };
}

setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) { if (now - s.lastAccess > SESSION_TTL) sessions.delete(id); }
}, 60000);

const SYSTEM_PROMPT = `Você é um assistente de suporte de TI interno chamado "André".
Você trabalha na HEAL e ajuda colaboradores com dúvidas de TI.
Seja educado, objetivo e responda em português.
Se não souber a resposta, informe que vai encaminhar para um atendente humano.`;

function detectIntent(message) {
  const msg = message.toLowerCase().trim();
  const resetPatterns = [/reset(a|ar)?\s+(senha|password)/i, /senha/i, /trocar\s+senha/i, /mudar\s+senha/i, /esqueci\s+(a\s+)?senha/i, /n[aã]o\s+(consigo|t[aá]|estou)\s+(entrar|acessar|logar)/i, /n[aã]o\s+(t[aá]|estou)\s+conseguindo\s+(entrar|acessar|logar)/i, /problema\s+(para|pra|em|no|na)\s+(entrar|acessar|logar|login)/i, /login/i, /logar/i, /acessar\s+(o\s+)?sistema/i, /entrar\s+(no\s+)?(sistema|tasy)/i];
  for (const p of resetPatterns) if (p.test(msg)) return 'reset_senha';
  const chamadoPatterns = [/consultar\s+(chamado|ticket)/i, /(chamado|ticket)\s+\d+/i, /ver\s+(chamado|ticket)/i, /acompanhar/i, /situa[cç][aã]o\s+(do\s+)?chamado/i];
  for (const p of chamadoPatterns) if (p.test(msg)) return 'consultar_chamado';
  const abrirChamadoIaPatterns = [/abrir\s+(um\s+)?chamado.*analis/i, /analis(?:ar|e).*chamado.*ia/i, /chamado.*ia/i];
  for (const p of abrirChamadoIaPatterns) if (p.test(msg)) return 'abrir_chamado_ia';
  const abrirChamadoPatterns = [/abrir\s+chamado/i, /criar\s+chamado/i, /novo\s+chamado/i, /abrir\s+ticket/i, /reportar/i, /problema\s+com/i];
  for (const p of abrirChamadoPatterns) if (p.test(msg)) return 'abrir_chamado';
  const humanoPatterns = [/falar\s+com\s+(algu[ée]m|humano|atendente|pessoa)/i, /humano/i, /atendente/i, /agente/i, /transferir/i, /chamar\s+(um\s+)?(t[eé]cnico|humano|atendente|suporte)/i];
  for (const p of humanoPatterns) if (p.test(msg)) return 'humano';
  const ramaisPatterns = [/\brama(?:l|is)\b/i, /telefone/i, /quem\s+(sao|atende|trabalha)\s+(no|na|em)/i, /ligar\s+(para|no|na)/i, /qual\s+(o\s+)?(?:numero|tel|fone|ramal)\s+(do|da|de|dos|das)/i];
  for (const p of ramaisPatterns) if (p.test(msg)) return 'consultar_ramais';
  const abbrPatterns = [/\bpa\b/i, /\b(?:ti|informatica)\b/i, /\brh\b/i, /\bsnd\b/i, /\bcme\b/i, /\bcetas\b/i, /\bsame\b/i, /\bnepe\b/i, /\bdae\b/i, /\bect\b/i, /\bnisa\b/i];
  if (msg.split(/\s+/).length <= 4) for (const p of abbrPatterns) if (p.test(msg)) return 'consultar_ramais';
  return 'geral';
}

async function callOllama(messages, images = []) {
  const lastMsg = messages[messages.length - 1]?.content || '';
  const model = images.length > 0 ? VISION_MODEL : TEXT_MODEL;
  const body = { model, prompt: lastMsg, stream: false };
  if (images.length === 0) body.system = SYSTEM_PROMPT;
  if (images.length > 0) body.images = images;
  const res = await fetch(`${OLLAMA_BASE}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000)
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Ollama error ${res.status}: ${errBody.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.response || 'Desculpe, não consegui processar sua solicitação.';
}

const knownTerms = {
  'pa': 'pronto atendimento',
  'ti': 'informatica',
  'rh': 'recursos humanos',
  'snd': 'servico de nutricao',
  'cme': 'centro de materiais esterilizados',
  'cetas': 'centro de tratamento',
  'same': 'servico de arquivo medico',
  'nepe': 'nucleo de educacao permanente',
  'dae': 'departamento de administracao',
  'ect': 'eletrocardiograma',
  'nisa': 'nucleo interno de saude',
  'sciras': 'sistema de controle de riscos',
};

function expandTerms(text) {
  let result = text;
  for (const [abbr, expansion] of Object.entries(knownTerms)) {
    const regex = new RegExp(`\\b${abbr}\\b`, 'gi');
    if (regex.test(text)) {
      result = result.replace(regex, expansion);
    }
  }
  return { original: text, expanded: result };
}

function extractSearchTerms(text) {
  const stopWords = /\b(?:qual|quem|quais|onde|como|o|a|os|as|um|uma|de|da|do|das|dos|no|na|em|para|pra|por|com|sem|e|sao|tem|tem|vai|vao|pode|podem|deve|devem|me|se|te|nos|que|ser|mais|menos|ja|ainda|so|tambem|saber|queria|gostaria|preciso|quero|ver|ligar|telefone|ramal|ramais|lista|atende|trabalha|falar|sobre)\b\s*/gi;
  const cleaned = text.replace(stopWords, ' ').replace(/[^\w\sÀ-ÿ]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = cleaned.split(' ').filter(w => w.length > 1);
  return words.join(' ');
}

async function fetchRamais(searchTerm) {
  if (!searchTerm) {
    const res = await fetch(RAMAIS_API, { signal: AbortSignal.timeout(10000) });
    if (res.ok) return res.json();
    return [];
  }
  const words = searchTerm.split(' ').filter(w => w.length > 1);
  for (const phrase of [searchTerm, ...words]) {
    try {
      const url = `${RAMAIS_API}?q=${encodeURIComponent(phrase)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const data = await res.json();
        if (data.length > 0) return data;
      }
    } catch (_) {}
  }
  return [];
}

function formatRamaisResponse(ramais, term) {
  if (!ramais || ramais.length === 0) return 'Nenhum ramal encontrado.';
  if (ramais.length === 1) {
    const r = ramais[0];
    let resp = `O ramal **${r.titulo}** é **${r.contato}**`;
    if (r.descricao) resp += ` (${r.descricao})`;
    resp += `. Fica no setor ${r.secao}.`;
    if (r.email) resp += `\nE-mail: ${r.email}`;
    return resp;
  }
  const grouped = {};
  for (const r of ramais) {
    if (!grouped[r.secao]) grouped[r.secao] = [];
    grouped[r.secao].push(r);
  }
  const sections = Object.keys(grouped);
  let resp;
  if (sections.length === 1) {
    const secao = sections[0];
    const items = grouped[secao];
    resp = `Encontrei **${items.length}** ramais no setor **${secao}**:\n\n`;
    for (const r of items) {
      resp += `• **${r.titulo}**`;
      if (r.descricao) resp += ` (${r.descricao})`;
      resp += ` — ${r.contato}\n`;
    }
  } else {
    resp = `Encontrei **${ramais.length}** ramais em **${sections.length}** setores:\n\n`;
    for (const secao of sections) {
      resp += `**${secao}**\n`;
      for (const r of grouped[secao]) {
        resp += `• ${r.titulo}`;
        if (r.descricao) resp += ` (${r.descricao})`;
        resp += ` — ${r.contato}\n`;
      }
      resp += '\n';
    }
  }
  resp += '\n_Posso ajudar com mais algum ramal?_';
  return resp;
}

function isValidCPF(cpf) {
  const n = cpf.replace(/\D/g, '');
  if (n.length !== 11 || /^(\d)\1+$/.test(n)) return false;
  let s = 0; for (let i = 0; i < 9; i++) s += parseInt(n[i]) * (10 - i);
  let r = 11 - (s % 11); if (r >= 10) r = 0;
  if (r !== parseInt(n[9])) return false;
  s = 0; for (let i = 0; i < 10; i++) s += parseInt(n[i]) * (11 - i);
  r = 11 - (s % 11); if (r >= 10) r = 0;
  return r === parseInt(n[10]);
}

function isValidBirth(value) {
  const m = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return false;
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  return d.getDate() === +m[1] && d.getMonth() === +m[2] - 1 && d.getFullYear() === +m[3] && d <= new Date();
}

function validatePassword(pw) {
  const issues = [];
  if (pw.length < 8) issues.push('mínimo 8 caracteres');
  if (!/[A-Za-z]/.test(pw)) issues.push('pelo menos 1 letra');
  if (!/\d/.test(pw)) issues.push('pelo menos 1 número');
  if (!/[^A-Za-z0-9]/.test(pw)) issues.push('pelo menos 1 caractere especial');
  return { ok: issues.length === 0, message: issues.join(', ') };
}

function extractTicketId(message) {
  const match = message.match(/(?:chamado|ticket|#)\s*#?\s*(\d{3,})/i) || message.match(/^(\d{3,})$/);
  return match ? match[1] : null;
}

function readConectaContext() {
  try {
    const priority = [
      'AGENTS.md', '00-orientacoes-para-ia.md', '12-fluxo-glpi-chamados-por-ia.md',
      '14-politica-de-registro-de-ajustes.md', '13-segredos-glpi.md', '04-integracoes.md',
      '05-operacao-e-ambientes.md', '02-componentes-e-processos.md', '06-fluxo-run-001-governanca.md',
      '09-seguranca-restricoes.md', '10-estado-atual-bloqueios.md', '01-visao-geral-arquitetura.md',
      '03-dados-e-persistencia.md', '07-api-e-administracao.md', '08-testes-e-qualidade.md',
      '11-fontes-e-rastreabilidade.md', 'README.md'
    ];
    const files = fs.readdirSync(CONTEXT_CONECTA_DIR)
      .filter(file => /\.(md|mdx|txt)$/i.test(file))
      .sort((left, right) => {
        const leftIndex = priority.indexOf(left);
        const rightIndex = priority.indexOf(right);
        return (leftIndex < 0 ? priority.length : leftIndex) - (rightIndex < 0 ? priority.length : rightIndex) || left.localeCompare(right);
      });
    let remaining = CONTEXT_CONECTA_MAX_CHARS;
    const chunks = [];
    for (const file of files) {
      if (remaining <= 0) break;
      const fullPath = path.join(CONTEXT_CONECTA_DIR, file);
      const header = `### ${file}\n`;
      const body = fs.readFileSync(fullPath, 'utf8');
      const available = Math.max(0, remaining - header.length);
      chunks.push(`${header}${body.slice(0, available)}`);
      remaining -= header.length + Math.min(body.length, available);
    }
    return chunks.join('\n\n');
  } catch (error) {
    throw new Error(`Contexto Conecta indisponível: ${error.message}`);
  }
}

async function analyzeTicketWithConectaAgy(ticket) {
  const res = await fetch(`${CONECTA_INTERNAL_URL}/api/internal/ai/analyze-glpi`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Conecta-Internal-Client': 'suporte-ia-chat'
    },
    body: JSON.stringify({ ticket, context: readConectaContext(), environment: 'PRODUÇÃO' }),
    signal: AbortSignal.timeout(120000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || `Falha na análise AGY (HTTP ${res.status})`);
  return { analysis: String(data.analysis || '').trim(), provider: data.provider || {} };
}

function requireGlpiCredentials() {
  if (!GLPI_APP_TOKEN || !GLPI_USER_TOKEN) {
    throw new Error('Integração GLPI não provisionada no ambiente seguro do bot.');
  }
}

async function withGlpiSession(callback) {
  requireGlpiCredentials();
  const initResponse = await fetch(`${GLPI_API_BASE}/initSession`, {
    headers: {
      'App-Token': GLPI_APP_TOKEN,
      'Authorization': `user_token ${GLPI_USER_TOKEN}`,
      'Accept': 'application/json'
    },
    signal: AbortSignal.timeout(20000)
  });
  const initPayload = await initResponse.json().catch(() => ({}));
  if (!initResponse.ok || !initPayload.session_token) {
    throw new Error(`Falha ao autenticar no GLPI (HTTP ${initResponse.status})`);
  }
  const sessionToken = initPayload.session_token;
  try {
    if (GLPI_PROFILE_ID > 0) {
      const profileResponse = await fetch(`${GLPI_API_BASE}/changeActiveProfile?session_write=true`, {
        method: 'POST',
        headers: {
          'App-Token': GLPI_APP_TOKEN,
          'Session-Token': sessionToken,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ profiles_id: GLPI_PROFILE_ID }),
        signal: AbortSignal.timeout(10000)
      });
      if (!profileResponse.ok) throw new Error(`Falha ao ativar o perfil GLPI ${GLPI_PROFILE_ID} (HTTP ${profileResponse.status})`);
    }
    return await callback(sessionToken);
  } finally {
    await fetch(`${GLPI_API_BASE}/killSession`, {
      headers: { 'App-Token': GLPI_APP_TOKEN, 'Session-Token': sessionToken },
      signal: AbortSignal.timeout(10000)
    }).catch(() => {});
  }
}

async function glpiRequest(pathname, sessionToken, options = {}) {
  const response = await fetch(`${GLPI_API_BASE}${pathname}`, {
    ...options,
    headers: {
      'App-Token': GLPI_APP_TOKEN,
      'Session-Token': sessionToken,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...(options.headers || {})
    },
    signal: options.signal || AbortSignal.timeout(20000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`GLPI HTTP ${response.status}`);
  return payload;
}

async function ensureGlpiTicketCategory(ticketId) {
  return withGlpiSession(sessionToken => glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}`, sessionToken, {
    method: 'PUT',
    body: JSON.stringify({ input: { id: Number(ticketId), itilcategories_id: GLPI_CONECTA_CATEGORY_ID } })
  }));
}

async function addGlpiSolution(sessionToken, ticketId, content) {
  return glpiRequest('/ITILSolution', sessionToken, {
    method: 'POST',
    body: JSON.stringify({ input: { itemtype: 'Ticket', items_id: Number(ticketId), content, solutiontypes_id: 1 } })
  });
}

async function registerGlpiAnalysis(ticketId, analysis, provider) {
  const followup = [
    'ANÁLISE TÉCNICA INICIADA PELO BOT CONECTA',
    '',
    'Identidade de registro: conecta.bot',
    `Provedor: ${provider.name || 'AGY configurado no Conecta'}${provider.model ? ` | Modelo: ${provider.model}` : ''}`,
    `Esforço de raciocínio solicitado: ${provider.reasoning_effort || 'high'}`,
    `Data/hora: ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`,
    '',
    analysis || 'AGY não retornou um parecer legível.',
    '',
    'GOVERNANÇA',
    '- O parecer foi gerado a partir do contexto_conecta disponível no servidor.',
    '- Qualquer alteração deve ser documentada nos arquivos Markdown do contexto_conecta e neste chamado.',
    '- A aprovação de execução só será solicitada quando o parecer contiver diagnóstico, evidências, ação proposta, validação e rollback.',
    '- Se o parecer estiver bloqueado por falta de evidência, o chamado segue em investigação; não houve fechamento automático.'
  ].join('\n');

  return withGlpiSession(async sessionToken => {
    const followupResult = await glpiRequest('/ITILFollowup', sessionToken, {
      method: 'POST',
      body: JSON.stringify({ input: { itemtype: 'Ticket', items_id: Number(ticketId), content: followup, is_private: 0 } })
    });
    await glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}`, sessionToken, {
      method: 'PUT',
      body: JSON.stringify({ input: { id: Number(ticketId), status: 4 } })
    });
    return followupResult;
  });
}

async function getGlpiTicket(ticketId) {
  return withGlpiSession(sessionToken => glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}`, sessionToken, {
    method: 'GET'
  }));
}

async function ensureGlpiAssignments(ticketId, options = {}) {
  const includeHumanTechnician = options.includeHumanTechnician !== false;
  const assignments = [
    { userId: GLPI_BOT_USER_ID, type: 1, label: 'requerente' },
    { userId: GLPI_BOT_USER_ID, type: 2, label: 'técnico' },
    ...(includeHumanTechnician && GLPI_HUMAN_TECHNICIAN_ID > 0 ? [{ userId: GLPI_HUMAN_TECHNICIAN_ID, type: 2, label: 'técnico humano' }] : [])
  ].filter(item => item.userId > 0);
  if (!assignments.length) return [];
  return withGlpiSession(async sessionToken => {
    const current = await glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}/Ticket_User`, sessionToken, { method: 'GET' });
    const currentRows = Array.isArray(current) ? current : (Array.isArray(current?.data) ? current.data : []);
    const applied = [];
    for (const assignment of assignments) {
      const exists = currentRows.some(row => Number(row.users_id) === assignment.userId && Number(row.type) === assignment.type);
      if (exists) continue;
      await glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}/Ticket_User`, sessionToken, {
        method: 'POST',
        body: JSON.stringify({ input: { tickets_id: Number(ticketId), users_id: assignment.userId, type: assignment.type } })
      });
      applied.push(assignment.label);
    }
    return applied;
  });
}

function stripTicketContent(value) {
  return String(value || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
}

async function analyzeAndRegisterGlpiTicket(ticketId, environment = 'PRODUÇÃO') {
  const existingTicket = await getGlpiTicket(ticketId);
  await ensureGlpiAssignments(ticketId, { includeHumanTechnician: false });
  const title = String(existingTicket?.name || `Chamado GLPI #${ticketId}`).trim();
  const description = stripTicketContent(existingTicket?.content || '');
  const ticket = {
    id: String(existingTicket?.id || ticketId),
    title,
    description,
    source: 'GLPI',
    request: ticketAnalysisPromptText(ticketId, title, description)
  };
  const ai = await analyzeTicketWithConectaAgy(ticket);
  await registerGlpiAnalysis(ticket.id, ai.analysis, ai.provider);
  return { ticket: existingTicket, analysis: ai.analysis, provider: ai.provider };
}

async function telegramApi(method, payload = {}) {
  if (!TELEGRAM_BOT_TOKEN) throw new Error('Bot Telegram não configurado no runtime seguro.');
  const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(method === 'getUpdates' ? 30000 : 15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) throw new Error(`Telegram ${method} HTTP ${response.status}`);
  return data.result;
}

async function sendTelegramApprovalRequest(ticketId, analysis = '', runbookId = '') {
  if (!TELEGRAM_CHAT_ID) return { sent: false, approvalRequested: false };
  const report = String(analysis || '').trim() || 'AGY não retornou um parecer legível.';
  const normalized = report.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const requiredSections = ['diagnostico', 'evidencias', 'plano de simulacao', 'acao proposta', 'validacao', 'rollback'];
  const blocked = /plano de execucao\s*:\s*bloqueado|acao\s+(esta\s+)?bloqueada|evidencia(s)? insuficiente|nao foi possivel confirmar/.test(normalized);
  const approvalRequested = requiredSections.every(section => normalized.includes(section)) && !blocked;
  const chunks = [];
  for (let offset = 0; offset < report.length; offset += 3300) {
    chunks.push(report.slice(offset, offset + 3300));
  }
  for (let index = 0; index < chunks.length; index += 1) {
    await telegramApi('sendMessage', {
      chat_id: TELEGRAM_CHAT_ID,
      text: [
        `🔎 PARECER TÉCNICO AGY — CHAMADO #${ticketId}${chunks.length > 1 ? ` (${index + 1}/${chunks.length})` : ''}`,
        '',
        chunks[index]
      ].join('\n')
    });
  }
  if (!approvalRequested) {
    await telegramApi('sendMessage', {
      chat_id: TELEGRAM_CHAT_ID,
      text: [
        `⏳ CHAMADO #${ticketId} EM INVESTIGAÇÃO`,
        '',
        'O parecer foi registrado no GLPI, mas ainda não há evidência ou plano de execução suficiente para solicitar aprovação.',
        'O bot continuará a investigação e só enviará os botões de aprovar/recusar quando apresentar ação, validação e rollback definidos.'
      ].join('\n')
    });
    return { sent: true, approvalRequested: false };
  }
  await telegramApi('sendMessage', {
    chat_id: TELEGRAM_CHAT_ID,
    text: [
      '⏳ PENDÊNCIA CONECTA — AUTORIZAÇÃO DE SIMULAÇÃO EM HOMOLOGAÇÃO',
      '',
      `Chamado GLPI: #${ticketId}`,
      'Identidade de registro: conecta.bot',
      '',
      'O parecer técnico completo foi enviado acima e registrado no GLPI.',
      'Aprovar autoriza somente a reprodução/simulação controlada do erro em homologação (3006). Nenhuma correção será aplicada nesta etapa.'
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [[
        {
          text: '✅ Simular erro em homologação',
          callback_data: `glpi-sim-approve:${ticketId}`
        },
        {
          text: '❌ Não autorizar simulação',
          callback_data: `glpi-sim-reject:${ticketId}`
        }
      ]]
    }
  });
  return { sent: true, approvalRequested: true };
}

async function sendTelegramCorrectionApprovalRequest(ticketId, summary = '') {
  if (!TELEGRAM_CHAT_ID) return false;
  await telegramApi('sendMessage', {
    chat_id: TELEGRAM_CHAT_ID,
    text: [
      '🔬 SIMULAÇÃO VALIDADA — APROVAÇÃO DA CORREÇÃO EM HOMOLOGAÇÃO',
      '',
      `Chamado GLPI: #${ticketId}`,
      String(summary || 'A reprodução controlada do erro foi registrada no GLPI.').slice(0, 1800),
      '',
      'Aprovar aplica a correção somente em homologação (3006). Após a validação técnica em homologação, a mesma correção será promovida para produção (3001) conforme este plano aprovado.'
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [[
        { text: '✅ Validar erro e aprovar correção', callback_data: `glpi-correction-approve:${ticketId}` },
        { text: '❌ Recusar correção', callback_data: `glpi-correction-reject:${ticketId}` }
      ]]
    }
  });
  return true;
}

async function recordWorkflowApproval(ticketId, phase, approved, from) {
  const actor = [from?.username ? `@${from.username}` : '', from?.id ? `Telegram ID ${from.id}` : ''].filter(Boolean).join(' — ') || 'aprovador do grupo';
  const stage = phase === 'simulation' ? 'SIMULAÇÃO DO ERRO EM HOMOLOGAÇÃO' : 'CORREÇÃO EM HOMOLOGAÇÃO';
  const content = [
    approved ? `APROVAÇÃO HUMANA RECEBIDA — ${stage}` : `RECUSA HUMANA REGISTRADA — ${stage}`,
    '',
    `Aprovador: ${actor}`,
    `Chamado: #${ticketId}`,
    approved
      ? (phase === 'simulation'
        ? 'Autorizada somente a simulação/reprodução segura em homologação (3006). Nenhuma correção ou promoção foi autorizada ainda.'
        : 'Autorizada a correção em homologação (3006). A promoção para produção só ocorrerá depois de validação técnica bem-sucedida em homologação.')
      : 'Nenhuma ação foi executada; o chamado permanece em execução para nova análise.'
  ].join('\n');
  return withGlpiSession(async sessionToken => {
    await glpiRequest('/ITILFollowup', sessionToken, {
      method: 'POST', body: JSON.stringify({ input: { itemtype: 'Ticket', items_id: Number(ticketId), content, is_private: 0 } })
    });
    await glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}`, sessionToken, {
      method: 'PUT', body: JSON.stringify({ input: { id: Number(ticketId), status: 2 } })
    });
    return content;
  });
}

async function recordTelegramApproval(ticketId, approved, from) {
  const actor = [from?.username ? `@${from.username}` : '', from?.id ? `Telegram ID ${from.id}` : ''].filter(Boolean).join(' — ') || 'aprovador do grupo';
  if (approved) return transitionApprovedTicketToExecution(ticketId, actor, false);
  const content = [
      'AÇÃO RECUSADA NO GRUPO TELEGRAM',
      '',
      `Aprovador: ${actor}`,
      `Chamado: #${ticketId}`,
      'O chamado permanece pendente e nenhuma alteração foi executada.'
    ].join('\n');
  return withGlpiSession(async sessionToken => {
    await glpiRequest('/ITILFollowup', sessionToken, {
      method: 'POST',
      body: JSON.stringify({ input: { itemtype: 'Ticket', items_id: Number(ticketId), content, is_private: 0 } })
    });
    return content;
  });
}

async function transitionApprovedTicketToExecution(ticketId, actor, approvalAlreadyRegistered = false) {
  const content = [
    approvalAlreadyRegistered
      ? 'EXECUÇÃO TÉCNICA INICIADA APÓS APROVAÇÃO JÁ REGISTRADA'
      : 'APROVAÇÃO HUMANA RECEBIDA NO GRUPO TELEGRAM — EXECUÇÃO INICIADA',
    '',
    `Aprovador: ${actor || 'aprovador do grupo'}`,
    `Chamado: #${ticketId}`,
    'Status alterado para ATRIBUÍDO / EM EXECUÇÃO (status GLPI 2).',
    'A investigação e a execução técnica foram autorizadas dentro do escopo deste chamado.',
    'Toda alteração, validação e eventual rollback serão registrados neste chamado e no contexto_conecta.',
    'O fechamento continua manual e só ocorrerá após validação do resultado.'
  ].join('\n');
  await ensureGlpiAssignments(ticketId);
  return withGlpiSession(async sessionToken => {
    await glpiRequest('/ITILFollowup', sessionToken, {
      method: 'POST',
      body: JSON.stringify({ input: { itemtype: 'Ticket', items_id: Number(ticketId), content, is_private: 0 } })
    });
    await glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}`, sessionToken, {
      method: 'PUT',
      body: JSON.stringify({ input: { id: Number(ticketId), status: 2 } })
    });
    return content;
  });
}

async function recordRunbookExecution(ticketId, result = {}, phase = 'production') {
  const phaseLabel = phase === 'simulation'
    ? 'SIMULAÇÃO DO ERRO EM HOMOLOGAÇÃO'
    : phase === 'homologation'
      ? 'CORREÇÃO E VALIDAÇÃO EM HOMOLOGAÇÃO'
      : 'PROMOÇÃO E VALIDAÇÃO EM PRODUÇÃO';
  const status = result.ok ? 'CONCLUÍDA COM VALIDAÇÃO' : 'FALHOU — SEM PROMOÇÃO ADICIONAL';
  const content = [
    `${phaseLabel} — ${status}`,
    '',
    `Chamado: #${ticketId}`,
    `Runbook: ${result.runbook || 'não informado'}`,
    `Resultado: ${result.message || 'sem detalhe retornado'}`,
    result.log ? `Log técnico no servidor: ${result.log}` : '',
    '',
    result.ok && phase === 'simulation'
      ? 'A simulação foi concluída sem aplicar correção. A validação humana do erro e a aprovação da correção em homologação são necessárias antes de qualquer ajuste.'
      : result.ok && phase === 'homologation'
        ? 'A correção foi validada em homologação. A promoção para produção está autorizada dentro deste plano aprovado.'
        : result.ok
          ? 'Produção validada conforme o runbook. O chamado permanece em execução até a aprovação humana de fechamento.'
          : 'O chamado permanece em execução. Nenhuma nova promoção foi realizada após a falha; revisar o log técnico antes de nova tentativa.'
  ].filter(Boolean).join('\n');
  return withGlpiSession(async sessionToken => {
    await glpiRequest('/ITILFollowup', sessionToken, {
      method: 'POST',
      body: JSON.stringify({ input: { itemtype: 'Ticket', items_id: Number(ticketId), content, is_private: 0 } })
    });
    await glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}`, sessionToken, {
      method: 'PUT',
      body: JSON.stringify({ input: { id: Number(ticketId), status: 2 } })
    });
    return content;
  });
}

async function sendTelegramClosureRequest(ticketId, summary = '') {
  if (!TELEGRAM_CHAT_ID) return false;
  await telegramApi('sendMessage', {
    chat_id: TELEGRAM_CHAT_ID,
    text: [
      '✅ EXECUÇÃO CONCLUÍDA — APROVAÇÃO DE FECHAMENTO',
      '',
      `Chamado GLPI: #${ticketId}`,
      String(summary || 'A execução e as validações foram registradas no GLPI.').slice(0, 1800),
      '',
      'Aprovar resolve o chamado. Recusar mantém o chamado em execução para nova análise.'
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [[
        { text: '✅ Aprovar fechamento', callback_data: `glpi-close-approve:${ticketId}` },
        { text: '↩️ Manter em execução', callback_data: `glpi-close-reject:${ticketId}` }
      ]]
    }
  });
  return true;
}

async function incidentFromMain(environmentCode, botId, reference) {
  const response = await fetch(`${CONECTA_INTERNAL_URL}/api/internal/notifications/incident/${encodeURIComponent(environmentCode)}/${encodeURIComponent(botId)}/${encodeURIComponent(reference)}`, {
    headers: { 'Accept': 'application/json', 'X-Conecta-Internal-Client': 'suporte-ia-chat' },
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.incident) throw new Error(data.message || `Incidente não localizado (HTTP ${response.status})`);
  return data.incident;
}

async function updateIncidentTicketInMain(incident, ticketId, ticketStatus) {
  await fetch(`${CONECTA_INTERNAL_URL}/api/internal/notifications/incident-ticket`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Conecta-Internal-Client': 'suporte-ia-chat' },
    body: JSON.stringify({
      environment: incident.environment,
      botId: incident.botId,
      reference: incident.reference,
      ticketId: String(ticketId),
      ticketStatus,
      ticketUrl: `http://glpi.heal.local/front/ticket.form.php?id=${ticketId}`,
      openedBy: 'conecta.bot'
    }),
    signal: AbortSignal.timeout(15000)
  }).catch(error => console.error('[Telegram GLPI] Falha ao atualizar incidente:', error.message));
}

async function createAnalyzeIncidentFromTelegram(environmentCode, botId, reference) {
  const incident = await incidentFromMain(environmentCode, botId, reference);
  let ticketId = String(incident.ticketId || '').trim();
  if (!ticketId) {
    const title = `Incidente ${incident.operation} — HTTP ${incident.statusCode}`.slice(0, 200);
    const description = [
      `Operação: ${incident.operation}`,
      `Status HTTP: ${incident.statusCode}`,
      `Erro: ${incident.message}`,
      `Primeira ocorrência: ${incident.firstOccurredAt}`,
      `Última ocorrência: ${incident.lastOccurredAt}`,
      `Ocorrências agrupadas: ${incident.occurrences}`,
      `Usuário: ${incident.user}`,
      `Origem: ${incident.ip}`,
      `Cliente: ${incident.client}`,
      `Duração: ${incident.durationMs} ms`,
      '',
      'A análise será iniciada pelo AGY a partir do contexto_conecta.'
    ].join('\n');
    const result = await callN8nWebhook('abrir-chamado-glpi', {
      mensagem: `${title}\n${description}`,
      titulo: title,
      descricao: description,
      nome: 'conecta.bot',
      email: 'conecta.bot@heal.org.br',
      categoria: String(GLPI_CONECTA_CATEGORY_ID),
      itilcategories_id: GLPI_CONECTA_CATEGORY_ID,
      setor: 'Tecnologia da Informação'
    });
    ticketId = String(result?.ticket_id || result?.id || '').trim();
    if (!ticketId) throw new Error('O webhook GLPI não retornou o número do chamado.');
    await ensureGlpiTicketCategory(ticketId);
    await updateIncidentTicketInMain(incident, ticketId, 'ABERTO');
  }
  const result = await analyzeAndRegisterGlpiTicket(ticketId, incident.environment);
  const approval = await sendTelegramApprovalRequest(ticketId, result.analysis);
  await updateIncidentTicketInMain(incident, ticketId, approval.approvalRequested ? 'PENDENTE_APROVACAO' : 'EM_ANALISE');
  return { ticketId, analysis: result.analysis, approvalRequested: approval.approvalRequested };
}

async function handleTelegramCallback(query) {
  const data = String(query?.data || '');
  const chatId = String(query?.message?.chat?.id || '');
  const fromId = String(query?.from?.id || '');
  if (!TELEGRAM_CHAT_ID || chatId !== TELEGRAM_CHAT_ID || (TELEGRAM_APPROVER_USER_ID && fromId !== TELEGRAM_APPROVER_USER_ID)) {
    await telegramApi('answerCallbackQuery', { callback_query_id: query.id, text: 'Aprovação não autorizada para este grupo/usuário.', show_alert: true }).catch(() => {});
    return;
  }
  if (data.startsWith('glpi:')) {
    const parts = data.split(':');
    if (parts.length === 4) {
      try {
        const started = await createAnalyzeIncidentFromTelegram(parts[1], parts[2], parts[3]);
        await telegramApi('answerCallbackQuery', { callback_query_id: query.id, text: `Chamado #${started.ticketId} analisado e enviado para aprovação.` });
      } catch (error) {
        await telegramApi('answerCallbackQuery', { callback_query_id: query.id, text: `Falha no fluxo: ${error.message.slice(0, 180)}`, show_alert: true }).catch(() => {});
      }
    }
    return;
  }
  const match = data.match(/^glpi-(approve|reject):(\d+)$/);
  if (!match) return;
  const approved = match[1] === 'approve';
  try {
    await recordTelegramApproval(match[2], approved, query.from);
    await telegramApi('answerCallbackQuery', { callback_query_id: query.id, text: approved ? 'Aprovação registrada no GLPI.' : 'Recusa registrada no GLPI.' });
    await telegramApi('sendMessage', {
      chat_id: TELEGRAM_CHAT_ID,
      text: approved
        ? `✅ Aprovação registrada no chamado #${match[2]}. A execução continua pendente de runbook técnico aprovado; nada foi fechado automaticamente.`
        : `❌ Recusa registrada no chamado #${match[2]}. O chamado permanece pendente e sem alteração.`
    });
  } catch (error) {
    await telegramApi('answerCallbackQuery', { callback_query_id: query.id, text: `Não foi possível registrar: ${error.message.slice(0, 180)}`, show_alert: true }).catch(() => {});
  }
}

async function pollTelegramApprovals() {
  if (!TELEGRAM_APPROVAL_POLLING || !TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID || telegramPollingState.running) return;
  telegramPollingState.running = true;
  while (telegramPollingState.running) {
    try {
      const updates = await telegramApi('getUpdates', { offset: telegramPollingState.offset || undefined, timeout: 20, allowed_updates: ['callback_query'] });
      for (const update of updates || []) {
        telegramPollingState.offset = Number(update.update_id || 0) + 1;
        if (update.callback_query) await handleTelegramCallback(update.callback_query);
      }
    } catch (error) {
      console.error('[Telegram aprovação] Polling indisponível:', error.message);
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
}

function requireInternalSupportClient(req, res, next) {
  const client = String(req.get('x-conecta-internal-client') || '').trim();
  const remoteAddress = String(req.socket?.remoteAddress || req.ip || '').replace(/^::ffff:/, '');
  const isPrivate = /^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|127\.)/.test(remoteAddress);
  if (!isPrivate || !['conecta-heal-11', 'suporte-ia-chat'].includes(client)) {
    return res.status(403).json({ success: false, message: 'Acesso interno não autorizado.' });
  }
  next();
}

function ticketAnalysisPromptText(ticketId, title, description) {
  return [
    `Chamado GLPI #${ticketId || 'a definir'}`,
    `Título: ${title}`,
    `Descrição: ${description}`,
    '',
    'Formato obrigatório do parecer: Diagnóstico, Evidências, Plano de simulação em homologação (3006), Ação proposta, Validação e Rollback.',
    'O Plano de simulação deve explicar como reproduzir o erro com segurança, os dados/serviços envolvidos, o resultado esperado e como reverter a simulação.',
    'A correção só pode ser proposta para homologação após a validação humana da simulação; produção recebe exatamente a correção validada em homologação.'
  ].join('\n');
}

async function resolveGlpiTicket(ticketId) {
  const followup = [
    'APROVAÇÃO HUMANA RECEBIDA PELO BOT CONECTA',
    '',
    `O responsável aprovou explicitamente a ação para o chamado #${ticketId}.`,
      'O chamado foi alterado para Fechado (status GLPI 6).',
    'O fechamento definitivo permanece sujeito à política do GLPI e ao fluxo do solicitante.'
  ].join('\n');
  return withGlpiSession(async sessionToken => {
    const solution = [
      'SOLUÇÃO IMPLEMENTADA PELO BOT CONECTA',
      '',
      `Chamado: #${ticketId}`,
      'A causa, a simulação em homologação, o ajuste aplicado, as validações e a promoção para produção foram registrados nos acompanhamentos técnicos do chamado.',
      'A solução foi validada antes do fechamento e a rastreabilidade técnica foi atualizada no contexto_conecta.'
    ].join('\n');
    await glpiRequest('/ITILFollowup', sessionToken, {
      method: 'POST',
      body: JSON.stringify({ input: { itemtype: 'Ticket', items_id: Number(ticketId), content: followup, is_private: 0 } })
    });
    await addGlpiSolution(sessionToken, ticketId, solution);
    await glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}`, sessionToken, {
      method: 'PUT',
      body: JSON.stringify({ input: { id: Number(ticketId), status: 6 } })
    });
  });
}

async function callPortalApi(endpoint, body) {
  const url = `${PORTAL_API}${endpoint}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.message || `Erro ${res.status}`);
  return data;
}

async function callN8nWebhook(webhookId, data) {
  const url = `${N8N_BASE}/webhook/${webhookId}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error(`Webhook error: ${res.status}`);
  return await res.json();
}

async function openAccessGrantAuditTicket(input = {}) {
  const username = String(input.username || '').trim().toLowerCase();
  const group = String(input.group || '').trim().toUpperCase();
  if (!username || !group) throw new Error('Usuário e grupo são obrigatórios para a auditoria de acesso.');
  const profiles = (Array.isArray(input.profileNames) ? input.profileNames : []).map(item => String(item).trim()).filter(Boolean);
  const title = `Auditoria Conecta | Acesso técnico liberado | ${username}`.slice(0, 200);
  const description = [
    'Ação automática auditável do Conecta HEAL.',
    '',
    `Usuário: ${username}`,
    `Ambiente: ${input.environment || 'PRODUÇÃO'}`,
    `Grupo lógico liberado: ${group}`,
    `Perfis TASY: ${profiles.join(' | ') || 'não informado'}`,
    `Origem: ${input.sourceIp || 'não informado'}`,
    `Cliente: ${input.client || 'não informado'}`,
    '',
    'Regra aplicada após autenticação LDAP bem-sucedida: perfil Técnico de Enfermagem identificado no TASY.',
    `Situação LDAP: ${String(input.directoryMembership || 'não informada')}.`,
    'Ação concluída automaticamente e registrada para rastreabilidade.'
  ].join('\n');
  const result = await callN8nWebhook('abrir-chamado-glpi', {
    mensagem: `${title}\n${description}`,
    titulo: title,
    descricao: description,
    nome: 'conecta.bot',
    email: 'conecta.bot@heal.org.br',
    categoria: String(GLPI_CONECTA_CATEGORY_ID),
    itilcategories_id: GLPI_CONECTA_CATEGORY_ID,
    setor: 'Tecnologia da Informação'
  });
  const ticketId = String(result?.ticket_id || result?.id || extractTicketId(JSON.stringify(result)) || '').trim();
  if (!/^\d{3,}$/.test(ticketId)) throw new Error('O webhook GLPI não retornou o número do chamado de auditoria.');
  await ensureGlpiTicketCategory(ticketId);
  await ensureGlpiAssignments(ticketId, { includeHumanTechnician: false });
  const followup = [
    'AÇÃO AUTOMÁTICA CONCLUÍDA — LIBERAÇÃO DE ACESSO',
    '',
    `Usuário: ${username}`,
    `Grupo lógico liberado: ${group}`,
    `Perfis TASY: ${profiles.join(' | ') || 'não informado'}`,
    `Situação LDAP: ${String(input.directoryMembership || 'não informada')}.`,
    'Acesso liberado na sessão do Conecta após autenticação LDAP.',
    'Chamado de auditoria fechado automaticamente.'
  ].join('\n');
  const solution = [
    'SOLUÇÃO IMPLEMENTADA — LIBERAÇÃO DE ACESSO TÉCNICO',
    '',
    `Causa: perfil Técnico de Enfermagem identificado no TASY sem a associação técnica disponível na sessão do Conecta.`,
    `Solução: liberado o grupo ${group} para ${username} e sincronizada a associação LDAP quando aplicável.`,
    `Validação: ${String(input.directoryMembership || 'situação LDAP não informada')}; ação registrada pelo conecta.bot.`,
    'Categoria: Aplicações > API\'s | Integrações e Conecta Assistencial.'
  ].join('\n');
  await withGlpiSession(async sessionToken => {
    await glpiRequest('/ITILFollowup', sessionToken, {
      method: 'POST',
      body: JSON.stringify({ input: { itemtype: 'Ticket', items_id: Number(ticketId), content: followup, is_private: 0 } })
    });
    await addGlpiSolution(sessionToken, ticketId, solution);
    await glpiRequest(`/Ticket/${encodeURIComponent(ticketId)}`, sessionToken, {
      method: 'PUT',
      body: JSON.stringify({ input: { id: Number(ticketId), status: 6 } })
    });
  });
  return { ticketId, ticketUrl: `http://glpi.heal.local/front/ticket.form.php?id=${ticketId}` };
}

function handleFlow(session, message) {
  const flow = session.flow;
  const cancelPatterns = [/^cancelar$/i, /^sair$/i, /^cancel$/i];
  for (const p of cancelPatterns) if (p.test(message.trim())) {
    session.flow = null;
    return { response: 'Fluxo cancelado. Precisa de mais alguma ajuda?', flowActive: false, flowStep: null };
  }

  if (flow.step === 'awaiting_ai_approval') {
    const approval = message.trim().match(/^(?:aprovar|aprovado|aprovação)\s*(?:o\s+)?(?:fechamento|encerramento|chamado)?\s*#?\s*(\d+)$/i);
    if (!approval || String(approval[1]) !== String(flow.data.ticketId)) {
      return {
        response: `O chamado #${flow.data.ticketId} está aguardando aprovação. Para resolver, responda exatamente **APROVAR #${flow.data.ticketId}**. Para manter pendente, responda **CANCELAR**.`,
        flowActive: true,
        flowStep: 'awaiting_ai_approval'
      };
    }
    session.flow = { step: 'resolvendo_chamado_ia', data: flow.data };
    return null;
  }

  if (flow.step === 'awaiting_cpf') {
    const cpf = message.trim();
    if (!isValidCPF(cpf)) return { response: 'CPF inválido. Digite um CPF válido (apenas números ou formato 000.000.000-00):', flowActive: true, flowStep: 'awaiting_cpf' };
    session.flow = { step: 'awaiting_birth', data: { cpf: cpf.replace(/\D/g, '') } };
    return { response: 'Agora informe sua **data de nascimento** (dd/mm/aaaa):', flowActive: true, flowStep: 'awaiting_birth' };
  }

  if (flow.step === 'awaiting_birth') {
    const birth = message.trim();
    if (!isValidBirth(birth)) return { response: 'Data inválida. Digite uma data válida no formato dd/mm/aaaa:', flowActive: true, flowStep: 'awaiting_birth' };
    session.flow = { step: 'validating', data: { ...flow.data, birthDate: birth } };
    return null;
  }

  if (flow.step === 'awaiting_password') {
    const pw = message.trim();
    const v = validatePassword(pw);
    if (!v.ok) return { response: `Senha não atende aos requisitos:\n${v.message}\n\nDigite outra senha:`, flowActive: true, flowStep: 'awaiting_password' };
    session.flow = { step: 'awaiting_confirm', data: { ...flow.data, password: pw } };
    return { response: 'Confirme a nova senha digitando-a novamente:', flowActive: true, flowStep: 'awaiting_confirm' };
  }

  if (flow.step === 'awaiting_confirm') {
    const pw = message.trim();
    if (pw !== flow.data.password) return { response: 'As senhas não conferem. Digite a **mesma senha** novamente:', flowActive: true, flowStep: 'awaiting_confirm' };
    session.flow = { step: 'saving', data: flow.data };
    return null;
  }

  if (flow.step === 'awaiting_ticket_id') {
    const tid = extractTicketId(message);
    if (!tid) return { response: 'Informe o **número do chamado** que deseja consultar (apenas números):', flowActive: true, flowStep: 'awaiting_ticket_id' };
    session.flow = { step: 'looking_up_ticket', data: { ticketId: tid } };
    return null;
  }

  if (flow.step === 'awaiting_chamado_titulo') {
    const titulo = message.trim();
    if (!titulo) return { response: 'Qual o **título** do chamado? (Ex: "Problema com a impressora"):', flowActive: true, flowStep: 'awaiting_chamado_titulo' };
    session.flow = { step: 'awaiting_chamado_desc', data: { ...flow.data, titulo } };
    return { response: 'Descreva o **problema** detalhadamente:', flowActive: true, flowStep: 'awaiting_chamado_desc' };
  }

  if (flow.step === 'awaiting_chamado_ia_titulo') {
    const titulo = message.trim();
    if (!titulo) return { response: 'Qual o **título** do chamado? (Ex: "Erro no dashboard de pacientes"):', flowActive: true, flowStep: 'awaiting_chamado_ia_titulo' };
    session.flow = { step: 'awaiting_chamado_ia_desc', data: { ...flow.data, titulo } };
    return { response: 'Descreva o **problema** com o máximo de contexto técnico possível:', flowActive: true, flowStep: 'awaiting_chamado_ia_desc' };
  }

  if (flow.step === 'awaiting_chamado_ia_desc') {
    const descricao = message.trim();
    if (!descricao) return { response: 'Descreva o problema em detalhes para que o AGY possa analisar:', flowActive: true, flowStep: 'awaiting_chamado_ia_desc' };
    session.flow = { step: 'criando_chamado_ia', data: { ...flow.data, descricao } };
    return null;
  }

  if (flow.step === 'awaiting_chamado_desc') {
    const descricao = message.trim();
    if (!descricao) return { response: 'Descreva o problema em detalhes:', flowActive: true, flowStep: 'awaiting_chamado_desc' };
    session.flow = { step: 'criando_chamado', data: { ...flow.data, descricao } };
    return null;
  }

  return null;
}

async function handleFlowSave(session) {
  const { cpf, birthDate, username, token, password } = session.flow.data;
  try {
    await callPortalApi('/api/reset/save', { token, username, newPassword: password, confirmPassword: password });
    session.flow = null;
    return { response: `✅ **Senha alterada com sucesso!**\n\nSua nova senha já pode ser utilizada para acessar o sistema.`, flowActive: false, flowStep: null };
  } catch (e) {
    session.flow = null;
    return { response: `❌ Erro ao salvar a senha: ${e.message}`, flowActive: false, flowStep: null };
  }
}

async function handleFlowValidate(session) {
  const { cpf, birthDate } = session.flow.data;
  try {
    const data = await callPortalApi('/api/reset/validate', { cpf, birthDate });
    const personName = data.personName || data.person_name || '';
    const username = data.username || '';
    session.flow = { step: 'awaiting_password', data: { cpf, birthDate, personName, username, token: data.token } };
    return {
      response: `✅ **Identidade confirmada!**\n\n**Nome:** ${personName}\n**Usuário de rede:** ${username}\n\nDigite sua **nova senha**. Ela deve conter:\n• Mínimo de 8 caracteres\n• Pelo menos 1 letra\n• Pelo menos 1 número\n• Pelo menos 1 caractere especial`,
      flowActive: true, flowStep: 'awaiting_password'
    };
  } catch (e) {
    session.flow = null;
    return { response: `❌ ${e.message}`, flowActive: false, flowStep: null };
  }
}

async function handleFlowLookupTicket(session) {
  const { ticketId } = session.flow.data;
  session.flow = null;
  try {
    const url = `${PORTAL_API}/api/chamados/${ticketId}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || `Erro ${res.status}`);
    const t = data.ticket || data;
    const labelMap = { 1: 'Aberto', 2: 'Em andamento', 3: 'Aguardando', 4: 'Resolvido', 5: 'Fechado', 6: 'Cancelado' };
    const status = labelMap[t.status] || t.status || 'Desconhecido';
    const reqName = (data.users_recip && data.users_recip[0])
      ? (data.users_recip[0].name || data.users_recip[0].firstname || '-') : '-';
    const dtAbertura = t.date_creation ? new Date(t.date_creation + 'Z').toLocaleString('pt-BR') : '-';
    const dtUpdate = t.date_mod ? new Date(t.date_mod + 'Z').toLocaleString('pt-BR') : '-';
    const desc = (t.content || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
    const fups = (data.followups || []).map(f => {
      const fd = f.date ? new Date(f.date + 'Z').toLocaleString('pt-BR') : '';
      return `• ${fd} — ${f._type || 'Acompanhamento'}`;
    }).join('\n');

    let response = `📋 **Chamado #${t.id || ticketId}**\n`;
    response += `─────────────────\n`;
    response += `**Status:** ${status}\n`;
    response += `**Título:** ${t.name || 'Sem título'}\n`;
    response += `**Requisitante:** ${reqName}\n`;
    response += `**Abertura:** ${dtAbertura}\n`;
    response += `**Atualização:** ${dtUpdate}\n`;
    if (desc) response += `\n**Descrição:**\n${desc}\n`;
    if (fups) response += `\n**Histórico:**\n${fups}\n`;
    response += `\n🔗 **Acessar no GLPI:**\nhttp://glpi.heal.local/front/ticket.form.php?id=${t.id || ticketId}`;
    return { response, flowActive: false, flowStep: null };
  } catch (e) {
    return { response: `❌ Chamado #${ticketId} não encontrado.`, flowActive: false, flowStep: null };
  }
}

async function handleFlowCriarChamado(session) {
  const { titulo, descricao } = session.flow.data;
  session.flow = null;
  try {
    const result = await callN8nWebhook('abrir-chamado-glpi', {
      mensagem: `${titulo}\n${descricao}`,
      titulo,
      descricao,
      nome: 'Usuário Chat',
      email: 'chat@heal.org.br',
      categoria: String(GLPI_CONECTA_CATEGORY_ID),
      itilcategories_id: GLPI_CONECTA_CATEGORY_ID,
      setor: 'Geral'
    });
    const resposta = typeof result === 'string' ? result : (result.resposta || result.message || JSON.stringify(result));
    const ticketId = result.ticket_id || '';
    if (ticketId) await ensureGlpiTicketCategory(ticketId);
    let response = `✅ **Chamado criado com sucesso!**\n\n`;
    response += `**Título:** ${titulo}\n`;
    if (ticketId) response += `**Protocolo:** #${ticketId}\n\n🔗 http://glpi.heal.local/front/ticket.form.php?id=${ticketId}\n`;
    response += `\nEm breve um analista vai atender sua solicitação.`;
    return { response, flowActive: false, flowStep: null };
  } catch (e) {
    return { response: `❌ Erro ao abrir chamado: ${e.message}`, flowActive: false, flowStep: null };
  }
}

async function handleFlowCriarChamadoComAnalise(session) {
  const { titulo, descricao } = session.flow.data;
  session.flow = null;
  try {
    const result = await callN8nWebhook('abrir-chamado-glpi', {
      mensagem: `${titulo}\n${descricao}`,
      titulo,
      descricao,
      nome: 'Usuário Chat',
      email: 'chat@heal.org.br',
      categoria: String(GLPI_CONECTA_CATEGORY_ID),
      itilcategories_id: GLPI_CONECTA_CATEGORY_ID,
      setor: 'Geral'
    });
    const resposta = typeof result === 'string'
      ? result
      : (result?.resposta || result?.message || JSON.stringify(result));
    const returnedTicketId = String(result?.ticket_id || result?.id || '').trim();
    const responseTicketId = extractTicketId(resposta) || extractTicketId(JSON.stringify(result));
    const duplicateResponse = /(?:j[aá]\s+foi\s+aberto|j[aá]\s+existe|duplicad)/i.test(resposta);
    const isConfiguredException = duplicateResponse &&
      Boolean(GLPI_AI_EXISTING_TICKET_EXCEPTION) &&
      String(responseTicketId || returnedTicketId) === GLPI_AI_EXISTING_TICKET_EXCEPTION;
    if (duplicateResponse && !isConfiguredException) {
      throw new Error('O GLPI informou que o chamado já existe; a análise de chamado existente não está autorizada para este número.');
    }
    const ticketId = isConfiguredException
      ? GLPI_AI_EXISTING_TICKET_EXCEPTION
      : returnedTicketId;
    if (!ticketId) throw new Error('O GLPI não retornou o número do chamado criado.');
    await ensureGlpiTicketCategory(ticketId);
    await ensureGlpiAssignments(ticketId);

    let ticketTitle = titulo;
    let ticketDescription = descricao;
    if (isConfiguredException) {
      const existingTicket = await getGlpiTicket(ticketId);
      ticketTitle = String(existingTicket?.name || titulo).trim();
      ticketDescription = String(existingTicket?.content || descricao).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }

    const ticket = {
      id: ticketId,
      title: ticketTitle,
      description: ticketDescription,
      source: 'Bot Conecta',
      request: ticketAnalysisPromptText(ticketId, ticketTitle, ticketDescription)
    };
    const ai = await analyzeTicketWithConectaAgy(ticket);
    await registerGlpiAnalysis(ticketId, ai.analysis, ai.provider);
    session.flow = { step: 'awaiting_ai_approval', data: { ticketId } };

    const response = [
      isConfiguredException
        ? '✅ **Chamado existente localizado e análise iniciada com o AGY!**'
        : '✅ **Chamado criado e análise iniciada com o AGY!**',
      '',
      `**Protocolo:** #${ticketId}`,
      `🔗 http://glpi.heal.local/front/ticket.form.php?id=${ticketId}`,
      '',
      '**Parecer registrado no GLPI:**',
      ai.analysis || 'Parecer registrado sem texto legível.',
      '',
      isConfiguredException
        ? 'Foi aplicada uma exceção única para reutilizar este chamado já existente; nenhum novo chamado foi criado.'
        : '',
      '⏳ **Status:** aguardando sua aprovação para a ação e o fechamento.',
      `Para aprovar a resolução, responda exatamente **APROVAR #${ticketId}**. Para manter pendente, responda **CANCELAR**.`,
      'Nada foi fechado automaticamente; a aprovação será registrada como acompanhamento antes de alterar o status para Resolvido.'
    ].join('\n');
    return { response, flowActive: false, flowStep: null };
  } catch (e) {
    return {
      response: `❌ Não foi possível concluir a abertura/análise com IA: ${e.message}\n\nO bot não vai informar o chamado como resolvido sem confirmar o registro no GLPI.`,
      flowActive: false,
      flowStep: null
    };
  }
}

async function handleFlowResolverChamadoComAnalise(session) {
  const { ticketId } = session.flow.data;
  session.flow = null;
  try {
    await resolveGlpiTicket(ticketId);
    return {
      response: `✅ **Aprovação registrada.**\n\nO chamado **#${ticketId}** recebeu o acompanhamento da aprovação e foi alterado para **Fechado**.`,
      flowActive: false,
      flowStep: null
    };
  } catch (e) {
    session.flow = { step: 'awaiting_ai_approval', data: { ticketId } };
    return {
      response: `❌ A aprovação foi recebida, mas não consegui atualizar o chamado #${ticketId}: ${e.message}. O chamado permanece pendente.`,
      flowActive: true,
      flowStep: 'awaiting_ai_approval'
    };
  }
}

function handleHumano() {
  return `👤 **Falar com Humano**\n\nVocê será atendido em breve por um analista de suporte.\n\n**Ramal:** 1234\n**E-mail:** suporte@heal.org.br\n\nEnquanto isso, pode me perguntar sobre:\n• Reset de senha\n• Consultar chamados\n• Dúvidas gerais de TI`;
}

app.post('/api/chat', async (req, res) => {
  const botStatus = await getBotStatus();
  if (!botStatus.botEnabled) {
    return res.status(403).json({
      error: botStatus.message || "Andrezinho está desabilitado nesse momento",
      response: botStatus.message || "Andrezinho está desabilitado nesse momento",
      disabled: true
    });
  }

  const { message, sessionId: clientSessionId, file: fileData } = req.body;
  if ((!message || !message.trim()) && !fileData) return res.status(400).json({ error: 'Mensagem ou arquivo obrigatório' });

  const { sessionId, session } = getSession(clientSessionId);
  const msg = (message || '').trim();

  let imagesForOllama = [];
  if (fileData && fileData.mimeType && fileData.mimeType.startsWith('image/') && fileData.path) {
    try {
      const imgBuffer = fs.readFileSync(fileData.path);
      imagesForOllama.push(imgBuffer.toString('base64'));
    } catch (e) {
      console.error('Error reading image:', e.message);
    }
  }
  const userContent = fileData
    ? `${msg}\n[Arquivo: ${fileData.name} (${fileData.mimeType})](${fileData.url || fileData.path})`
    : msg;
  session.messages.push({ role: 'user', content: userContent });

  try {
    let responseText, responseIntent, flowActive = false, flowStep = null;

    if (session.flow) {
      const flowResult = handleFlow(session, msg);

      if (flowResult === null && session.flow?.step === 'validating') {
        const vr = await handleFlowValidate(session);
        responseText = vr.response; flowActive = vr.flowActive; flowStep = vr.flowStep; responseIntent = 'reset_senha';
      } else if (flowResult === null && session.flow?.step === 'saving') {
        const sr = await handleFlowSave(session); responseText = sr.response; responseIntent = 'reset_senha';
      } else if (flowResult === null && session.flow?.step === 'looking_up_ticket') {
        const lr = await handleFlowLookupTicket(session); responseText = lr.response; responseIntent = 'consultar_chamado';
      } else if (flowResult === null && session.flow?.step === 'criando_chamado') {
        const cr = await handleFlowCriarChamado(session); responseText = cr.response; responseIntent = 'abrir_chamado';
      } else if (flowResult === null && session.flow?.step === 'criando_chamado_ia') {
        const cr = await handleFlowCriarChamadoComAnalise(session); responseText = cr.response; responseIntent = 'abrir_chamado_ia';
      } else if (flowResult === null && session.flow?.step === 'resolvendo_chamado_ia') {
        const cr = await handleFlowResolverChamadoComAnalise(session); responseText = cr.response; responseIntent = 'aprovar_chamado_ia';
      } else if (flowResult) {
        responseText = flowResult.response; flowActive = flowResult.flowActive; flowStep = flowResult.flowStep;
        responseIntent = flowResult.intent || session.flow?.intent || 'geral';
      } else {
        responseText = 'Erro inesperado. Tente novamente.'; session.flow = null; responseIntent = 'error';
      }
    } else {
      const intent = detectIntent(msg);

      switch (intent) {
        case 'reset_senha':
          session.flow = { step: 'awaiting_cpf', data: {} };
          responseText = 'Para iniciar o reset de senha, informe seu **CPF**:';
          flowActive = true; flowStep = 'awaiting_cpf'; responseIntent = 'reset_senha';
          break;
        case 'consultar_chamado': {
          const tid = extractTicketId(msg);
          if (tid) {
            session.flow = { step: 'looking_up_ticket', data: { ticketId: tid } };
            const lr = await handleFlowLookupTicket(session);
            responseText = lr.response; responseIntent = 'consultar_chamado';
          } else {
            session.flow = { step: 'awaiting_ticket_id', data: {} };
            responseText = 'Qual o **número do chamado** que deseja consultar?';
            flowActive = true; flowStep = 'awaiting_ticket_id'; responseIntent = 'consultar_chamado';
          }
          break;
        }
        case 'abrir_chamado':
          session.flow = { step: 'awaiting_chamado_titulo', data: {} };
          responseText = 'Qual o **título** do chamado? (Ex: "Problema com a impressora"):';
          flowActive = true; flowStep = 'awaiting_chamado_titulo'; responseIntent = 'abrir_chamado';
          break;
        case 'abrir_chamado_ia':
          session.flow = { step: 'awaiting_chamado_ia_titulo', data: {} };
          responseText = 'Qual o **título** do chamado que deseja abrir e analisar com IA? (Ex: "Erro no dashboard de pacientes"):';
          flowActive = true; flowStep = 'awaiting_chamado_ia_titulo'; responseIntent = 'abrir_chamado_ia';
          break;
        case 'humano':
          responseText = handleHumano(); responseIntent = 'humano';
          break;
        case 'consultar_ramais': {
          try {
            const { original, expanded } = expandTerms(msg);
            const term = extractSearchTerms(expanded);
            const termOrig = extractSearchTerms(original);
            if (!term && !termOrig) {
              responseText = 'Claro! De qual **setor** você quer saber o ramal? (Ex: TI, RH, farmácia, pronto atendimento...)';
            } else {
              const ramais = await fetchRamais(term);
              const ramais2 = ramais.length > 0 ? ramais : termOrig !== term ? await fetchRamais(termOrig) : [];
              responseText = formatRamaisResponse(ramais2.length > 0 ? ramais2 : ramais, msg);
            }
          } catch (e) {
            responseText = `❌ Erro ao buscar ramais: ${e.message}`;
          }
          responseIntent = 'consultar_ramais';
          break;
        }
        default: {
          const chatHistory = session.messages.slice(-20).map(m => ({ role: m.role, content: m.content }));
          responseText = await callOllama(chatHistory, imagesForOllama); responseIntent = 'geral';
          break;
        }
      }
    }

    session.messages.push({ role: 'assistant', content: responseText });

    res.json({ response: responseText, intent: responseIntent, sessionId, flowActive, flowStep });
  } catch (err) {
    console.error('Error processing message:', err);
    session.flow = null;
    res.status(500).json({
      response: `Desculpe, ocorreu um erro ao processar sua mensagem. Tente novamente ou ligue para o ramal 1234.`,
      intent: 'error', sessionId
    });
  }
});

app.get('/api/session', (req, res) => {
  const { sessionId } = getSession(req.query.sessionId);
  res.json({ sessionId });
});

app.get('/api/bot-status', async (req, res) => {
  const status = await getBotStatus();
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    botEnabled: status.botEnabled,
    message: status.message
  });
});

app.post('/api/internal/glpi/analyze-ticket', requireInternalSupportClient, async (req, res) => {
  const ticketId = extractTicketId(String(req.body?.ticketId || req.body?.ticket_id || '')) || String(req.body?.ticketId || '').trim();
  if (!/^\d{3,}$/.test(ticketId)) return res.status(400).json({ success: false, message: 'Número de chamado inválido.' });
  try {
    const result = await analyzeAndRegisterGlpiTicket(ticketId, req.body?.environment || 'PRODUÇÃO');
    return res.json({ success: true, ticketId, provider: result.provider, analysis: result.analysis });
  } catch (error) {
    console.error('[GLPI IA] Falha ao analisar chamado:', error.message);
    return res.status(502).json({ success: false, message: error.message });
  }
});

app.post('/api/internal/glpi/open-access-grant-ticket', requireInternalSupportClient, async (req, res) => {
  try {
    const result = await openAccessGrantAuditTicket(req.body || {});
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error('[GLPI auditoria] Falha ao registrar liberação de acesso:', error.message);
    return res.status(502).json({ success: false, message: error.message });
  }
});

app.post('/api/internal/telegram/send-approval', requireInternalSupportClient, async (req, res) => {
  const ticketId = String(req.body?.ticketId || '').trim();
  if (!/^\d{3,}$/.test(ticketId)) return res.status(400).json({ success: false, message: 'Número de chamado inválido.' });
  try {
    const result = await sendTelegramApprovalRequest(ticketId, req.body?.analysis || 'Análise AGY registrada no GLPI.', String(req.body?.runbookId || '').trim());
    return res.json({ success: result.sent, approvalRequested: result.approvalRequested });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message });
  }
});

// Notificação diagnóstica sem chamado, aprovação ou execução. Mantida como rota
// interna para validar ponta a ponta o caminho 8098 -> núcleo -> Telegram.
app.post('/api/internal/telegram/test-notification', requireInternalSupportClient, async (req, res) => {
  if (!TELEGRAM_CHAT_ID) {
    return res.status(503).json({ success: false, message: 'Grupo Telegram não configurado no núcleo do bot.' });
  }
  const supplied = String(req.body?.message || '').trim().slice(0, 1200);
  const text = [
    '🧪 TESTE DE INTEGRAÇÃO — CONECTA.BOT :8098',
    '',
    supplied || 'Mensagem de teste enviada pelo novo serviço integrado.',
    '',
    'Caminho validado: painel 8098 → núcleo interno → Telegram.',
    'Nenhum chamado, aprovação ou execução foi criado.'
  ].join('\n');
  try {
    const result = await telegramApi('sendMessage', {
      chat_id: TELEGRAM_CHAT_ID,
      text,
      disable_web_page_preview: true
    });
    return res.json({ success: true, delivered: Boolean(result?.message_id), messageId: result?.message_id || null });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message || 'Falha ao enviar teste para o Telegram.' });
  }
});

// Cria somente um incidente de teste identificado no Conecta e envia ao grupo
// o mesmo botão de abertura/análise usado por notificações reais. O chamado só
// é criado quando um aprovador clicar no botão do Telegram.
app.post('/api/internal/telegram/send-test-incident', requireInternalSupportClient, async (_req, res) => {
  if (!TELEGRAM_CHAT_ID) {
    return res.status(503).json({ success: false, message: 'Grupo Telegram não configurado no núcleo do bot.' });
  }
  try {
    const created = await fetch(`${CONECTA_INTERNAL_URL}/api/internal/notifications/test-incident`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Conecta-Internal-Client': 'suporte-ia-chat'
      },
      body: JSON.stringify({ source: 'conecta-bot-8098' }),
      signal: AbortSignal.timeout(15000)
    });
    const payload = await created.json().catch(() => ({}));
    if (!created.ok || !payload?.incident) {
      throw new Error(payload?.message || `Falha ao criar incidente de teste (HTTP ${created.status})`);
    }
    const incident = payload.incident;
    const bridgeReference = crypto
      .createHash('sha256')
      .update(`PRODUÇÃO|${String(incident.fingerprint || '')}`)
      .digest('hex')
      .slice(0, 16);
    if (!incident.botId || !incident.fingerprint) {
      throw new Error('Incidente de teste foi criado sem identificador compatível com a ponte Telegram.');
    }
    const callbackData = `glpi:PRD:${incident.botId}:${bridgeReference}`;
    const result = await telegramApi('sendMessage', {
      chat_id: TELEGRAM_CHAT_ID,
      text: [
        '🧪 INCIDENTE DE TESTE CONTROLADO — CONECTA.BOT :8098',
        '',
        `Operação: ${incident.operation}`,
        `Status HTTP simulado: ${incident.statusCode}`,
        `Referência: ${incident.reference}`,
        '',
        'Clique no botão abaixo para abrir o chamado de teste e iniciar a análise AGY.',
        'Nenhuma correção será aplicada sem as aprovações humanas previstas no fluxo.'
      ].join('\n'),
      reply_markup: {
        inline_keyboard: [[
          { text: '🎫 Abrir chamado + analisar IA', callback_data: callbackData }
        ]]
      }
    });
    return res.json({
      success: true,
      delivered: Boolean(result?.message_id),
      messageId: result?.message_id || null,
      reference: bridgeReference
    });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message || 'Falha ao enviar incidente de teste.' });
  }
});

app.post('/api/internal/telegram/request-correction-approval', requireInternalSupportClient, async (req, res) => {
  const ticketId = String(req.body?.ticketId || '').trim();
  if (!/^\d{3,}$/.test(ticketId)) return res.status(400).json({ success: false, message: 'Número de chamado inválido.' });
  try {
    const sent = await sendTelegramCorrectionApprovalRequest(ticketId, req.body?.summary || 'Simulação concluída em homologação.');
    return res.json({ success: sent, ticketId });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message });
  }
});

app.post('/api/internal/telegram/record-workflow-approval', requireInternalSupportClient, async (req, res) => {
  const ticketId = String(req.body?.ticketId || '').trim();
  const phase = String(req.body?.phase || '').trim();
  if (!/^\d{3,}$/.test(ticketId) || !['simulation', 'correction'].includes(phase)) {
    return res.status(400).json({ success: false, message: 'Dados de etapa inválidos.' });
  }
  try {
    const content = await recordWorkflowApproval(ticketId, phase, Boolean(req.body?.approved), {
      id: req.body?.telegramUserId,
      username: req.body?.telegramUsername
    });
    return res.json({ success: true, ticketId, phase, approved: Boolean(req.body?.approved), content });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message });
  }
});

app.post('/api/internal/telegram/record-approval', requireInternalSupportClient, async (req, res) => {
  const ticketId = String(req.body?.ticketId || '').trim();
  if (!/^\d{3,}$/.test(ticketId)) return res.status(400).json({ success: false, message: 'Número de chamado inválido.' });
  if (TELEGRAM_CHAT_ID && String(req.body?.chatId || '').trim() !== TELEGRAM_CHAT_ID) {
    return res.status(403).json({ success: false, message: 'Grupo Telegram não autorizado.' });
  }
  try {
    const content = await recordTelegramApproval(ticketId, Boolean(req.body?.approved), {
      id: req.body?.telegramUserId,
      username: req.body?.telegramUsername
    });
    return res.json({ success: true, ticketId, approved: Boolean(req.body?.approved), content });
  } catch (error) {
    console.error('[Telegram aprovação] Falha ao registrar decisão:', error.message);
    return res.status(502).json({ success: false, message: error.message });
  }
});

app.post('/api/internal/glpi/start-approved-execution', requireInternalSupportClient, async (req, res) => {
  const ticketId = String(req.body?.ticketId || '').trim();
  if (!/^\d{3,}$/.test(ticketId)) return res.status(400).json({ success: false, message: 'Número de chamado inválido.' });
  try {
    const actor = [req.body?.telegramUsername ? `@${req.body.telegramUsername}` : '', req.body?.telegramUserId ? `Telegram ID ${req.body.telegramUserId}` : ''].filter(Boolean).join(' — ') || 'aprovador já registrado';
    const content = await transitionApprovedTicketToExecution(ticketId, actor, true);
    return res.json({ success: true, ticketId, content });
  } catch (error) {
    console.error('[GLPI IA] Falha ao iniciar execução aprovada:', error.message);
    return res.status(502).json({ success: false, message: error.message });
  }
});

app.post('/api/internal/glpi/record-runbook-execution', requireInternalSupportClient, async (req, res) => {
  const ticketId = String(req.body?.ticketId || '').trim();
  if (!/^\d{3,}$/.test(ticketId)) return res.status(400).json({ success: false, message: 'Número de chamado inválido.' });
  try {
    const phase = String(req.body?.phase || 'production').trim();
    if (!['simulation', 'homologation', 'production'].includes(phase)) {
      return res.status(400).json({ success: false, message: 'Etapa de execução inválida.' });
    }
    const content = await recordRunbookExecution(ticketId, req.body?.result || {}, phase);
    return res.json({ success: true, ticketId, content });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message });
  }
});

app.post('/api/internal/telegram/request-close-approval', requireInternalSupportClient, async (req, res) => {
  const ticketId = String(req.body?.ticketId || '').trim();
  if (!/^\d{3,}$/.test(ticketId)) return res.status(400).json({ success: false, message: 'Número de chamado inválido.' });
  try {
    const sent = await sendTelegramClosureRequest(ticketId, req.body?.summary || 'Execução validada.');
    return res.json({ success: sent });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message });
  }
});

app.post('/api/internal/glpi/resolve-ticket', requireInternalSupportClient, async (req, res) => {
  const ticketId = String(req.body?.ticketId || '').trim();
  if (!/^\d{3,}$/.test(ticketId)) return res.status(400).json({ success: false, message: 'Número de chamado inválido.' });
  try {
    await resolveGlpiTicket(ticketId);
    return res.json({ success: true, ticketId });
  } catch (error) {
    return res.status(502).json({ success: false, message: error.message });
  }
});

app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });
  res.json({ url: `/uploads/${req.file.filename}`, path: req.file.path, name: req.file.originalname, mimeType: req.file.mimetype, size: req.file.size });
});

app.get('/api/intents', (req, res) => {
  res.json([
    { id: 'reset_senha', label: '🔐 Resetar Senha', placeholder: 'quero resetar minha senha', prompt: 'Digite seu CPF para iniciar o reset:' },
    { id: 'consultar_chamado', label: '🎫 Consultar Chamado', placeholder: 'consultar chamado', prompt: 'Digite o número do chamado:' },
    { id: 'abrir_chamado', label: '📝 Abrir Chamado', placeholder: 'abrir chamado', prompt: 'Descreva o problema:' },
    { id: 'abrir_chamado_ia', label: '🤖 Abrir chamado + analisar IA', placeholder: 'abrir chamado e iniciar análise com IA', prompt: 'Informe o título do chamado:' },
    { id: 'humano', label: '👤 Falar com Humano', placeholder: 'quero falar com um atendente', prompt: 'Transferindo para atendente...' },
    { id: 'consultar_ramais', label: '📞 Lista de Ramais', placeholder: 'qual o ramal do TI?', prompt: 'Buscando ramais...' },
    { id: 'geral', label: '💬 Dúvida Geral', placeholder: 'como conectar na rede VPN?', prompt: 'Digite sua dúvida:' }
  ]);
});

app.get('*', (req, res) => {
  res.set('Cache-Control', 'no-store, must-revalidate');
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`André - Suporte IA rodando em http://0.0.0.0:${PORT}`);
  pollTelegramApprovals().catch(error => console.error('[Telegram aprovação] Falha ao iniciar polling:', error.message));
});
