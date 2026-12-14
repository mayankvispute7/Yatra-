import { describe, expect, it } from 'vitest';
import {
  createInitialRadarState,
  DEFAULT_RADAR_CONFIG,
  evaluateRadarStep,
  type RadarConfig,
  type RadarParticipantInput,
} from './radar.js';

const BASE_LAT = 12.9716;
const BASE_LNG = 77.5946;
// ~111.19 m per 0.001 deg latitude -> 0.055 deg is ~6.1 km (> 5 km threshold)
const FAR_LAT = BASE_LAT + 0.055;
// ~4.1 km (< 0.9 * 5000 = 4500 m recovery radius)
const RECOVERED_LAT = BASE_LAT + 0.036;
// ~4.7 km (between 4500 m recovery radius and 5000 m threshold -> hysteresis zone)
const HYSTERESIS_LAT = BASE_LAT + 0.0425;

function mkParticipant(
  id: string,
  opts: Partial<RadarParticipantInput> = {},
): RadarParticipantInput {
  return {
    id,
    displayName: id,
    isHost: false,
    joinedAt: 1000,
    connectionStatus: 'CONNECTED',
    sharingConsent: true,
    qualifyingFixesCount: 3,
    location: {
      lat: BASE_LAT,
      lng: BASE_LNG,
      accuracy: 20,
      clientTimestamp: 10_000,
      receivedAt: 10_000,
    },
    ...opts,
  };
}

const TEST_CFG: RadarConfig = {
  ...DEFAULT_RADAR_CONFIG,
  thresholdMeters: 5000,
  recoveryFactor: 0.9,
  raiseDwellMs: 60_000,
  clearDwellMs: 30_000,
  mainGroupStabilityMs: 15_000,
};

describe('YATRA Radar separation engine', () => {
  it('raises alert only after separation dwell and resolves after hysteresis + recovery dwell', () => {
    let state = createInitialRadarState();
    const p1 = mkParticipant('p1', { isHost: true });
    const p2 = mkParticipant('p2');
    const p3 = mkParticipant('p3', {
      location: { lat: FAR_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 10_000, receivedAt: 10_000 },
    });

    // t = 10s: p3 is separated, enters PENDING (no active alert yet)
    let res = evaluateRadarStep([p1, p2, p3], state, 10_000, TEST_CFG);
    state = res.state;
    expect(res.raisedAlerts).toHaveLength(0);
    expect(res.allAlerts).toHaveLength(0);
    expect(state.alerts['p3']?.status).toBe('PENDING');

    // t = 55s (45s elapsed < 60s dwell): still PENDING
    res = evaluateRadarStep(
      [
        mkParticipant('p1', { isHost: true, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 55_000, receivedAt: 55_000 } }),
        mkParticipant('p2', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 55_000, receivedAt: 55_000 } }),
        mkParticipant('p3', { location: { lat: FAR_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 55_000, receivedAt: 55_000 } }),
      ],
      state,
      55_000,
      TEST_CFG,
    );
    state = res.state;
    expect(res.raisedAlerts).toHaveLength(0);

    // t = 70s (60s elapsed): ACTIVE alert raised
    res = evaluateRadarStep(
      [
        mkParticipant('p1', { isHost: true, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 70_000, receivedAt: 70_000 } }),
        mkParticipant('p2', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 70_000, receivedAt: 70_000 } }),
        mkParticipant('p3', { location: { lat: FAR_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 70_000, receivedAt: 70_000 } }),
      ],
      state,
      70_000,
      TEST_CFG,
    );
    state = res.state;
    expect(res.raisedAlerts).toHaveLength(1);
    expect(res.raisedAlerts[0]?.status).toBe('ACTIVE');

    // t = 80s: p3 moves into hysteresis band (4.7 km -> in main group by threshold, but > 4.5 km recovery radius)
    // Should NOT start recovering yet!
    res = evaluateRadarStep(
      [
        mkParticipant('p1', { isHost: true, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 80_000, receivedAt: 80_000 } }),
        mkParticipant('p2', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 80_000, receivedAt: 80_000 } }),
        mkParticipant('p3', { location: { lat: HYSTERESIS_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 80_000, receivedAt: 80_000 } }),
      ],
      state,
      80_000,
      TEST_CFG,
    );
    state = res.state;
    expect(state.alerts['p3']?.status).toBe('ACTIVE');

    // t = 90s: p3 moves inside 4.5 km recovery radius -> RECOVERING
    res = evaluateRadarStep(
      [
        mkParticipant('p1', { isHost: true, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 90_000, receivedAt: 90_000 } }),
        mkParticipant('p2', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 90_000, receivedAt: 90_000 } }),
        mkParticipant('p3', { location: { lat: RECOVERED_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 90_000, receivedAt: 90_000 } }),
      ],
      state,
      90_000,
      TEST_CFG,
    );
    state = res.state;
    expect(state.alerts['p3']?.status).toBe('RECOVERING');

    // t = 120s (30s recovery dwell): RESOLVED (RETURNED)
    res = evaluateRadarStep(
      [
        mkParticipant('p1', { isHost: true, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 120_000, receivedAt: 120_000 } }),
        mkParticipant('p2', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 120_000, receivedAt: 120_000 } }),
        mkParticipant('p3', { location: { lat: RECOVERED_LAT, lng: BASE_LNG, accuracy: 20, clientTimestamp: 120_000, receivedAt: 120_000 } }),
      ],
      state,
      120_000,
      TEST_CFG,
    );
    expect(res.recoveredAlerts).toHaveLength(1);
    expect(res.recoveredAlerts[0]?.resolutionReason).toBe('RETURNED');
  });

  it('detects when the host becomes separated from a larger group', () => {
    let state = createInitialRadarState();
    const list = (t: number) => [
      mkParticipant('host', { isHost: true, location: { lat: FAR_LAT, lng: BASE_LNG, accuracy: 15, clientTimestamp: t, receivedAt: t } }),
      mkParticipant('a', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 15, clientTimestamp: t, receivedAt: t } }),
      mkParticipant('b', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 15, clientTimestamp: t, receivedAt: t } }),
    ];

    state = evaluateRadarStep(list(10_000), state, 10_000, TEST_CFG).state;
    const res = evaluateRadarStep(list(70_000), state, 70_000, TEST_CFG);
    expect(res.mainGroupParticipantIds).toEqual(['a', 'b']);
    expect(res.raisedAlerts).toHaveLength(1);
    expect(res.raisedAlerts[0]?.participantId).toBe('host');
  });

  it('handles multiple separated clusters and several participants separating together', () => {
    let state = createInitialRadarState();
    const list = (t: number) => [
      mkParticipant('m1', { isHost: true, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
      mkParticipant('m2', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
      mkParticipant('m3', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
      // Cluster 2 (2 people together 6 km north)
      mkParticipant('c2a', { location: { lat: FAR_LAT, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
      mkParticipant('c2b', { location: { lat: FAR_LAT + 0.001, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
      // Cluster 3 (solo 7 km south)
      mkParticipant('c3', { location: { lat: BASE_LAT - 0.065, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
    ];

    state = evaluateRadarStep(list(10_000), state, 10_000, TEST_CFG).state;
    const res = evaluateRadarStep(list(70_000), state, 70_000, TEST_CFG);
    expect(res.clusters).toHaveLength(3);
    expect(res.raisedAlerts.map((a) => a.participantId).sort()).toEqual(['c2a', 'c2b', 'c3']);
  });

  it('accounts for GPS accuracy and excludes stale/disconnected participants without resolving as returned', () => {
    let state = createInitialRadarState();
    // 5.4 km apart, but 500m + 500m accuracy -> effective distance 4.4 km <= 5 km -> NOT separated
    const inaccurate = [
      mkParticipant('p1', { isHost: true, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 500, clientTimestamp: 10_000, receivedAt: 10_000 } }),
      mkParticipant('p2', { location: { lat: BASE_LAT + 0.049, lng: BASE_LNG, accuracy: 500, clientTimestamp: 10_000, receivedAt: 10_000 } }),
    ];
    let res = evaluateRadarStep(inaccurate, state, 10_000, TEST_CFG);
    expect(res.clusters).toHaveLength(1);

    // Raise active alert for p3
    const activePair = (t: number, p3Opts: Partial<RadarParticipantInput> = {}) => [
      mkParticipant('p1', { isHost: true, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 15, clientTimestamp: t, receivedAt: t } }),
      mkParticipant('p2', { location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 15, clientTimestamp: t, receivedAt: t } }),
      mkParticipant('p3', {
        location: { lat: FAR_LAT, lng: BASE_LNG, accuracy: 15, clientTimestamp: t, receivedAt: t },
        ...p3Opts,
      }),
    ];
    state = evaluateRadarStep(activePair(10_000), state, 10_000, TEST_CFG).state;
    state = evaluateRadarStep(activePair(70_000), state, 70_000, TEST_CFG).state;
    expect(state.alerts['p3']?.status).toBe('ACTIVE');

    // p3 disconnects while alert is ACTIVE -> UNAVAILABLE (never RESOLVED/RETURNED!)
    res = evaluateRadarStep(activePair(80_000, { connectionStatus: 'RECONNECTING' }), state, 80_000, TEST_CFG);
    state = res.state;
    expect(state.alerts['p3']?.status).toBe('UNAVAILABLE');
    expect(res.recoveredAlerts).toHaveLength(0);

    // p3 stops sharing -> RESOLVED with STOPPED_SHARING
    res = evaluateRadarStep(
      activePair(90_000, { sharingConsent: false, location: null, removedOrLeftReason: 'STOPPED_SHARING' }),
      state,
      90_000,
      TEST_CFG,
    );
    expect(res.state.alerts['p3']?.status).toBe('RESOLVED');
    expect(res.state.alerts['p3']?.resolutionReason).toBe('STOPPED_SHARING');
    expect(res.recoveredAlerts).toHaveLength(0);
  });

  it('prevents main-group oscillation with stability window', () => {
    let state = createInitialRadarState();
    // Initially host + p2 (size 2) is main group, a + b (size 2) is secondary
    const makeGroup = (t: number, extraInB = false) => {
      const list = [
        mkParticipant('host', { isHost: true, joinedAt: 1, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
        mkParticipant('p2', { joinedAt: 2, location: { lat: BASE_LAT, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
        mkParticipant('a', { joinedAt: 3, location: { lat: FAR_LAT, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
        mkParticipant('b', { joinedAt: 4, location: { lat: FAR_LAT, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }),
      ];
      if (extraInB) {
        list.push(mkParticipant('c', { joinedAt: 5, location: { lat: FAR_LAT, lng: BASE_LNG, accuracy: 10, clientTimestamp: t, receivedAt: t } }));
      }
      return list;
    };

    let res = evaluateRadarStep(makeGroup(10_000, false), state, 10_000, TEST_CFG);
    state = res.state;
    expect(res.mainGroupParticipantIds).toEqual(['host', 'p2']);

    // At t=15s, cluster B grows to 3 -> disjoint candidate starts stability window, main group stays [host, p2]
    res = evaluateRadarStep(makeGroup(15_000, true), state, 15_000, TEST_CFG);
    state = res.state;
    expect(res.mainGroupParticipantIds).toEqual(['host', 'p2']);

    // At t=31s (>= 15s stability window), main group switches cleanly to [a, b, c]
    res = evaluateRadarStep(makeGroup(31_000, true), state, 31_000, TEST_CFG);
    expect(res.mainGroupParticipantIds).toEqual(['a', 'b', 'c']);
  });
});
