import { ScoreResult, TileInstance, TileTypeId } from '@/types/mahjong';
import {
  getNumber,
  isHonor,
  sortTiles,
  toCountArray,
  TOTAL_TILE_TYPES,
} from './tiles';
import { evaluateStandardAgari14, getDoraFromIndicator } from './mightyEngine';
import { createWashizuDeck, getStandardWaitingTiles } from './washizuEngine';

export type SeatIndex = 0 | 1 | 2 | 3; // 0: あなた, 1: 下家(CPU), 2: 対面(CPU), 3: 上家(CPU)

export interface WashizuPlayerState {
  seat: SeatIndex;
  name: string;
  isHuman: boolean;
  score: number;
  hand: TileInstance[]; // 13枚（鷲巣麻雀：ガラス牌は他家から見え、黒牌は伏せられる）
  discards: { tile: TileInstance; isRiichiDeclare?: boolean }[];
  isRiichi: boolean;
  riichiTurn: number | null;
}

export interface WashizuRoundAgariInfo {
  winnerSeat: SeatIndex;
  loserSeat: SeatIndex | null; // null = ツモ
  winningTile: TileInstance;
  scoreResult: ScoreResult;
  pointDeltas: [number, number, number, number];
}

export interface WashizuMatchState {
  roundWind: TileTypeId; // 27 = 東
  kyoku: number; // 1..4
  honba: number;
  riichiSticks: number;
  dealerSeat: SeatIndex;
  players: [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];
  wall: TileInstance[];
  wallIndex: number;
  deadWallEndIndex: number;
  doraIndicator: TileTypeId;
  currentTurnSeat: SeatIndex;
  currentTsumo: TileInstance | null;
  lastDiscard: { seat: SeatIndex; tile: TileInstance } | null;
  humanCanRon: ScoreResult | null;
  phase:
    | 'player_action'
    | 'cpu_thinking'
    | 'ron_prompt'
    | 'round_end'
    | 'match_end';
  roundResult: {
    type: 'agari' | 'ryuukyoku';
    agari?: WashizuRoundAgariInfo;
    tenpaiSeats?: SeatIndex[];
    pointDeltas: [number, number, number, number];
  } | null;
  turnCount: number;
}

const WIND_LABELS = ['東', '南', '西', '北'] as const;

export function getWashizuSeatWind(
  seat: SeatIndex,
  dealerSeat: SeatIndex
): TileTypeId {
  return 27 + ((seat - dealerSeat + 4) % 4);
}

export function getWashizuSeatWindLabel(
  seat: SeatIndex,
  dealerSeat: SeatIndex
): string {
  return WIND_LABELS[(seat - dealerSeat + 4) % 4];
}

function shuffleWall(deck: TileInstance[]): TileInstance[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * 鷲巣麻雀 4人対局（東風戦 25,000点持ち）を初期化
 */
export function initWashizuMatch(): WashizuMatchState {
  const players: [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ] = [
    {
      seat: 0,
      name: 'あなた（アカギ）',
      isHuman: true,
      score: 25000,
      hand: [],
      discards: [],
      isRiichi: false,
      riichiTurn: null,
    },
    {
      seat: 1,
      name: 'CPU 下家',
      isHuman: false,
      score: 25000,
      hand: [],
      discards: [],
      isRiichi: false,
      riichiTurn: null,
    },
    {
      seat: 2,
      name: 'CPU 対面（鷲巣）',
      isHuman: false,
      score: 25000,
      hand: [],
      discards: [],
      isRiichi: false,
      riichiTurn: null,
    },
    {
      seat: 3,
      name: 'CPU 上家',
      isHuman: false,
      score: 25000,
      hand: [],
      discards: [],
      isRiichi: false,
      riichiTurn: null,
    },
  ];

  return setupWashizuRound({
    roundWind: 27,
    kyoku: 1,
    honba: 0,
    riichiSticks: 0,
    dealerSeat: 0,
    players,
  });
}

/**
 * 1局を開始する（全員に13枚配牌＋親が1枚ツモ）
 */
export function setupWashizuRound(params: {
  roundWind: TileTypeId;
  kyoku: number;
  honba: number;
  riichiSticks: number;
  dealerSeat: SeatIndex;
  players: [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];
}): WashizuMatchState {
  const wall = shuffleWall(createWashizuDeck(true));
  const doraIndicator = wall[0].typeId;
  let idx = 1;

  const nextPlayers = params.players.map((p): WashizuPlayerState => {
    const hand = sortTiles(wall.slice(idx, idx + 13));
    idx += 13;
    return {
      ...p,
      hand,
      discards: [],
      isRiichi: false,
      riichiTurn: null,
    };
  }) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  const firstTsumo = wall[idx++];
  const deadWallEndIndex = wall.length - 14;

  return {
    roundWind: params.roundWind,
    kyoku: params.kyoku,
    honba: params.honba,
    riichiSticks: params.riichiSticks,
    dealerSeat: params.dealerSeat,
    players: nextPlayers,
    wall,
    wallIndex: idx,
    deadWallEndIndex,
    doraIndicator,
    currentTurnSeat: params.dealerSeat,
    currentTsumo: firstTsumo,
    lastDiscard: null,
    humanCanRon: null,
    phase: params.dealerSeat === 0 ? 'player_action' : 'cpu_thinking',
    roundResult: null,
    turnCount: 1,
  };
}

/**
 * 特定プレイヤーの14枚（13枚手牌＋ツモ/ロン牌）での和了評価（1翻縛りあり）
 */
export function evaluateWashizuWin(
  state: WashizuMatchState,
  seat: SeatIndex,
  winningTile: TileInstance,
  isTsumo: boolean
): ScoreResult | null {
  const player = state.players[seat];
  const tiles14 = [...player.hand, winningTile];
  if (tiles14.length !== 14) return null;

  const isParent = seat === state.dealerSeat;
  const seatWind = getWashizuSeatWind(seat, state.dealerSeat);

  const res = evaluateStandardAgari14(tiles14, {
    winningTile: winningTile.typeId,
    doraIndicators: [state.doraIndicator],
    turn: state.turnCount <= 4 ? 1 : state.turnCount,
    isParent,
    roundWind: state.roundWind,
    seatWind,
  });

  if (!res) return null;

  let yaku = [...res.yaku];
  if (player.isRiichi && !yaku.some((y) => y.isYakuman)) {
    yaku.unshift({ name: '立直', han: 1 });
  }
  if (!isTsumo) {
    yaku = yaku.filter((y) => y.name !== '門前清自摸和');
  }

  // ドラ以外の役が1つ以上必要（1翻縛り）
  const realYaku = yaku.filter((y) => y.name !== 'ドラ' && y.name !== '赤ドラ');
  if (realYaku.length === 0) return null;

  const totalHan = yaku.reduce((sum, y) => sum + y.han, 0);
  return {
    ...res,
    yaku,
    totalHan,
  };
}

/**
 * 13枚手牌の待ち牌一覧を取得
 */
export function getWashizuPlayerWaits(hand13: TileInstance[]): TileTypeId[] {
  if (hand13.length !== 13) return [];
  return getStandardWaitingTiles(toCountArray(hand13));
}

function scoreHandShape(counts: number[], doraTileId: TileTypeId): number {
  let score = 0;
  for (let i = 0; i < TOTAL_TILE_TYPES; i++) {
    const c = counts[i];
    if (c === 0) continue;
    if (i === doraTileId) score += c * 3;
    if (c >= 3) score += 28;
    else if (c === 2) score += 14;

    if (!isHonor(i)) {
      const n = getNumber(i);
      if (n <= 7 && counts[i + 1] > 0 && counts[i + 2] > 0) score += 18;
      if (n <= 8 && counts[i + 1] > 0) score += 8;
      if (n <= 7 && counts[i + 2] > 0) score += 4;
      if (n >= 3 && n <= 7) score += c * 2;
    }
  }
  return score;
}

/**
 * CPUが14枚から捨てる牌とリーチ可否を決定
 * 鷲巣麻雀らしく、ガラス牌より黒牌（非公開牌）をやや手元に残しやすい傾向を持たせる
 */
export function chooseWashizuCpuDiscard(
  state: WashizuMatchState,
  seat: SeatIndex
): { discardUid: string; shouldRiichi: boolean } {
  const player = state.players[seat];
  const tsumo = state.currentTsumo!;
  if (player.isRiichi) {
    return { discardUid: tsumo.uid, shouldRiichi: false };
  }

  const all14 = [...player.hand, tsumo];
  const doraTileId = getDoraFromIndicator(state.doraIndicator);

  let bestUid = tsumo.uid;
  let bestHeuristic = -Infinity;

  for (const candidate of all14) {
    const remaining13 = all14.filter((t) => t.uid !== candidate.uid);
    const counts = toCountArray(remaining13);
    let h = scoreHandShape(counts, doraTileId);
    if (candidate.isRed) h -= 5;
    if (candidate.typeId === doraTileId) h -= 4;
    if (!candidate.isGlass) h -= 2; // 黒牌は隠せるのでやや残す

    if (h > bestHeuristic) {
      bestHeuristic = h;
      bestUid = candidate.uid;
    }
  }

  let shouldRiichi = false;
  if (player.score >= 1000 && state.wallIndex < state.deadWallEndIndex - 4) {
    const remaining13 = all14.filter((t) => t.uid !== bestUid);
    if (getWashizuPlayerWaits(remaining13).length > 0) {
      shouldRiichi = true;
    }
  }

  return { discardUid: bestUid, shouldRiichi };
}

export function applyWashizuAgari(
  state: WashizuMatchState,
  winnerSeat: SeatIndex,
  loserSeat: SeatIndex | null,
  winningTile: TileInstance,
  scoreResult: ScoreResult
): WashizuMatchState {
  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const honbaBonus = state.honba * 300;
  const riichiBonus = state.riichiSticks * 1000;
  const basePoints = scoreResult.points;

  if (loserSeat === null) {
    const isDealer = winnerSeat === state.dealerSeat;
    if (isDealer) {
      const eachPay = Math.ceil(basePoints / 3 / 100) * 100 + state.honba * 100;
      for (let s = 0; s < 4; s++) {
        if (s !== winnerSeat) {
          deltas[s] -= eachPay;
          deltas[winnerSeat] += eachPay;
        }
      }
    } else {
      const dealerPay = Math.ceil(basePoints / 2 / 100) * 100 + state.honba * 100;
      const childPay = Math.ceil(basePoints / 4 / 100) * 100 + state.honba * 100;
      for (let s = 0; s < 4; s++) {
        if (s === winnerSeat) continue;
        const pay = s === state.dealerSeat ? dealerPay : childPay;
        deltas[s] -= pay;
        deltas[winnerSeat] += pay;
      }
    }
  } else {
    const pay = basePoints + honbaBonus;
    deltas[loserSeat] -= pay;
    deltas[winnerSeat] += pay;
  }

  deltas[winnerSeat] += riichiBonus;

  const nextPlayers = state.players.map((p, idx) => ({
    ...p,
    score: p.score + deltas[idx],
  })) as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  return {
    ...state,
    players: nextPlayers,
    riichiSticks: 0,
    currentTsumo: null,
    humanCanRon: null,
    phase: 'round_end',
    roundResult: {
      type: 'agari',
      agari: {
        winnerSeat,
        loserSeat,
        winningTile,
        scoreResult,
        pointDeltas: deltas,
      },
      pointDeltas: deltas,
    },
  };
}

export function applyWashizuRyuukyoku(
  state: WashizuMatchState
): WashizuMatchState {
  const tenpaiSeats: SeatIndex[] = [];
  for (let s = 0 as SeatIndex; s < 4; s = (s + 1) as SeatIndex) {
    if (getWashizuPlayerWaits(state.players[s].hand).length > 0) {
      tenpaiSeats.push(s);
    }
  }

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  if (tenpaiSeats.length > 0 && tenpaiSeats.length < 4) {
    const gain = 3000 / tenpaiSeats.length;
    const loss = 3000 / (4 - tenpaiSeats.length);
    for (let s = 0 as SeatIndex; s < 4; s = (s + 1) as SeatIndex) {
      deltas[s] = tenpaiSeats.includes(s) ? gain : -loss;
    }
  }

  const nextPlayers = state.players.map((p, idx) => ({
    ...p,
    score: p.score + deltas[idx],
  })) as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  return {
    ...state,
    players: nextPlayers,
    currentTsumo: null,
    humanCanRon: null,
    phase: 'round_end',
    roundResult: {
      type: 'ryuukyoku',
      tenpaiSeats,
      pointDeltas: deltas,
    },
  };
}

export function executeWashizuDiscard(
  state: WashizuMatchState,
  seat: SeatIndex,
  discardUid: string,
  declareRiichi = false
): WashizuMatchState {
  if (!state.currentTsumo) return state;

  const player = state.players[seat];
  const all14 = [...player.hand, state.currentTsumo];
  const discarded = all14.find((t) => t.uid === discardUid);
  if (!discarded) return state;

  const nextHand = sortTiles(all14.filter((t) => t.uid !== discardUid));
  let nextScore = player.score;
  let nextRiichiSticks = state.riichiSticks;
  let nextIsRiichi = player.isRiichi;
  let nextRiichiTurn = player.riichiTurn;

  if (declareRiichi && !player.isRiichi && player.score >= 1000) {
    nextScore -= 1000;
    nextRiichiSticks += 1;
    nextIsRiichi = true;
    nextRiichiTurn = player.discards.length;
  }

  const nextPlayers = state.players.map((p, idx) =>
    idx === seat
      ? {
          ...p,
          score: nextScore,
          hand: nextHand,
          discards: [
            ...p.discards,
            { tile: discarded, isRiichiDeclare: declareRiichi },
          ],
          isRiichi: nextIsRiichi,
          riichiTurn: nextRiichiTurn,
        }
      : p
  ) as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  const baseAfterDiscard: WashizuMatchState = {
    ...state,
    players: nextPlayers,
    riichiSticks: nextRiichiSticks,
    currentTsumo: null,
    lastDiscard: { seat, tile: discarded },
  };

  // フリテンチェック用：捨て牌に自分の当たり牌が含まれていないか
  for (let offset = 1; offset <= 3; offset++) {
    const checkSeat = ((seat + offset) % 4) as SeatIndex;
    const checker = baseAfterDiscard.players[checkSeat];
    const waits = getWashizuPlayerWaits(checker.hand);
    const discardTypeSet = new Set(checker.discards.map((d) => d.tile.typeId));
    const isFuriten = waits.some((w) => discardTypeSet.has(w));
    if (isFuriten) continue;

    const ronScore = evaluateWashizuWin(
      baseAfterDiscard,
      checkSeat,
      discarded,
      false
    );
    if (ronScore) {
      if (checkSeat === 0) {
        return {
          ...baseAfterDiscard,
          humanCanRon: ronScore,
          phase: 'ron_prompt',
        };
      }
      if (baseAfterDiscard.players[checkSeat].isRiichi || ronScore.points >= 5200) {
        return applyWashizuAgari(
          baseAfterDiscard,
          checkSeat,
          seat,
          discarded,
          ronScore
        );
      }
    }
  }

  return advanceWashizuDraw(baseAfterDiscard, ((seat + 1) % 4) as SeatIndex);
}

export function advanceWashizuDraw(
  state: WashizuMatchState,
  nextSeat: SeatIndex
): WashizuMatchState {
  if (state.wallIndex >= state.deadWallEndIndex) {
    return applyWashizuRyuukyoku(state);
  }

  const nextTsumo = state.wall[state.wallIndex];
  return {
    ...state,
    wallIndex: state.wallIndex + 1,
    currentTurnSeat: nextSeat,
    currentTsumo: nextTsumo,
    humanCanRon: null,
    phase: nextSeat === 0 ? 'player_action' : 'cpu_thinking',
    turnCount: state.turnCount + 1,
  };
}

export function proceedWashizuNextRound(
  state: WashizuMatchState
): WashizuMatchState {
  if (!state.roundResult) return state;

  let dealerContinues = false;
  if (state.roundResult.type === 'agari' && state.roundResult.agari) {
    dealerContinues = state.roundResult.agari.winnerSeat === state.dealerSeat;
  } else if (state.roundResult.type === 'ryuukyoku') {
    dealerContinues =
      state.roundResult.tenpaiSeats?.includes(state.dealerSeat) ?? false;
  }

  const nextHonba = dealerContinues
    ? state.honba + 1
    : state.roundResult.type === 'ryuukyoku'
    ? state.honba + 1
    : 0;
  const nextKyoku = dealerContinues ? state.kyoku : state.kyoku + 1;
  const nextDealer = dealerContinues
    ? state.dealerSeat
    : (((state.dealerSeat + 1) % 4) as SeatIndex);

  const someoneBusted = state.players.some((p) => p.score < 0);
  if (someoneBusted || nextKyoku > 4) {
    return {
      ...state,
      phase: 'match_end',
    };
  }

  return setupWashizuRound({
    roundWind: state.roundWind,
    kyoku: nextKyoku,
    honba: nextHonba,
    riichiSticks: state.riichiSticks,
    dealerSeat: nextDealer,
    players: state.players,
  });
}
