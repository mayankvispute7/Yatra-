import { RADAR_DEFAULTS } from '../constants/index.js';
import type {
  LocationFix,
  ParticipantConnectionStatus,
  RadarAlert,
  RadarResolutionReason,
} from '../types/index.js';
import { effectiveDistanceMeters } from './index.js';

export interface RadarConfig {
  thresholdMeters: number;
  recoveryFactor: number;
  raiseDwellMs: number;
  clearDwellMs: number;
  minQualifyingFixes: number;
  maxAccuracyMeters: number;
  maxFixAgeMs: number;
  mainGroupStabilityMs: number;
}

export const DEFAULT_RADAR_CONFIG: RadarConfig = {
  thresholdMeters: RADAR_DEFAULTS.thresholdMeters,
  recoveryFactor: RADAR_DEFAULTS.recoveryFactor,
  raiseDwellMs: RADAR_DEFAULTS.raiseDwellMs,
  clearDwellMs: RADAR_DEFAULTS.clearDwellMs,
  minQualifyingFixes: RADAR_DEFAULTS.minQualifyingFixes,
  maxAccuracyMeters: RADAR_DEFAULTS.maxAccuracyMeters,
  maxFixAgeMs: RADAR_DEFAULTS.maxFixAgeMs,
  mainGroupStabilityMs: RADAR_DEFAULTS.mainGroupStabilityMs,
};

export interface RadarParticipantInput {
  id: string;
  displayName: string;
  isHost: boolean;
  joinedAt: number;
  connectionStatus: ParticipantConnectionStatus;
  sharingConsent: boolean;
  qualifyingFixesCount: number;
  location: LocationFix | null;
  removedOrLeftReason?: 'STOPPED_SHARING' | 'LEFT_ROOM' | 'REMOVED';
}

export interface RadarEngineState {
  mainGroupIds: string[];
  candidateMainGroupIds: string[] | null;
  candidateMainGroupSince: number | null;
  separationDwellSince: Record<string, number>;
  recoveryDwellSince: Record<string, number>;
  alerts: Record<string, RadarAlert>;
  nextAlertSeq: number;
}

export function createInitialRadarState(): RadarEngineState {
  return {
    mainGroupIds: [],
    candidateMainGroupIds: null,
    candidateMainGroupSince: null,
    separationDwellSince: {},
    recoveryDwellSince: {},
    alerts: {},
    nextAlertSeq: 1,
  };
}

export interface RadarEvaluationResult {
  state: RadarEngineState;
  mainGroupParticipantIds: string[];
  eligibleParticipantIds: string[];
  clusters: string[][];
  raisedAlerts: RadarAlert[];
  recoveredAlerts: RadarAlert[];
  updatedAlerts: RadarAlert[];
  allAlerts: RadarAlert[];
}

function isEligibleForRadar(
  p: RadarParticipantInput,
  now: number,
  config: RadarConfig,
): boolean {
  if (p.removedOrLeftReason) return false;
  if (!p.sharingConsent) return false;
  if (p.connectionStatus !== 'CONNECTED') return false;
  if (!p.location) return false;
  if (p.qualifyingFixesCount < config.minQualifyingFixes) return false;
  if (p.location.accuracy > config.maxAccuracyMeters) return false;
  if (now - p.location.receivedAt > config.maxFixAgeMs) return false;
  return true;
}

function buildConnectedComponents(
  eligible: RadarParticipantInput[],
  thresholdMeters: number,
): RadarParticipantInput[][] {
  const n = eligible.length;
  if (n === 0) return [];

  const adj: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    const a = eligible[i]!;
    const locA = a.location!;
    for (let j = i + 1; j < n; j++) {
      const b = eligible[j]!;
      const locB = b.location!;
      const eff = effectiveDistanceMeters(
        locA.lat,
        locA.lng,
        locA.accuracy,
        locB.lat,
        locB.lng,
        locB.accuracy,
      );
      if (eff <= thresholdMeters) {
        adj[i]!.push(j);
        adj[j]!.push(i);
      }
    }
  }

  const visited = new Array<boolean>(n).fill(false);
  const components: RadarParticipantInput[][] = [];

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    const queue = [i];
    visited[i] = true;
    const comp: RadarParticipantInput[] = [];
    while (queue.length > 0) {
      const idx = queue.shift()!;
      comp.push(eligible[idx]!);
      for (const next of adj[idx]!) {
        if (!visited[next]) {
          visited[next] = true;
          queue.push(next);
        }
      }
    }
    components.push(comp);
  }

  // Deterministic ordering: largest size, then contains host, then earliest joinedAt, then id
  components.sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    const aHasHost = a.some((p) => p.isHost) ? 1 : 0;
    const bHasHost = b.some((p) => p.isHost) ? 1 : 0;
    if (bHasHost !== aHasHost) return bHasHost - aHasHost;
    const aMinJoined = Math.min(...a.map((p) => p.joinedAt));
    const bMinJoined = Math.min(...b.map((p) => p.joinedAt));
    if (aMinJoined !== bMinJoined) return aMinJoined - bMinJoined;
    const aMinId = [...a].sort((x, y) => x.id.localeCompare(y.id))[0]!.id;
    const bMinId = [...b].sort((x, y) => x.id.localeCompare(y.id))[0]!.id;
    return aMinId.localeCompare(bMinId);
  });

  return components;
}

function arraysEqualAsSets(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((id) => setA.has(id));
}

function selectStableMainGroup(
  components: RadarParticipantInput[][],
  prevState: RadarEngineState,
  now: number,
  stabilityMs: number,
): {
  mainGroup: RadarParticipantInput[];
  mainGroupIds: string[];
  candidateMainGroupIds: string[] | null;
  candidateMainGroupSince: number | null;
} {
  if (components.length === 0) {
    return {
      mainGroup: [],
      mainGroupIds: [],
      candidateMainGroupIds: null,
      candidateMainGroupSince: null,
    };
  }

  const proposed = components[0]!;
  const proposedIds = proposed.map((p) => p.id).sort();

  if (prevState.mainGroupIds.length === 0) {
    return {
      mainGroup: proposed,
      mainGroupIds: proposedIds,
      candidateMainGroupIds: null,
      candidateMainGroupSince: null,
    };
  }

  const prevSet = new Set(prevState.mainGroupIds);
  // Check if a currently active component still overlaps with the previous main group
  const continuingComponent = components.find((c) => c.some((p) => prevSet.has(p.id)));
  const proposedOverlapsPrev = proposed.some((p) => prevSet.has(p.id));

  // If proposed overlaps previous main group or no previous member remains in any component, accept immediately
  if (proposedOverlapsPrev || !continuingComponent) {
    return {
      mainGroup: proposed,
      mainGroupIds: proposedIds,
      candidateMainGroupIds: null,
      candidateMainGroupSince: null,
    };
  }

  // Otherwise, proposed is a disjoint cluster competing to become the new main group.
  // Apply the stability window before switching so brief swaps don't oscillate alerts.
  if (
    prevState.candidateMainGroupIds &&
    arraysEqualAsSets(prevState.candidateMainGroupIds, proposedIds) &&
    prevState.candidateMainGroupSince !== null
  ) {
    if (now - prevState.candidateMainGroupSince >= stabilityMs) {
      return {
        mainGroup: proposed,
        mainGroupIds: proposedIds,
        candidateMainGroupIds: null,
        candidateMainGroupSince: null,
      };
    }
    return {
      mainGroup: continuingComponent,
      mainGroupIds: continuingComponent.map((p) => p.id).sort(),
      candidateMainGroupIds: prevState.candidateMainGroupIds,
      candidateMainGroupSince: prevState.candidateMainGroupSince,
    };
  }

  return {
    mainGroup: continuingComponent,
    mainGroupIds: continuingComponent.map((p) => p.id).sort(),
    candidateMainGroupIds: proposedIds,
    candidateMainGroupSince: now,
  };
}

/**
 * Pure deterministic Radar evaluation step.
 * Evaluates connected components, main group stability, separation dwell,
 * recovery hysteresis/dwell, and explicit unavailability transitions.
 */
export function evaluateRadarStep(
  participants: readonly RadarParticipantInput[],
  prevState: RadarEngineState,
  now: number,
  config: RadarConfig = DEFAULT_RADAR_CONFIG,
): RadarEvaluationResult {
  const nextState: RadarEngineState = {
    mainGroupIds: [...prevState.mainGroupIds],
    candidateMainGroupIds: prevState.candidateMainGroupIds
      ? [...prevState.candidateMainGroupIds]
      : null,
    candidateMainGroupSince: prevState.candidateMainGroupSince,
    separationDwellSince: { ...prevState.separationDwellSince },
    recoveryDwellSince: { ...prevState.recoveryDwellSince },
    alerts: Object.fromEntries(
      Object.entries(prevState.alerts).map(([k, v]) => [k, { ...v }]),
    ),
    nextAlertSeq: prevState.nextAlertSeq,
  };

  const participantMap = new Map(participants.map((p) => [p.id, p]));
  const eligible = participants.filter((p) => isEligibleForRadar(p, now, config));
  const eligibleIds = eligible.map((p) => p.id);

  const components = buildConnectedComponents(eligible, config.thresholdMeters);
  const {
    mainGroup,
    mainGroupIds,
    candidateMainGroupIds,
    candidateMainGroupSince,
  } = selectStableMainGroup(components, nextState, now, config.mainGroupStabilityMs);

  nextState.mainGroupIds = mainGroupIds;
  nextState.candidateMainGroupIds = candidateMainGroupIds;
  nextState.candidateMainGroupSince = candidateMainGroupSince;

  const mainGroupSet = new Set(mainGroupIds);
  const raisedAlerts: RadarAlert[] = [];
  const recoveredAlerts: RadarAlert[] = [];
  const updatedAlerts: RadarAlert[] = [];

  // Map each eligible participant to their cluster ID
  const clusterIdByParticipant = new Map<string, string>();
  components.forEach((comp, idx) => {
    const cid = `cluster-${idx + 1}`;
    for (const p of comp) {
      clusterIdByParticipant.set(p.id, cid);
    }
  });

  // 1. Handle participants who left, stopped sharing, or became ineligible
  for (const [participantId, alert] of Object.entries(nextState.alerts)) {
    if (alert.status === 'RESOLVED') continue;

    const p = participantMap.get(participantId);
    const explicitCloseReason: RadarResolutionReason | null =
      !p
        ? 'LEFT_ROOM'
        : p.removedOrLeftReason === 'STOPPED_SHARING'
          ? 'STOPPED_SHARING'
          : p.removedOrLeftReason === 'REMOVED'
            ? 'REMOVED'
            : p.removedOrLeftReason === 'LEFT_ROOM'
              ? 'LEFT_ROOM'
              : !p.sharingConsent
                ? 'STOPPED_SHARING'
                : null;

    if (explicitCloseReason) {
      delete nextState.separationDwellSince[participantId];
      delete nextState.recoveryDwellSince[participantId];
      if (alert.status === 'PENDING') {
        delete nextState.alerts[participantId];
      } else {
        alert.status = 'RESOLVED';
        alert.resolutionReason = explicitCloseReason;
        alert.resolvedAt = now;
        alert.updatedAt = now;
        updatedAlerts.push({ ...alert });
      }
      continue;
    }

    // Participant is still in room and sharing, check if they became ineligible (stale/inaccurate/disconnected)
    const isNowEligible = p !== undefined && isEligibleForRadar(p, now, config);
    if (!isNowEligible) {
      delete nextState.recoveryDwellSince[participantId];
      if (alert.status === 'PENDING') {
        delete nextState.separationDwellSince[participantId];
        delete nextState.alerts[participantId];
      } else if (alert.status !== 'UNAVAILABLE') {
        alert.status = 'UNAVAILABLE';
        alert.updatedAt = now;
        updatedAlerts.push({ ...alert });
      }
    }
  }

  // Clean up dwell timers for ineligible participants
  for (const pid of Object.keys(nextState.separationDwellSince)) {
    const p = participantMap.get(pid);
    if (!p || !isEligibleForRadar(p, now, config)) {
      delete nextState.separationDwellSince[pid];
    }
  }

  // 2. If fewer than 2 eligible participants, no separation can be evaluated
  // (existing active alerts stay in their current or UNAVAILABLE state unless participant returned? Wait: with <2 eligible, there is no group to separate from, keep existing ACTIVE alerts as UNAVAILABLE if only 1 eligible remains, or wait until 2+ eligible).
  if (eligible.length >= 2 && mainGroup.length > 0) {
    const recoveryRadius = config.thresholdMeters * config.recoveryFactor;

    for (const p of eligible) {
      const locP = p.location!;
      const existing = nextState.alerts[p.id];

      // Minimum effective distance from p to any member of the main group
      let minEffDist = Infinity;
      for (const m of mainGroup) {
        if (m.id === p.id) {
          minEffDist = 0;
          break;
        }
        const locM = m.location!;
        const eff = effectiveDistanceMeters(
          locP.lat,
          locP.lng,
          locP.accuracy,
          locM.lat,
          locM.lng,
          locM.accuracy,
        );
        if (eff < minEffDist) minEffDist = eff;
      }

      const inMainGroup = mainGroupSet.has(p.id);

      if (!inMainGroup) {
        // Separated from main group
        delete nextState.recoveryDwellSince[p.id];
        const clusterId = clusterIdByParticipant.get(p.id) ?? 'cluster-solo';

        if (!existing || existing.status === 'RESOLVED') {
          if (nextState.separationDwellSince[p.id] === undefined) {
            nextState.separationDwellSince[p.id] = now;
          }
          const dwellElapsed = now - nextState.separationDwellSince[p.id]!;
          const alertId = `alert-${nextState.nextAlertSeq}`;

          if (dwellElapsed >= config.raiseDwellMs) {
            nextState.nextAlertSeq++;
            const newAlert: RadarAlert = {
              id: alertId,
              participantId: p.id,
              participantName: p.displayName,
              clusterId,
              status: 'ACTIVE',
              distanceFromMainGroupMeters: Math.round(minEffDist),
              reason: null,
              acknowledgedAt: null,
              acknowledgedBy: null,
              raisedAt: now,
              updatedAt: now,
              resolvedAt: null,
              resolutionReason: null,
            };
            nextState.alerts[p.id] = newAlert;
            raisedAlerts.push({ ...newAlert });
          } else {
            const pendingAlert: RadarAlert = {
              id: alertId,
              participantId: p.id,
              participantName: p.displayName,
              clusterId,
              status: 'PENDING',
              distanceFromMainGroupMeters: Math.round(minEffDist),
              reason: null,
              acknowledgedAt: null,
              acknowledgedBy: null,
              raisedAt: now,
              updatedAt: now,
              resolvedAt: null,
              resolutionReason: null,
            };
            nextState.alerts[p.id] = pendingAlert;
          }
        } else if (existing.status === 'PENDING') {
          existing.distanceFromMainGroupMeters = Math.round(minEffDist);
          existing.clusterId = clusterId;
          existing.updatedAt = now;
          const dwellSince = nextState.separationDwellSince[p.id] ?? existing.raisedAt;
          if (now - dwellSince >= config.raiseDwellMs) {
            nextState.nextAlertSeq++;
            existing.status = 'ACTIVE';
            existing.raisedAt = now;
            raisedAlerts.push({ ...existing });
          }
        } else {
          // Was ACTIVE, ACKNOWLEDGED, RECOVERING, or UNAVAILABLE -> still separated
          const prevStatus = existing.status;
          existing.distanceFromMainGroupMeters = Math.round(minEffDist);
          existing.clusterId = clusterId;
          existing.participantName = p.displayName;
          existing.updatedAt = now;

          if (prevStatus === 'UNAVAILABLE' || prevStatus === 'RECOVERING') {
            existing.status = existing.acknowledgedAt ? 'ACKNOWLEDGED' : 'ACTIVE';
            updatedAlerts.push({ ...existing });
          }
        }
      } else {
        // Inside main group — check hysteresis recovery
        delete nextState.separationDwellSince[p.id];

        if (existing && existing.status !== 'RESOLVED') {
          if (existing.status === 'PENDING') {
            delete nextState.alerts[p.id];
            continue;
          }

          // Compute distance to closest OTHER member in main group to verify recovery hysteresis
          let minOtherDist = minEffDist;
          if (mainGroup.length > 1) {
            minOtherDist = Infinity;
            for (const m of mainGroup) {
              if (m.id === p.id) continue;
              const locM = m.location!;
              const eff = effectiveDistanceMeters(
                locP.lat,
                locP.lng,
                locP.accuracy,
                locM.lat,
                locM.lng,
                locM.accuracy,
              );
              if (eff < minOtherDist) minOtherDist = eff;
            }
          }

          if (minOtherDist <= recoveryRadius) {
            if (nextState.recoveryDwellSince[p.id] === undefined) {
              nextState.recoveryDwellSince[p.id] = now;
            }
            const recoveryElapsed = now - nextState.recoveryDwellSince[p.id]!;
            existing.distanceFromMainGroupMeters = Math.round(minOtherDist);
            existing.updatedAt = now;

            if (recoveryElapsed >= config.clearDwellMs) {
              existing.status = 'RESOLVED';
              existing.resolutionReason = 'RETURNED';
              existing.resolvedAt = now;
              delete nextState.recoveryDwellSince[p.id];
              recoveredAlerts.push({ ...existing });
            } else if (existing.status !== 'RECOVERING') {
              existing.status = 'RECOVERING';
              updatedAlerts.push({ ...existing });
            }
          } else {
            // Within main group via threshold (between recoveryRadius and threshold) — not yet in recovery zone
            delete nextState.recoveryDwellSince[p.id];
            if (existing.status === 'UNAVAILABLE' || existing.status === 'RECOVERING') {
              existing.status = existing.acknowledgedAt ? 'ACKNOWLEDGED' : 'ACTIVE';
              existing.updatedAt = now;
              updatedAlerts.push({ ...existing });
            }
          }
        }
      }
    }
  }

  const allAlerts = Object.values(nextState.alerts)
    .filter((a) => a.status !== 'PENDING')
    .sort((a, b) => b.updatedAt - a.updatedAt);

  return {
    state: nextState,
    mainGroupParticipantIds: mainGroupIds,
    eligibleParticipantIds: eligibleIds,
    clusters: components.map((c) => c.map((p) => p.id)),
    raisedAlerts,
    recoveredAlerts,
    updatedAlerts,
    allAlerts,
  };
}
