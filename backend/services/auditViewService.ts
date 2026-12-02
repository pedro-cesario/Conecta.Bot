import { currentBotClient } from './currentBotClient.ts';
import { panelDb } from '../db/database.ts';

export async function getAuditView() {
  const envelope = await currentBotClient.getAuditTimeline();
  return {
    ...envelope,
    localCacheSummary: {
      cachedEntriesCount: panelDb.getAuditCache().length,
      storageEngine: panelDb.getDatabaseStatus().engine,
    },
  };
}
