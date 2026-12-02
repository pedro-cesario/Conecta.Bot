import { currentBotClient } from './currentBotClient.ts';

export async function listIncidentsView() {
  return currentBotClient.getIncidents();
}

export async function getIncidentDetailView(id: string) {
  return currentBotClient.getIncidentById(id);
}

export async function triggerIncidentAnalysisView(
  id: string,
  options: { operator?: string; forceRefresh?: boolean; idempotencyKey?: string; token?: string }
) {
  return currentBotClient.analyzeIncident(id, options);
}

export async function triggerIncidentSimulationView(
  id: string,
  options: { operator?: string; targetEnvironment?: string; idempotencyKey?: string; token?: string }
) {
  return currentBotClient.simulateIncident(id, options);
}
