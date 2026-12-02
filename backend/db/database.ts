import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { getEnvConfig } from '../config/env.ts';

const require = createRequire(import.meta.url);

export interface BotRefRow {
  ref_id: string;
  entity_type: 'incident' | 'approval' | 'ticket' | 'action';
  external_id: string;
  last_request_id: string;
  last_synced_at: string;
}

export interface UiPreferenceRow {
  key: string;
  value: string;
  updated_at: string;
}

export interface ContextFileRow {
  id: string;
  path: string;
  title: string;
  summary: string;
  updatedAt: string;
  checksum: string;
  tags: string[];
}

export interface ServiceRegistryRow {
  id: string;
  name: string;
  environment: string;
  url: string;
  last_status: string;
  latency_ms: number;
  version: string;
  checked_at: string;
}

export interface AuditViewCacheRow {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  environment: string;
  target_ref: string;
  result: string;
  request_id: string;
  source: string;
  checksum: string;
}

interface LocalStorePayload {
  bot_refs: BotRefRow[];
  ui_preferences: UiPreferenceRow[];
  context_files: ContextFileRow[];
  service_registry: ServiceRegistryRow[];
  audit_view_cache: AuditViewCacheRow[];
}

class LocalPanelDatabase {
  private sqliteDb: any = null;
  private engineName: 'node:sqlite (SQLite3)' | 'sqlite-compatible-local-store' = 'sqlite-compatible-local-store';
  private dbFilePath: string;
  private jsonMirrorPath: string;
  private memoryStore: LocalStorePayload = {
    bot_refs: [],
    ui_preferences: [
      { key: 'theme', value: 'dark', updated_at: new Date().toISOString() },
      { key: 'default_environment', value: 'ALL', updated_at: new Date().toISOString() },
      { key: 'operation_mode', value: 'HYBRID_SIMULATOR', updated_at: new Date().toISOString() },
    ],
    context_files: [],
    service_registry: [],
    audit_view_cache: [],
  };

  constructor() {
    const env = getEnvConfig();
    this.dbFilePath = env.sqlitePath;
    const dataDir = path.dirname(this.dbFilePath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.jsonMirrorPath = path.join(dataDir, 'conecta-bot-cache.json');
    this.initEngine();
  }

  private initEngine() {
    try {
      const sqliteModule = require('node:sqlite');
      if (sqliteModule && sqliteModule.DatabaseSync) {
        this.sqliteDb = new sqliteModule.DatabaseSync(this.dbFilePath);
        this.engineName = 'node:sqlite (SQLite3)';
        this.sqliteDb.exec(`
          CREATE TABLE IF NOT EXISTS bot_refs (
            ref_id TEXT PRIMARY KEY,
            entity_type TEXT NOT NULL,
            external_id TEXT NOT NULL,
            last_request_id TEXT NOT NULL,
            last_synced_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS ui_preferences (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS context_files (
            id TEXT PRIMARY KEY,
            path TEXT NOT NULL,
            title TEXT NOT NULL,
            summary TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            checksum TEXT NOT NULL,
            tags TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS service_registry (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            environment TEXT NOT NULL,
            url TEXT NOT NULL,
            last_status TEXT NOT NULL,
            latency_ms INTEGER NOT NULL,
            version TEXT NOT NULL,
            checked_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS audit_view_cache (
            id TEXT PRIMARY KEY,
            timestamp TEXT NOT NULL,
            actor TEXT NOT NULL,
            action TEXT NOT NULL,
            environment TEXT NOT NULL,
            target_ref TEXT NOT NULL,
            result TEXT NOT NULL,
            request_id TEXT NOT NULL,
            source TEXT NOT NULL,
            checksum TEXT NOT NULL
          );
        `);
      }
    } catch {
      // Fallback to deterministic JSON persistence in /data if node:sqlite is not enabled
      this.sqliteDb = null;
      this.engineName = 'sqlite-compatible-local-store';
    }

    if (fs.existsSync(this.jsonMirrorPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.jsonMirrorPath, 'utf-8'));
        this.memoryStore = { ...this.memoryStore, ...parsed };
      } catch {
        // Ignore corrupted cache file
      }
    } else {
      this.persistMirror();
    }
  }

  private persistMirror() {
    try {
      fs.writeFileSync(this.jsonMirrorPath, JSON.stringify(this.memoryStore, null, 2), 'utf-8');
    } catch {
      // Ignore write error in read-only environments
    }
  }

  public getDatabaseStatus() {
    return {
      sqlitePath: this.dbFilePath,
      engine: this.engineName,
      tables: ['bot_refs', 'ui_preferences', 'context_files', 'service_registry', 'audit_view_cache'],
      counts: {
        bot_refs: this.memoryStore.bot_refs.length,
        ui_preferences: this.memoryStore.ui_preferences.length,
        context_files: this.memoryStore.context_files.length,
        service_registry: this.memoryStore.service_registry.length,
        audit_view_cache: this.memoryStore.audit_view_cache.length,
      },
    };
  }

  public upsertContextFiles(files: ContextFileRow[]) {
    this.memoryStore.context_files = files;
    if (this.sqliteDb) {
      try {
        const stmt = this.sqliteDb.prepare(`
          INSERT OR REPLACE INTO context_files (id, path, title, summary, updated_at, checksum, tags)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        for (const f of files) {
          stmt.run(f.id, f.path, f.title, f.summary, f.updatedAt, f.checksum, JSON.stringify(f.tags));
        }
      } catch {
        // Ignore SQLite sync warning
      }
    }
    this.persistMirror();
  }

  public getContextFiles(): ContextFileRow[] {
    return this.memoryStore.context_files;
  }

  public upsertBotRef(row: BotRefRow) {
    const idx = this.memoryStore.bot_refs.findIndex((r) => r.ref_id === row.ref_id);
    if (idx >= 0) {
      this.memoryStore.bot_refs[idx] = row;
    } else {
      this.memoryStore.bot_refs.unshift(row);
    }
    if (this.sqliteDb) {
      try {
        const stmt = this.sqliteDb.prepare(`
          INSERT OR REPLACE INTO bot_refs (ref_id, entity_type, external_id, last_request_id, last_synced_at)
          VALUES (?, ?, ?, ?, ?)
        `);
        stmt.run(row.ref_id, row.entity_type, row.external_id, row.last_request_id, row.last_synced_at);
      } catch {
        // Ignore
      }
    }
    this.persistMirror();
  }

  public getBotRefs(): BotRefRow[] {
    return this.memoryStore.bot_refs;
  }

  public upsertServiceRegistry(services: ServiceRegistryRow[]) {
    this.memoryStore.service_registry = services;
    if (this.sqliteDb) {
      try {
        const stmt = this.sqliteDb.prepare(`
          INSERT OR REPLACE INTO service_registry (id, name, environment, url, last_status, latency_ms, version, checked_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const s of services) {
          stmt.run(s.id, s.name, s.environment, s.url, s.last_status, s.latency_ms, s.version, s.checked_at);
        }
      } catch {
        // Ignore
      }
    }
    this.persistMirror();
  }

  public getServiceRegistry(): ServiceRegistryRow[] {
    return this.memoryStore.service_registry;
  }

  public upsertAuditCache(entries: AuditViewCacheRow[]) {
    this.memoryStore.audit_view_cache = entries.slice(0, 100);
    if (this.sqliteDb) {
      try {
        const stmt = this.sqliteDb.prepare(`
          INSERT OR REPLACE INTO audit_view_cache (id, timestamp, actor, action, environment, target_ref, result, request_id, source, checksum)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const a of this.memoryStore.audit_view_cache) {
          stmt.run(a.id, a.timestamp, a.actor, a.action, a.environment, a.target_ref, a.result, a.request_id, a.source, a.checksum);
        }
      } catch {
        // Ignore
      }
    }
    this.persistMirror();
  }

  public prependAuditCache(entry: AuditViewCacheRow) {
    this.memoryStore.audit_view_cache = [
      entry,
      ...this.memoryStore.audit_view_cache.filter((e) => e.id !== entry.id),
    ].slice(0, 100);
    this.upsertAuditCache(this.memoryStore.audit_view_cache);
  }

  public getAuditCache(): AuditViewCacheRow[] {
    return this.memoryStore.audit_view_cache;
  }

  public getPreferences(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const pref of this.memoryStore.ui_preferences) {
      result[pref.key] = pref.value;
    }
    return result;
  }

  public setPreference(key: string, value: string) {
    const updated_at = new Date().toISOString();
    const idx = this.memoryStore.ui_preferences.findIndex((p) => p.key === key);
    if (idx >= 0) {
      this.memoryStore.ui_preferences[idx] = { key, value, updated_at };
    } else {
      this.memoryStore.ui_preferences.push({ key, value, updated_at });
    }
    if (this.sqliteDb) {
      try {
        const stmt = this.sqliteDb.prepare(`
          INSERT OR REPLACE INTO ui_preferences (key, value, updated_at)
          VALUES (?, ?, ?)
        `);
        stmt.run(key, value, updated_at);
      } catch {
        // Ignore
      }
    }
    this.persistMirror();
    return this.getPreferences();
  }
}

export const panelDb = new LocalPanelDatabase();
