import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export interface PanelEnvConfig {
  nodeEnv: string;
  botPort: number;
  contextRoot: string;
  sqlitePath: string;
  botInternalTokenConfigured: boolean;
  botInternalToken: string;
  currentBotUrl: string;
  currentBotApiTokenConfigured: boolean;
  currentBotApiToken: string;
  currentBotTimeoutMs: number;
  conectaProdUrl: string;
  conectaHmlUrl: string;
  timezone: string;
}

export function getEnvConfig(): PanelEnvConfig {
  const cwd = process.cwd();
  const rawContextRoot = process.env.CONTEXT_ROOT || path.resolve(cwd, 'context_conecta');
  const resolvedContextRoot = rawContextRoot === '/app/context_conecta' && cwd !== '/app'
    ? path.resolve(cwd, 'context_conecta')
    : path.resolve(cwd, rawContextRoot);

  const rawSqlitePath = process.env.SQLITE_PATH || path.resolve(cwd, 'data/conecta-bot.db');
  const resolvedSqlitePath = rawSqlitePath.startsWith('/app/data') && cwd !== '/app'
    ? path.resolve(cwd, 'data/conecta-bot.db')
    : path.resolve(cwd, rawSqlitePath);

  const botInternalToken = process.env.BOT_INTERNAL_TOKEN || '';
  const currentBotApiToken = process.env.CURRENT_BOT_API_TOKEN || '';

  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    botPort: Number(process.env.BOT_PORT || 8098),
    contextRoot: resolvedContextRoot,
    sqlitePath: resolvedSqlitePath,
    botInternalTokenConfigured: Boolean(botInternalToken && botInternalToken.trim().length > 0),
    botInternalToken,
    currentBotUrl: process.env.CURRENT_BOT_URL || 'http://192.168.4.20:8099',
    currentBotApiTokenConfigured: Boolean(currentBotApiToken && currentBotApiToken.trim().length > 0),
    currentBotApiToken,
    currentBotTimeoutMs: Number(process.env.CURRENT_BOT_TIMEOUT_MS || 20000),
    conectaProdUrl: process.env.CONNECTA_PROD_URL || 'http://192.168.4.20:3001',
    conectaHmlUrl: process.env.CONNECTA_HML_URL || 'http://192.168.4.20:3006',
    timezone: process.env.TZ || 'America/Sao_Paulo',
  };
}
