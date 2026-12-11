export interface WashizuPlayerStats {
  matchesPlayed: number;
  placements: [number, number, number, number]; // [1位, 2位, 3位, 4位]
  roundsPlayed: number;
  wins: number;
  tsumoWins: number;
  ronWins: number;
  dealIns: number; // 放銃回数
  riichiRounds: number; // リーチした局数
  meldRounds: number; // 鳴いた局数
  totalWinPoints: number;
  bestRoundPoints: number;
  yakumanCount: number;
}

export const INITIAL_PLAYER_STATS: WashizuPlayerStats = {
  matchesPlayed: 0,
  placements: [0, 0, 0, 0],
  roundsPlayed: 0,
  wins: 0,
  tsumoWins: 0,
  ronWins: 0,
  dealIns: 0,
  riichiRounds: 0,
  meldRounds: 0,
  totalWinPoints: 0,
  bestRoundPoints: 0,
  yakumanCount: 0,
};

const STATS_STORAGE_KEY = 'jan_ex_washizu_player_stats_v1';

export function loadPlayerStats(): WashizuPlayerStats {
  if (typeof window === 'undefined') return { ...INITIAL_PLAYER_STATS };
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return { ...INITIAL_PLAYER_STATS };
    const parsed = JSON.parse(raw);
    return {
      ...INITIAL_PLAYER_STATS,
      ...parsed,
      placements: Array.isArray(parsed.placements) && parsed.placements.length === 4
        ? parsed.placements
        : [0, 0, 0, 0],
    };
  } catch {
    return { ...INITIAL_PLAYER_STATS };
  }
}

export function savePlayerStats(stats: WashizuPlayerStats): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

export function resetPlayerStats(): WashizuPlayerStats {
  const fresh: WashizuPlayerStats = {
    ...INITIAL_PLAYER_STATS,
    placements: [0, 0, 0, 0],
  };
  savePlayerStats(fresh);
  return fresh;
}

export function computeDerivedStats(stats: WashizuPlayerStats) {
  const {
    matchesPlayed,
    placements,
    roundsPlayed,
    wins,
    dealIns,
    riichiRounds,
    meldRounds,
    totalWinPoints,
  } = stats;

  const avgPlacement =
    matchesPlayed > 0
      ? (placements[0] * 1 +
          placements[1] * 2 +
          placements[2] * 3 +
          placements[3] * 4) /
        matchesPlayed
      : 0;

  const topRate = matchesPlayed > 0 ? (placements[0] / matchesPlayed) * 100 : 0;
  const rentaiRate =
    matchesPlayed > 0
      ? ((placements[0] + placements[1]) / matchesPlayed) * 100
      : 0;
  const winRate = roundsPlayed > 0 ? (wins / roundsPlayed) * 100 : 0;
  const dealInRate = roundsPlayed > 0 ? (dealIns / roundsPlayed) * 100 : 0;
  const riichiRate = roundsPlayed > 0 ? (riichiRounds / roundsPlayed) * 100 : 0;
  const meldRate = roundsPlayed > 0 ? (meldRounds / roundsPlayed) * 100 : 0;
  const avgWinPoints = wins > 0 ? Math.round(totalWinPoints / wins) : 0;

  return {
    avgPlacement,
    topRate,
    rentaiRate,
    winRate,
    dealInRate,
    riichiRate,
    meldRate,
    avgWinPoints,
  };
}
