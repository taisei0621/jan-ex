import { Mentsu, ScoreResult, TileInstance, TileTypeId, YakuResult } from '@/types/mahjong';
import {
  getNumber,
  getSuit,
  GREEN_TILE_IDS,
  isHonor,
  isSimple,
  isTerminal,
  isYaochuhai,
  sortTiles,
  toCountArray,
  TOTAL_TILE_TYPES,
} from './tiles';
import { getDoraFromIndicator } from './mightyEngine';
import { createWashizuDeck } from './washizuEngine';

export type SeatIndex = 0 | 1 | 2 | 3; // 0: あなた, 1: 下家(CPU), 2: 対面(CPU), 3: 上家(CPU)

export type MatchLength = 'tonpuu' | 'hanchan';

export type MeldType = 'pon' | 'chi' | 'daiminkan' | 'ankan' | 'kakan';

export interface Meld {
  type: MeldType;
  tiles: TileInstance[];
  calledFromSeat: SeatIndex;
  calledTileUid: string;
}

export interface ChiOption {
  handTileUids: [string, string];
  previewTileIds: [TileTypeId, TileTypeId, TileTypeId];
}

export interface AvailableCalls {
  canRon: ScoreResult | null;
  canPon: boolean;
  canDaiminkan: boolean;
  chiOptions: ChiOption[];
}

export interface WashizuPlayerState {
  seat: SeatIndex;
  name: string;
  isHuman: boolean;
  score: number;
  hand: TileInstance[]; // メンゼン時は13枚、副露ごとに3枚減る
  melds: Meld[]; // ポン・チー・カンの副露面子
  discards: { tile: TileInstance; isRiichiDeclare?: boolean }[];
  isRiichi: boolean;
  isDoubleRiichi?: boolean;
  isIppatsuEligible?: boolean;
  riichiTurn: number | null;
  deceptiveOrder?: boolean; // CPUが黒牌位置をずらして理牌しているか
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
  doraIndicator: TileTypeId; // 後方互換用（先頭表ドラ表示牌のtypeId）
  doraIndicators: TileInstance[]; // 表ドラ表示牌（透明牌/黒牌情報付き、カンで増加）
  uraDoraIndicators: TileInstance[]; // 裏ドラ表示牌候補（5枚）
  kanCount: number; // 発生したカンの回数 (0..4)
  isFirstTurnNoCall: boolean; // 天和・地和・ダブル立直判定用
  isRinshanTurn: boolean; // 嶺上開花判定用
  pendingChankan?: { callerSeat: SeatIndex; addedTile: TileInstance } | null; // 槍槓判定用
  currentTurnSeat: SeatIndex;
  currentTsumo: TileInstance | null; // 鳴き直後は null（打牌待ち）
  lastDiscard: { seat: SeatIndex; tile: TileInstance } | null;
  humanCalls: AvailableCalls | null;
  callPromptSeat?: SeatIndex | null;
  pendingCallSeats?: SeatIndex[];
  phase:
    | 'riipai_prep'
    | 'player_action'
    | 'cpu_thinking'
    | 'call_prompt'
    | 'round_end'
    | 'match_end';
  withRiipaiPrep?: boolean;
  matchLength?: MatchLength;
  roundResult: {
    type: 'agari' | 'ryuukyoku';
    agari?: WashizuRoundAgariInfo;
    tenpaiSeats?: SeatIndex[];
    pointDeltas: [number, number, number, number];
  } | null;
  turnCount: number;
  seed?: string;
}

/**
 * 文字列シードから決定論的な乱数生成器 (Mulberry32) を生成
 */
function createSeededRng(seedStr: string): () => number {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    const t = (h ^= h >>> 16) >>> 0;
    return t / 4294967296;
  };
}

export function getTodayDailySeed(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `daily-${y}-${m}-${d}`;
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

function shuffleWall(deck: TileInstance[], rng: () => number = Math.random): TileInstance[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * 透明牌麻雀 4人対局（東風戦 25,000点持ち）を初期化
 * seed を指定すると全員同じ配牌・同じ牌山（デイリーお題／同条件対戦）になる
 */
export function initWashizuMatch(
  seed?: string,
  options?: {
    humanSeats?: SeatIndex[];
    playerNames?: Partial<Record<SeatIndex, string>>;
    withRiipaiPrep?: boolean;
    matchLength?: MatchLength;
    dealerSeat?: SeatIndex;
  }
): WashizuMatchState {
  const humanSet = new Set<SeatIndex>(options?.humanSeats ?? [0]);
  const defaultCpuNames: Record<SeatIndex, string> = {
    0: 'CPU 1',
    1: 'CPU 2',
    2: 'CPU 3',
    3: 'CPU 4',
  };
  const isSingleHuman =
    humanSet.size === 1 && humanSet.has(0) && !options?.playerNames?.[0];

  const players = ([0, 1, 2, 3] as SeatIndex[]).map((seat) => {
    const isHuman = humanSet.has(seat);
    const defaultName = isHuman
      ? isSingleHuman
        ? 'あなた'
        : `プレイヤー${seat + 1}`
      : defaultCpuNames[seat];
    return {
      seat,
      name: options?.playerNames?.[seat]?.trim() || defaultName,
      isHuman,
      score: 25000,
      hand: [],
      melds: [],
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

  const rng = seed ? createSeededRng(`${seed}-dealer`) : Math.random;
  const initialDealer =
    options?.dealerSeat ?? ((Math.floor(rng() * 4) % 4) as SeatIndex);

  return setupWashizuRound({
    roundWind: 27,
    kyoku: 1,
    honba: 0,
    riichiSticks: 0,
    dealerSeat: initialDealer,
    players,
    seed,
    withRiipaiPrep: options?.withRiipaiPrep,
    matchLength: options?.matchLength ?? 'tonpuu',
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
  seed?: string;
  withRiipaiPrep?: boolean;
  matchLength?: MatchLength;
}): WashizuMatchState {
  const rng = params.seed
    ? createSeededRng(`${params.seed}-w${params.roundWind}-k${params.kyoku}-h${params.honba}`)
    : Math.random;
  const wall = shuffleWall(createWashizuDeck(false), rng);
  // 王牌14枚: [122..126]=表ドラ表示牌(5枚), [127..131]=裏ドラ表示牌(5枚), [132..135]=嶺上牌(4枚)
  const deadWallEndIndex = wall.length - 14;
  const doraIndicators = [wall[deadWallEndIndex]];
  const uraDoraIndicators = wall.slice(deadWallEndIndex + 5, deadWallEndIndex + 10);
  const doraIndicator = doraIndicators[0].typeId;

  const nextPlayers = params.players.map((p, pIdx): WashizuPlayerState => {
    const rawSlice = wall.slice(pIdx * 13, (pIdx + 1) * 13);
    let hand = sortTiles(rawSlice);
    let deceptiveOrder = false;

    // CPUは45%の確率で黒牌の位置をランダムな場所へずらし、理牌位置からの推理を欺く
    if (!p.isHuman && rng() < 0.45) {
      const blackIdx = hand.findIndex((t) => !t.isGlass);
      if (blackIdx !== -1 && hand.length > 3) {
        const [blackTile] = hand.splice(blackIdx, 1);
        const targetPos = Math.floor(rng() * (hand.length + 1));
        hand.splice(targetPos, 0, blackTile);
        deceptiveOrder = true;
      }
    }

    return {
      ...p,
      hand,
      melds: [],
      discards: [],
      isRiichi: false,
      isDoubleRiichi: false,
      isIppatsuEligible: false,
      riichiTurn: null,
      deceptiveOrder,
    };
  }) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];
  const idx = 4 * 13;
  const firstTsumo = wall[idx];

  return {
    roundWind: params.roundWind,
    kyoku: params.kyoku,
    honba: params.honba,
    riichiSticks: params.riichiSticks,
    dealerSeat: params.dealerSeat,
    players: nextPlayers,
    wall,
    wallIndex: idx + 1,
    deadWallEndIndex,
    doraIndicator,
    doraIndicators,
    uraDoraIndicators,
    kanCount: 0,
    isFirstTurnNoCall: true,
    isRinshanTurn: false,
    pendingChankan: null,
    currentTurnSeat: params.dealerSeat,
    currentTsumo: firstTsumo,
    lastDiscard: null,
    humanCalls: null,
    callPromptSeat: null,
    pendingCallSeats: [],
    phase: params.withRiipaiPrep
      ? 'riipai_prep'
      : nextPlayers[params.dealerSeat].isHuman
      ? 'player_action'
      : 'cpu_thinking',
    withRiipaiPrep: params.withRiipaiPrep,
    matchLength: params.matchLength ?? 'tonpuu',
    roundResult: null,
    turnCount: 1,
    seed: params.seed,
  };
}

/**
 * 残り手牌（副露を除く）を N面子 + 1雀頭 に分解する
 */
function decomposeRemainingHand(
  counts: number[],
  neededMentsu: number
): { head: TileTypeId; mentsu: Mentsu[] }[] {
  const results: { head: TileTypeId; mentsu: Mentsu[] }[] = [];
  const work = [...counts];

  function search(startIdx: number, acc: Mentsu[], head: TileTypeId) {
    if (acc.length === neededMentsu) {
      if (work.every((c) => c === 0)) {
        results.push({ head, mentsu: [...acc] });
      }
      return;
    }

    let idx = startIdx;
    while (idx < TOTAL_TILE_TYPES && work[idx] === 0) idx++;
    if (idx >= TOTAL_TILE_TYPES) return;

    if (work[idx] >= 3) {
      work[idx] -= 3;
      acc.push({ type: 'koutsu', tiles: [idx, idx, idx] });
      search(idx, acc, head);
      acc.pop();
      work[idx] += 3;
    }

    if (!isHonor(idx) && getNumber(idx) <= 7) {
      if (work[idx + 1] > 0 && work[idx + 2] > 0) {
        work[idx]--;
        work[idx + 1]--;
        work[idx + 2]--;
        acc.push({ type: 'shuntsu', tiles: [idx, idx + 1, idx + 2] });
        search(idx, acc, head);
        acc.pop();
        work[idx]++;
        work[idx + 1]++;
        work[idx + 2]++;
      }
    }
  }

  for (let head = 0; head < TOTAL_TILE_TYPES; head++) {
    if (work[head] < 2) continue;
    work[head] -= 2;
    search(0, [], head);
    work[head] += 2;
  }

  return results;
}

function getBasePoints(
  han: number,
  fu: number,
  yakumanCount: number
): { base: number; rankName: string } {
  if (yakumanCount > 0) {
    const names = ['', '役満', 'ダブル役満', 'トリプル役満', '四倍役満'];
    return {
      base: 8000 * yakumanCount,
      rankName: yakumanCount < names.length ? names[yakumanCount] : `${yakumanCount}倍役満`,
    };
  }
  if (han >= 13) return { base: 8000, rankName: '数え役満' };
  if (han >= 11) return { base: 6000, rankName: '三倍満' };
  if (han >= 8) return { base: 4000, rankName: '倍満' };
  if (han >= 6) return { base: 3000, rankName: '跳満' };
  if (han === 5 || (han === 4 && fu >= 40) || (han === 3 && fu >= 70)) {
    return { base: 2000, rankName: '満貫' };
  }
  const rawBase = fu * Math.pow(2, han + 2);
  if (rawBase >= 2000) {
    return { base: 2000, rankName: '満貫' };
  }
  return { base: rawBase, rankName: `${han}翻${fu}符` };
}

function calcAgariPayments(
  han: number,
  fu: number,
  yakumanCount: number,
  isParent: boolean,
  isTsumo: boolean
): { points: number; rankName: string; parentPay: number; childPay: number } {
  const round100 = (n: number) => Math.ceil(n / 100) * 100;
  const { base, rankName } = getBasePoints(han, fu, yakumanCount);

  if (!isTsumo) {
    const ronPoints = round100(base * (isParent ? 6 : 4));
    return { points: ronPoints, rankName, parentPay: ronPoints, childPay: ronPoints };
  }

  if (isParent) {
    const eachPay = round100(base * 2);
    return { points: eachPay * 3, rankName, parentPay: 0, childPay: eachPay };
  }

  const parentPay = round100(base * 2);
  const childPay = round100(base);
  return {
    points: parentPay + childPay * 2,
    rankName,
    parentPay,
    childPay,
  };
}

const WIND_LABEL_BY_ID: Record<number, string> = {
  27: '東',
  28: '南',
  29: '西',
  30: '北',
};

/**
 * 副露あり／なし両対応の和了評価（1翻縛りあり・正式符計算対応）
 */
export function evaluateWashizuWin(
  state: WashizuMatchState,
  seat: SeatIndex,
  winningTile: TileInstance,
  isTsumo: boolean
): ScoreResult | null {
  const player = state.players[seat];
  const melds = player.melds;
  const isMenzen = melds.every((m) => m.type === 'ankan');
  const handWithWin = [...player.hand, winningTile];
  const expectedSize = 14 - melds.length * 3;
  if (handWithWin.length !== expectedSize) return null;

  const isParent = seat === state.dealerSeat;
  const seatWind = getWashizuSeatWind(seat, state.dealerSeat);
  const activeDoraIndicators = state.doraIndicators?.length
    ? state.doraIndicators
    : [{ uid: 'compat-dora', typeId: state.doraIndicator }];
  const activeUraIndicators = player.isRiichi
    ? (state.uraDoraIndicators ?? []).slice(0, activeDoraIndicators.length)
    : [];

  const allTiles = [...handWithWin, ...melds.flatMap((m) => m.tiles)];
  const allCounts = toCountArray(allTiles);
  const redCount = allTiles.filter((t) => t.isRed).length;
  const doraCount = activeDoraIndicators.reduce(
    (sum, ind) => sum + (allCounts[getDoraFromIndicator(ind.typeId)] || 0),
    0
  );
  const uraDoraCount = activeUraIndicators.reduce(
    (sum, ind) => sum + (allCounts[getDoraFromIndicator(ind.typeId)] || 0),
    0
  );

  const kanMeldCount = melds.filter(
    (m) => m.type === 'daiminkan' || m.type === 'ankan' || m.type === 'kakan'
  ).length;
  const ankanCount = melds.filter((m) => m.type === 'ankan').length;
  const isTenhou =
    isParent &&
    isTsumo &&
    !player.isRiichi &&
    Boolean(state.isFirstTurnNoCall) &&
    player.discards.length === 0;
  const isChiihou =
    !isParent &&
    isTsumo &&
    !player.isRiichi &&
    Boolean(state.isFirstTurnNoCall) &&
    player.discards.length === 0;
  const isHaitei =
    isTsumo && !state.isRinshanTurn && state.wallIndex >= state.deadWallEndIndex;
  const isHoutei =
    !isTsumo && !state.pendingChankan && state.wallIndex >= state.deadWallEndIndex;
  const isRinshan = isTsumo && Boolean(state.isRinshanTurn);
  const isChankan = !isTsumo && Boolean(state.pendingChankan);

  const presentIds: TileTypeId[] = [];
  for (let i = 0; i < TOTAL_TILE_TYPES; i++) {
    if (allCounts[i] > 0) presentIds.push(i);
  }
  const allTanyao = presentIds.every((id) => isSimple(id));
  const suits = new Set(presentIds.filter((id) => !isHonor(id)).map((id) => getSuit(id)));
  const hasHonors = presentIds.some((id) => isHonor(id));

  const handCounts = toCountArray(handWithWin);
  let best: ScoreResult | null = null;

  const considerCandidate = (cand: ScoreResult) => {
    if (
      !best ||
      cand.points > best.points ||
      (cand.points === best.points && cand.totalHan > best.totalHan)
    ) {
      best = cand;
    }
  };

  // 国士無双（メンゼンのみ）
  if (isMenzen && melds.length === 0) {
    const yaochuList = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
    const hasAllYaochu = yaochuList.every((id) => handCounts[id] >= 1);
    const onlyYaochu = presentIds.every((id) => yaochuList.includes(id));
    if (hasAllYaochu && onlyYaochu) {
      const beforeCounts = [...handCounts];
      beforeCounts[winningTile.typeId]--;
      const is13Wait = yaochuList.every((id) => beforeCounts[id] === 1);
      let yakumanCount = is13Wait ? 2 : 1;
      const yaku: YakuResult[] = [
        {
          name: is13Wait ? '国士無双十三面待ち' : '国士無双',
          han: yakumanCount * 13,
          isYakuman: true,
        },
      ];
      if (isTenhou) {
        yaku.push({ name: '天和', han: 13, isYakuman: true });
        yakumanCount++;
      } else if (isChiihou) {
        yaku.push({ name: '地和', han: 13, isYakuman: true });
        yakumanCount++;
      }
      const { points, rankName } = calcAgariPayments(
        yakumanCount * 13,
        0,
        yakumanCount,
        isParent,
        isTsumo
      );
      considerCandidate({
        isAgari: true,
        substitutedTile: winningTile.typeId,
        yaku,
        totalHan: yakumanCount * 13,
        fu: 0,
        points,
        rankName,
      });
    }
  }

  // 七対子（メンゼンのみ・副露なし）
  if (melds.length === 0) {
    let pairs = 0;
    for (let i = 0; i < TOTAL_TILE_TYPES; i++) {
      if (handCounts[i] === 2) pairs++;
      else if (handCounts[i] !== 0) {
        pairs = -1;
        break;
      }
    }
    if (pairs === 7) {
      if (isTenhou || isChiihou) {
        const yaku: YakuResult[] = [
          { name: isTenhou ? '天和' : '地和', han: 13, isYakuman: true },
        ];
        const { points, rankName } = calcAgariPayments(13, 0, 1, isParent, isTsumo);
        considerCandidate({
          isAgari: true,
          substitutedTile: winningTile.typeId,
          yaku,
          totalHan: 13,
          fu: 0,
          points,
          rankName,
        });
      } else {
        const yaku: YakuResult[] = [{ name: '七対子', han: 2 }];
        if (player.isRiichi) {
          yaku.unshift({
            name: player.isDoubleRiichi ? 'ダブル立直' : '立直',
            han: player.isDoubleRiichi ? 2 : 1,
          });
        }
        if (player.isRiichi && player.isIppatsuEligible) {
          yaku.push({ name: '一発', han: 1 });
        }
        if (isTsumo) yaku.push({ name: '門前清自摸和', han: 1 });
        if (isHaitei) yaku.push({ name: '海底撈月', han: 1 });
        if (isHoutei) yaku.push({ name: '河底撈魚', han: 1 });
        if (allTanyao) yaku.push({ name: '断幺九', han: 1 });
        if (suits.size === 1 && hasHonors) yaku.push({ name: '混一色', han: 3 });
        if (suits.size === 1 && !hasHonors) yaku.push({ name: '清一色', han: 6 });
        if (doraCount > 0) yaku.push({ name: 'ドラ', han: doraCount });
        if (redCount > 0) yaku.push({ name: '赤ドラ', han: redCount });
        if (uraDoraCount > 0) yaku.push({ name: '裏ドラ', han: uraDoraCount });
        const totalHan = yaku.reduce((s, y) => s + y.han, 0);
        const { points, rankName } = calcAgariPayments(totalHan, 25, 0, isParent, isTsumo);
        considerCandidate({
          isAgari: true,
          substitutedTile: winningTile.typeId,
          yaku,
          totalHan,
          fu: 25,
          points,
          rankName,
        });
      }
    }
  }

  // 通常形（4面子1雀頭）
  const decomps = decomposeRemainingHand(handCounts, 4 - melds.length);
  const winId = winningTile.typeId;

  for (const dec of decomps) {
    const meldAsMentsu: Mentsu[] = melds.map((m) =>
      m.type === 'chi'
        ? {
            type: 'shuntsu',
            tiles: [...m.tiles]
              .map((t) => t.typeId)
              .sort((a, b) => a - b) as [TileTypeId, TileTypeId, TileTypeId],
          }
        : {
            type: 'koutsu',
            tiles: [m.tiles[0].typeId, m.tiles[0].typeId, m.tiles[0].typeId],
          }
    );
    const allMentsu = [...dec.mentsu, ...meldAsMentsu];
    const koutsuList = allMentsu.filter((m) => m.type === 'koutsu');
    const shuntsuList = allMentsu.filter((m) => m.type === 'shuntsu');

    // 和了牌がどの部分（雀頭 or 門前各面子）に入ったかの解釈候補を列挙
    const interpretations: Array<{ target: 'head' | number }> = [];
    if (dec.head === winId) {
      interpretations.push({ target: 'head' });
    }
    dec.mentsu.forEach((m, idx) => {
      if (m.tiles.includes(winId)) {
        interpretations.push({ target: idx });
      }
    });
    if (interpretations.length === 0) continue;

    for (const interp of interpretations) {
      // 待ち種別の判定
      let waitType: 'ryanmen' | 'kanchan' | 'penchan' | 'tanki' | 'shanpon' = 'shanpon';
      if (interp.target === 'head') {
        waitType = 'tanki';
      } else {
        const targetMentsu = dec.mentsu[interp.target];
        if (targetMentsu.type === 'koutsu') {
          waitType = 'shanpon';
        } else {
          const [t0, t1, t2] = targetMentsu.tiles;
          if (winId === t1) {
            waitType = 'kanchan';
          } else if (winId === t0) {
            // 7-8-9 の 7 なら辺張、それ以外は両面
            waitType = getNumber(t0) === 7 ? 'penchan' : 'ryanmen';
          } else if (winId === t2) {
            // 1-2-3 の 3 なら辺張、それ以外は両面
            waitType = getNumber(t2) === 3 ? 'penchan' : 'ryanmen';
          }
        }
      }

      // ロン時のシャンポン待ち刻子は明刻扱い（暗槓も暗刻数に含む）
      const decConcealedKoutsu = dec.mentsu.filter((m, idx) => {
        if (m.type !== 'koutsu') return false;
        if (!isTsumo && interp.target === idx) return false;
        return true;
      }).length;
      const concealedKoutsuCount = decConcealedKoutsu + ankanCount;

      const yaku: YakuResult[] = [];
      let yakumanCount = 0;

      // 役満チェック
      if (isTenhou) {
        yaku.push({ name: '天和', han: 13, isYakuman: true });
        yakumanCount++;
      } else if (isChiihou) {
        yaku.push({ name: '地和', han: 13, isYakuman: true });
        yakumanCount++;
      }
      if (kanMeldCount === 4) {
        yaku.push({ name: '四槓子', han: 13, isYakuman: true });
        yakumanCount++;
      }
      if (isMenzen && concealedKoutsuCount === 4) {
        if (waitType === 'tanki') {
          yaku.push({ name: '四暗刻単騎', han: 26, isYakuman: true });
          yakumanCount += 2;
        } else {
          yaku.push({ name: '四暗刻', han: 13, isYakuman: true });
          yakumanCount += 1;
        }
      }
      const sangenKoutsu = koutsuList.filter((m) => m.tiles[0] >= 31 && m.tiles[0] <= 33).length;
      if (sangenKoutsu === 3) {
        yaku.push({ name: '大三元', han: 13, isYakuman: true });
        yakumanCount++;
      }
      const windKoutsu = koutsuList.filter((m) => m.tiles[0] >= 27 && m.tiles[0] <= 30).length;
      if (windKoutsu === 4) {
        yaku.push({ name: '大四喜', han: 26, isYakuman: true });
        yakumanCount += 2;
      } else if (windKoutsu === 3 && dec.head >= 27 && dec.head <= 30) {
        yaku.push({ name: '小四喜', han: 13, isYakuman: true });
        yakumanCount++;
      }
      if (suits.size === 0 && hasHonors) {
        yaku.push({ name: '字一色', han: 13, isYakuman: true });
        yakumanCount++;
      }
      if (presentIds.every((id) => isTerminal(id))) {
        yaku.push({ name: '清老頭', han: 13, isYakuman: true });
        yakumanCount++;
      }
      if (presentIds.every((id) => GREEN_TILE_IDS.has(id))) {
        yaku.push({ name: '緑一色', han: 13, isYakuman: true });
        yakumanCount++;
      }
      if (isMenzen && suits.size === 1 && !hasHonors) {
        const suitStart = presentIds[0] - (presentIds[0] % 9);
        const isChuuren =
          handCounts[suitStart] >= 3 &&
          handCounts[suitStart + 8] >= 3 &&
          [1, 2, 3, 4, 5, 6, 7].every((off) => handCounts[suitStart + off] >= 1);
        if (isChuuren) {
          const before = [...handCounts];
          before[winId]--;
          const isPure =
            before[suitStart] === 3 &&
            before[suitStart + 8] === 3 &&
            [1, 2, 3, 4, 5, 6, 7].every((off) => before[suitStart + off] === 1);
          if (isPure) {
            yaku.push({ name: '純正九蓮宝燈', han: 26, isYakuman: true });
            yakumanCount += 2;
          } else {
            yaku.push({ name: '九蓮宝燈', han: 13, isYakuman: true });
            yakumanCount += 1;
          }
        }
      }

      const isNonYakuhaiHead =
        dec.head < 27 || (dec.head < 31 && dec.head !== seatWind && dec.head !== state.roundWind);
      const isPinfu = isMenzen && shuntsuList.length === 4 && isNonYakuhaiHead && waitType === 'ryanmen';

      if (yakumanCount === 0) {
        if (isMenzen && player.isRiichi) {
          yaku.push({
            name: player.isDoubleRiichi ? 'ダブル立直' : '立直',
            han: player.isDoubleRiichi ? 2 : 1,
          });
        }
        if (isMenzen && player.isRiichi && player.isIppatsuEligible) {
          yaku.push({ name: '一発', han: 1 });
        }
        if (isMenzen && isTsumo) yaku.push({ name: '門前清自摸和', han: 1 });
        if (isRinshan) yaku.push({ name: '嶺上開花', han: 1 });
        if (isChankan) yaku.push({ name: '槍槓', han: 1 });
        if (isHaitei) yaku.push({ name: '海底撈月', han: 1 });
        if (isHoutei) yaku.push({ name: '河底撈魚', han: 1 });
        if (allTanyao) yaku.push({ name: '断幺九', han: 1 });
        if (isPinfu) yaku.push({ name: '平和', han: 1 });

        // 一盃口・二盃口（メンゼン）
        if (isMenzen && shuntsuList.length >= 2) {
          const freq = new Map<number, number>();
          for (const s of shuntsuList) {
            freq.set(s.tiles[0], (freq.get(s.tiles[0]) ?? 0) + 1);
          }
          let pairCount = 0;
          for (const cnt of freq.values()) {
            pairCount += Math.floor(cnt / 2);
          }
          if (pairCount === 2) yaku.push({ name: '二盃口', han: 3 });
          else if (pairCount === 1) yaku.push({ name: '一盃口', han: 1 });
        }

        // 役牌
        for (const k of koutsuList) {
          const t = k.tiles[0];
          if (t === 31) yaku.push({ name: '役牌・白', han: 1 });
          if (t === 32) yaku.push({ name: '役牌・發', han: 1 });
          if (t === 33) yaku.push({ name: '役牌・中', han: 1 });
          if (t >= 27 && t <= 30) {
            if (t === state.roundWind && t === seatWind) {
              yaku.push({ name: `ダブ${WIND_LABEL_BY_ID[t] ?? '風'}`, han: 2 });
            } else if (t === state.roundWind) {
              yaku.push({ name: `場風・${WIND_LABEL_BY_ID[t] ?? ''}`, han: 1 });
            } else if (t === seatWind) {
              yaku.push({ name: `自風・${WIND_LABEL_BY_ID[t] ?? ''}`, han: 1 });
            }
          }
        }

        // 三色同順
        if (shuntsuList.length >= 3) {
          const byNum = new Map<number, Set<string>>();
          for (const s of shuntsuList) {
            const num = getNumber(s.tiles[0]);
            const suit = getSuit(s.tiles[0]);
            if (!byNum.has(num)) byNum.set(num, new Set());
            byNum.get(num)!.add(suit);
          }
          for (const sSet of byNum.values()) {
            if (sSet.has('m') && sSet.has('p') && sSet.has('s')) {
              yaku.push({ name: '三色同順', han: isMenzen ? 2 : 1 });
              break;
            }
          }
        }

        // 一気通貫
        if (shuntsuList.length >= 3) {
          for (const suit of ['m', 'p', 's'] as const) {
            const nums = new Set(
              shuntsuList
                .filter((s) => getSuit(s.tiles[0]) === suit)
                .map((s) => getNumber(s.tiles[0]))
            );
            if (nums.has(1) && nums.has(4) && nums.has(7)) {
              yaku.push({ name: '一気通貫', han: isMenzen ? 2 : 1 });
              break;
            }
          }
        }

        if (koutsuList.length === 4) yaku.push({ name: '対々和', han: 2 });
        if (concealedKoutsuCount >= 3) yaku.push({ name: '三暗刻', han: 2 });
        if (kanMeldCount === 3) yaku.push({ name: '三槓子', han: 2 });

        // 三色同刻
        if (koutsuList.length >= 3) {
          const byNum = new Map<number, Set<string>>();
          for (const k of koutsuList) {
            if (k.tiles[0] < 27) {
              const num = getNumber(k.tiles[0]);
              const suit = getSuit(k.tiles[0]);
              if (!byNum.has(num)) byNum.set(num, new Set());
              byNum.get(num)!.add(suit);
            }
          }
          for (const sSet of byNum.values()) {
            if (sSet.has('m') && sSet.has('p') && sSet.has('s')) {
              yaku.push({ name: '三色同刻', han: 2 });
              break;
            }
          }
        }

        if (sangenKoutsu === 2 && dec.head >= 31 && dec.head <= 33) {
          yaku.push({ name: '小三元', han: 2 });
        }

        if (presentIds.every((id) => isYaochuhai(id)) && hasHonors && koutsuList.length > 0) {
          yaku.push({ name: '混老頭', han: 2 });
        } else if (
          isYaochuhai(dec.head) &&
          allMentsu.every((m) => m.tiles.some((t) => isYaochuhai(t))) &&
          shuntsuList.length > 0
        ) {
          if (!hasHonors) {
            yaku.push({ name: '純全帯幺九', han: isMenzen ? 3 : 2 });
          } else {
            yaku.push({ name: '混全帯幺九', han: isMenzen ? 2 : 1 });
          }
        }

        if (suits.size === 1 && hasHonors) {
          yaku.push({ name: '混一色', han: isMenzen ? 3 : 2 });
        } else if (suits.size === 1 && !hasHonors) {
          yaku.push({ name: '清一色', han: isMenzen ? 6 : 5 });
        }

        // 1翻縛りチェック（ドラ・赤ドラ以外の役が必須）
        if (yaku.length === 0) continue;

        if (doraCount > 0) yaku.push({ name: 'ドラ', han: doraCount });
        if (redCount > 0) yaku.push({ name: '赤ドラ', han: redCount });
        if (uraDoraCount > 0) yaku.push({ name: '裏ドラ', han: uraDoraCount });
      }

      // 正式な符計算
      let fu = 0;
      if (yakumanCount === 0) {
        if (isPinfu) {
          fu = isTsumo ? 20 : 30;
        } else {
          fu = 20;
          if (isMenzen && !isTsumo) fu += 10; // 面前ロン加符
          if (isTsumo) fu += 2; // ツモ符

          // 雀頭符（連風牌は+4）
          if (dec.head >= 31 && dec.head <= 33) fu += 2;
          else if (dec.head >= 27 && dec.head <= 30) {
            if (dec.head === state.roundWind) fu += 2;
            if (dec.head === seatWind) fu += 2;
          }

          // 待ち符
          if (waitType === 'kanchan' || waitType === 'penchan' || waitType === 'tanki') {
            fu += 2;
          }

          // 手牌内の刻子符
          dec.mentsu.forEach((m, idx) => {
            if (m.type !== 'koutsu') return;
            const isConcealed = isTsumo || interp.target !== idx;
            const yao = isYaochuhai(m.tiles[0]);
            if (isConcealed) fu += yao ? 8 : 4;
            else fu += yao ? 4 : 2;
          });

          // 副露面子符
          for (const m of melds) {
            if (m.type === 'pon') {
              fu += isYaochuhai(m.tiles[0].typeId) ? 4 : 2;
            } else if (m.type === 'ankan') {
              fu += isYaochuhai(m.tiles[0].typeId) ? 32 : 16;
            } else if (m.type === 'daiminkan' || m.type === 'kakan') {
              fu += isYaochuhai(m.tiles[0].typeId) ? 16 : 8;
            }
          }

          // 10符単位切り上げ（喰い平和形は最低30符）
          fu = Math.ceil(fu / 10) * 10;
          if (!isMenzen && fu < 30) fu = 30;
        }
      }

      const totalHan = yakumanCount > 0 ? yakumanCount * 13 : yaku.reduce((s, y) => s + y.han, 0);
      const { points, rankName } = calcAgariPayments(
        totalHan,
        fu,
        yakumanCount,
        isParent,
        isTsumo
      );
      considerCandidate({
        isAgari: true,
        substitutedTile: winningTile.typeId,
        yaku,
        totalHan,
        fu,
        points,
        rankName,
      });
    }
  }

  return best;
}

/**
 * 副露数を考慮した待ち牌（形テン含む）一覧を取得
 */
export function getWashizuPlayerWaits(
  hand: TileInstance[],
  meldCount = 0
): TileTypeId[] {
  const expectedLen = 13 - meldCount * 3;
  if (hand.length !== expectedLen) return [];
  const counts = toCountArray(hand);
  const waits: TileTypeId[] = [];

  for (let t = 0; t < TOTAL_TILE_TYPES; t++) {
    if (counts[t] >= 4) continue;
    counts[t]++;
    let isTenpai = false;
    if (meldCount === 0) {
      let pairs = 0;
      for (let i = 0; i < TOTAL_TILE_TYPES; i++) {
        if (counts[i] === 2) pairs++;
        else if (counts[i] !== 0) {
          pairs = -1;
          break;
        }
      }
      if (pairs === 7) isTenpai = true;
    }
    if (!isTenpai && decomposeRemainingHand(counts, 4 - meldCount).length > 0) {
      isTenpai = true;
    }
    counts[t]--;
    if (isTenpai) waits.push(t);
  }
  return waits;
}

/**
 * 正確なシャンテン数計算（一般手＋七対子）
 * 0 = テンパイ、1 = イーシャンテン、...
 */
export function calculateShanten(counts: number[], meldCount = 0): number {
  let minShanten = 8;

  // 1. 七対子シャンテン（メンゼンのみ）
  if (meldCount === 0) {
    let pairs = 0;
    let kinds = 0;
    for (let i = 0; i < TOTAL_TILE_TYPES; i++) {
      if (counts[i] >= 2) pairs++;
      if (counts[i] >= 1) kinds++;
    }
    const chiiShanten = 6 - pairs + Math.max(0, 7 - kinds);
    if (chiiShanten < minShanten) minShanten = chiiShanten;
  }

  // 2. 一般手（4面子1雀頭）
  const work = [...counts];
  const maxMentsu = 4 - meldCount;

  function scanMentsu(
    idx: number,
    mentsu: number,
    taatsu: number,
    hasHead: boolean
  ) {
    while (idx < TOTAL_TILE_TYPES && work[idx] === 0) idx++;
    if (idx >= TOTAL_TILE_TYPES) {
      const usefulTaatsu = Math.min(taatsu, maxMentsu - mentsu);
      const s = 2 * maxMentsu - 2 * mentsu - usefulTaatsu - (hasHead ? 1 : 0);
      if (s < minShanten) minShanten = s;
      return;
    }

    // 枝刈り：理論上の最小シャンテンが現在値以上なら打ち切り
    const remainingTiles = work.reduce((a, b) => a + b, 0);
    const maxPossibleMentsu = Math.min(maxMentsu, mentsu + Math.floor(remainingTiles / 3));
    const lowerBound = 2 * maxMentsu - 2 * maxPossibleMentsu - (maxMentsu - maxPossibleMentsu) - 1;
    if (lowerBound >= minShanten) return;

    // 刻子
    if (work[idx] >= 3) {
      work[idx] -= 3;
      scanMentsu(idx, mentsu + 1, taatsu, hasHead);
      work[idx] += 3;
    }

    // 順子
    if (!isHonor(idx) && getNumber(idx) <= 7 && work[idx + 1] > 0 && work[idx + 2] > 0) {
      work[idx]--;
      work[idx + 1]--;
      work[idx + 2]--;
      scanMentsu(idx, mentsu + 1, taatsu, hasHead);
      work[idx]++;
      work[idx + 1]++;
      work[idx + 2]++;
    }

    // 対子（雀頭または塔子）
    if (work[idx] >= 2) {
      work[idx] -= 2;
      if (!hasHead) {
        scanMentsu(idx, mentsu, taatsu, true);
      }
      if (mentsu + taatsu < maxMentsu) {
        scanMentsu(idx, mentsu, taatsu + 1, hasHead);
      }
      work[idx] += 2;
    }

    // 両面・辺張塔子
    if (!isHonor(idx) && getNumber(idx) <= 8 && work[idx + 1] > 0 && mentsu + taatsu < maxMentsu) {
      work[idx]--;
      work[idx + 1]--;
      scanMentsu(idx, mentsu, taatsu + 1, hasHead);
      work[idx]++;
      work[idx + 1]++;
    }

    // 嵌張塔子
    if (!isHonor(idx) && getNumber(idx) <= 7 && work[idx + 2] > 0 && mentsu + taatsu < maxMentsu) {
      work[idx]--;
      work[idx + 2]--;
      scanMentsu(idx, mentsu, taatsu + 1, hasHead);
      work[idx]++;
      work[idx + 2]++;
    }

    // この牌を孤立牌としてスキップ
    const saved = work[idx];
    work[idx] = 0;
    scanMentsu(idx + 1, mentsu, taatsu, hasHead);
    work[idx] = saved;
  }

  scanMentsu(0, 0, 0, false);
  return minShanten;
}

/**
 * 残り手牌の有効牌（受け入れ枚数）を計算
 */
function countUkeire(counts: number[], meldCount: number, visibleCounts: number[]): number {
  const baseShanten = calculateShanten(counts, meldCount);
  let ukeire = 0;
  for (let t = 0; t < TOTAL_TILE_TYPES; t++) {
    const used = visibleCounts[t] || 0;
    const remain = 4 - Math.max(counts[t], used);
    if (remain <= 0 || counts[t] >= 4) continue;
    counts[t]++;
    if (calculateShanten(counts, meldCount) < baseShanten) {
      ukeire += remain;
    }
    counts[t]--;
  }
  return ukeire;
}

/**
 * 他家の打牌に対して、指定プレイヤーが実行可能な鳴き（ロン・ポン・チー・大明槓）を判定
 */
export function getAvailableCallsForPlayer(
  state: WashizuMatchState,
  callerSeat: SeatIndex,
  discardSeat: SeatIndex,
  discardTile: TileInstance
): AvailableCalls {
  const caller = state.players[callerSeat];
  const waits = getWashizuPlayerWaits(caller.hand, caller.melds.length);
  const discardTypeSet = new Set(caller.discards.map((d) => d.tile.typeId));
  const isFuriten = waits.some((w) => discardTypeSet.has(w));

  const canRon = isFuriten
    ? null
    : evaluateWashizuWin(state, callerSeat, discardTile, false);

  let canPon = false;
  let canDaiminkan = false;
  const chiOptions: ChiOption[] = [];

  if (!caller.isRiichi) {
    const sameTiles = caller.hand.filter((t) => t.typeId === discardTile.typeId);
    if (sameTiles.length >= 2) canPon = true;
    if (sameTiles.length >= 3 && state.wallIndex < state.deadWallEndIndex) {
      canDaiminkan = true;
    }

    // チーは上家（左隣）からのみ可能
    const isKamicha = (discardSeat + 1) % 4 === callerSeat;
    if (isKamicha && !isHonor(discardTile.typeId)) {
      const tid = discardTile.typeId;
      const num = getNumber(tid);
      const patterns: [number, number][] = [];
      if (num >= 3) patterns.push([tid - 2, tid - 1]);
      if (num >= 2 && num <= 8) patterns.push([tid - 1, tid + 1]);
      if (num <= 7) patterns.push([tid + 1, tid + 2]);

      for (const [a, b] of patterns) {
        const tA = caller.hand.find((t) => t.typeId === a);
        const tB = caller.hand.find((t) => t.typeId === b);
        if (tA && tB) {
          const sortedIds = [a, b, tid].sort((x, y) => x - y) as [
            TileTypeId,
            TileTypeId,
            TileTypeId
          ];
          chiOptions.push({
            handTileUids: [tA.uid, tB.uid],
            previewTileIds: sortedIds,
          });
        }
      }
    }
  }

  return { canRon, canPon, canDaiminkan, chiOptions };
}

/**
 * 黒牌位置を保ったまま（または自動理牌なしで）手牌を更新するヘルパー
 */
function arrangeHandAfterAction(
  tiles: TileInstance[],
  autoSort: boolean,
  deceptiveOrder?: boolean
): TileInstance[] {
  if (!autoSort) return tiles;
  const sorted = sortTiles(tiles);
  if (deceptiveOrder) {
    const blackIdx = sorted.findIndex((t) => !t.isGlass);
    if (blackIdx !== -1 && sorted.length > 3) {
      const [blackTile] = sorted.splice(blackIdx, 1);
      // 決定論的かつ元の牌番号と無関係な位置（例: 中盤付近）へずらす
      const fakePos = (blackTile.typeId * 5 + sorted.length) % (sorted.length + 1);
      sorted.splice(fakePos, 0, blackTile);
    }
  }
  return sorted;
}

/**
 * 手動理牌（自動理牌OFF時にプレイヤーが自分の手牌を整列する）
 */
export function sortPlayerHandManually(
  state: WashizuMatchState,
  seat: SeatIndex = 0
): WashizuMatchState {
  const nextPlayers = state.players.map((p, idx) =>
    idx === seat ? { ...p, hand: sortTiles(p.hand) } : p
  ) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];
  return { ...state, players: nextPlayers };
}

/**
 * 自動理牌OFF時に、手牌またはツモ牌を指定した牌の位置へ移動して並べ替える
 */
export function reorderWashizuHand(
  state: WashizuMatchState,
  seat: SeatIndex,
  fromUid: string,
  toUid: string
): WashizuMatchState {
  if (fromUid === toUid) return state;
  const player = state.players[seat];
  const isTsumoTurn = state.currentTurnSeat === seat && state.currentTsumo !== null;
  const tsumo = isTsumoTurn ? state.currentTsumo : null;

  const fromInHand = player.hand.findIndex((t) => t.uid === fromUid);
  const toInHand = player.hand.findIndex((t) => t.uid === toUid);
  const fromIsTsumo = tsumo?.uid === fromUid;
  const toIsTsumo = tsumo?.uid === toUid;

  let nextHand = [...player.hand];
  let nextTsumo = state.currentTsumo;

  if (fromInHand !== -1 && toInHand !== -1) {
    // 手牌内での移動（挿入）
    const [moved] = nextHand.splice(fromInHand, 1);
    nextHand.splice(toInHand, 0, moved);
  } else if (fromIsTsumo && toInHand !== -1 && tsumo) {
    // ツモ牌を手牌の指定位置へ入れ、末尾の牌をツモ枠へ出す
    nextHand.splice(toInHand, 0, tsumo);
    nextTsumo = nextHand.pop() ?? null;
  } else if (fromInHand !== -1 && toIsTsumo && tsumo) {
    // 手牌の牌をツモ枠と入れ替える
    const moved = nextHand[fromInHand];
    nextHand[fromInHand] = tsumo;
    nextTsumo = moved;
  } else {
    return state;
  }

  const nextPlayers = state.players.map((p, idx) =>
    idx === seat ? { ...p, hand: nextHand } : p
  ) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  return {
    ...state,
    players: nextPlayers,
    currentTsumo: nextTsumo,
  };
}

/**
 * 鳴き面子の牌並びを実戦麻雀準拠（上家=左端、対面=中央、下家=右端）に整える
 * チーは常に上家から鳴くため、鳴いた牌が必ず左端になる
 */
function arrangeMeldTiles(
  usedHandTiles: TileInstance[],
  calledTile: TileInstance,
  callType: MeldType,
  callerSeat: SeatIndex,
  fromSeat: SeatIndex
): TileInstance[] {
  const sortedHand = sortTiles(usedHandTiles);
  if (callType === 'chi') {
    return [calledTile, ...sortedHand];
  }
  const rel = (fromSeat - callerSeat + 4) % 4;
  // rel === 3: 上家(左端), rel === 2: 対面(中央), rel === 1: 下家(右端)
  if (rel === 3) return [calledTile, ...sortedHand];
  if (rel === 1) return [...sortedHand, calledTile];
  // 対面：手牌が2枚なら真ん中(index 1)、3枚(大明槓)ならindex 1または2
  return [sortedHand[0], calledTile, ...sortedHand.slice(1)];
}

/**
 * 槓（大明槓・暗槓・加槓）後の嶺上ツモ＋新ドラめくりを実行する
 */
function drawRinshanAndOpenDora(
  state: WashizuMatchState,
  callerSeat: SeatIndex,
  players: [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ]
): WashizuMatchState {
  if (state.kanCount >= 4 || state.wallIndex >= state.deadWallEndIndex) {
    return applyWashizuRyuukyoku(state);
  }
  const nextKanCount = state.kanCount + 1;
  // 王牌: [wall.length - 14 .. wall.length - 10] が表ドラ(5枚), [wall.length - 4 .. wall.length - 1] が嶺上(4枚)
  const deadStart = state.wall.length - 14;
  const rinshanTile = state.wall[state.wall.length - 4 + state.kanCount];
  const newDoraTile = state.wall[deadStart + nextKanCount];
  const nextDoraIndicators = newDoraTile
    ? [...state.doraIndicators, newDoraTile]
    : state.doraIndicators;

  const clearedPlayers = players.map((p) => ({
    ...p,
    isIppatsuEligible: false,
  })) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  return {
    ...state,
    players: clearedPlayers,
    deadWallEndIndex: state.deadWallEndIndex - 1,
    doraIndicators: nextDoraIndicators,
    doraIndicator: nextDoraIndicators[0].typeId,
    kanCount: nextKanCount,
    isFirstTurnNoCall: false,
    isRinshanTurn: true,
    pendingChankan: null,
    currentTurnSeat: callerSeat,
    currentTsumo: rinshanTile,
    lastDiscard: null,
    humanCalls: null,
    callPromptSeat: null,
    pendingCallSeats: [],
    phase: clearedPlayers[callerSeat].isHuman ? 'player_action' : 'cpu_thinking',
  };
}

/**
 * 自分のツモ番で実行可能な暗槓・加槓一覧を返す
 */
export function getAvailableSelfKans(
  state: WashizuMatchState,
  seat: SeatIndex
): { ankanTypeIds: TileTypeId[]; kakanTiles: TileInstance[] } {
  if (
    state.phase !== 'player_action' ||
    state.currentTurnSeat !== seat ||
    state.kanCount >= 4 ||
    state.wallIndex >= state.deadWallEndIndex
  ) {
    return { ankanTypeIds: [], kakanTiles: [] };
  }
  const player = state.players[seat];
  if (player.isRiichi) {
    return { ankanTypeIds: [], kakanTiles: [] };
  }

  const allTiles = state.currentTsumo
    ? [...player.hand, state.currentTsumo]
    : [...player.hand];
  const counts = toCountArray(allTiles);

  const ankanTypeIds: TileTypeId[] = [];
  for (let t = 0; t < TOTAL_TILE_TYPES; t++) {
    if (counts[t] === 4) ankanTypeIds.push(t);
  }

  const ponTypeIds = new Set(
    player.melds.filter((m) => m.type === 'pon').map((m) => m.tiles[0].typeId)
  );
  const kakanTiles = allTiles.filter((t) => ponTypeIds.has(t.typeId));

  return { ankanTypeIds, kakanTiles };
}

/**
 * 暗槓を実行する（新ドラめくり＋嶺上ツモ）
 */
export function executeSelfAnkan(
  state: WashizuMatchState,
  seat: SeatIndex,
  typeId: TileTypeId,
  autoSort = true
): WashizuMatchState {
  if (state.kanCount >= 4 || state.wallIndex >= state.deadWallEndIndex) return state;
  const player = state.players[seat];
  const allTiles = state.currentTsumo
    ? [...player.hand, state.currentTsumo]
    : [...player.hand];
  const ankanTiles = allTiles.filter((t) => t.typeId === typeId);
  if (ankanTiles.length !== 4) return state;

  const usedSet = new Set(ankanTiles.map((t) => t.uid));
  const nextHand = arrangeHandAfterAction(
    allTiles.filter((t) => !usedSet.has(t.uid)),
    player.isHuman ? autoSort : true,
    player.deceptiveOrder
  );

  const newMeld: Meld = {
    type: 'ankan',
    tiles: sortTiles(ankanTiles),
    calledFromSeat: seat,
    calledTileUid: ankanTiles[0].uid,
  };

  const nextPlayers = state.players.map((p, idx) =>
    idx === seat ? { ...p, hand: nextHand, melds: [...p.melds, newMeld] } : p
  ) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  return drawRinshanAndOpenDora(state, seat, nextPlayers);
}

/**
 * 加槓を実行する（槍槓ロン判定を行い、誰もロンしなければ新ドラ＋嶺上ツモ）
 */
export function executeSelfKakan(
  state: WashizuMatchState,
  seat: SeatIndex,
  tileUid: string,
  autoSort = true
): WashizuMatchState {
  if (state.kanCount >= 4 || state.wallIndex >= state.deadWallEndIndex) return state;
  const player = state.players[seat];
  const allTiles = state.currentTsumo
    ? [...player.hand, state.currentTsumo]
    : [...player.hand];
  const addedTile = allTiles.find((t) => t.uid === tileUid);
  if (!addedTile) return state;

  const ponIdx = player.melds.findIndex(
    (m) => m.type === 'pon' && m.tiles[0].typeId === addedTile.typeId
  );
  if (ponIdx === -1) return state;

  const nextHand = arrangeHandAfterAction(
    allTiles.filter((t) => t.uid !== tileUid),
    player.isHuman ? autoSort : true,
    player.deceptiveOrder
  );

  const targetMeld = player.melds[ponIdx];
  const upgradedMeld: Meld = {
    ...targetMeld,
    type: 'kakan',
    tiles: [...targetMeld.tiles, addedTile],
  };

  const nextPlayers = state.players.map((p, idx) =>
    idx === seat
      ? {
          ...p,
          hand: nextHand,
          melds: p.melds.map((m, i) => (i === ponIdx ? upgradedMeld : m)),
        }
      : { ...p, isIppatsuEligible: false }
  ) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  const baseAfterKakan: WashizuMatchState = {
    ...state,
    players: nextPlayers,
    currentTsumo: null,
    lastDiscard: { seat, tile: addedTile },
    isFirstTurnNoCall: false,
    pendingChankan: { callerSeat: seat, addedTile },
  };

  // 槍槓ロンチェック（人間優先）
  const ronHumanSeats: SeatIndex[] = [];
  for (let offset = 1; offset <= 3; offset++) {
    const checkSeat = ((seat + offset) % 4) as SeatIndex;
    const target = baseAfterKakan.players[checkSeat];
    if (!target.isHuman) continue;
    const ronScore = evaluateWashizuWin(baseAfterKakan, checkSeat, addedTile, false);
    if (ronScore) ronHumanSeats.push(checkSeat);
  }

  if (ronHumanSeats.length > 0) {
    const firstSeat = ronHumanSeats[0];
    const ronScore = evaluateWashizuWin(baseAfterKakan, firstSeat, addedTile, false);
    return {
      ...baseAfterKakan,
      humanCalls: {
        canRon: ronScore,
        canPon: false,
        canDaiminkan: false,
        chiOptions: [],
      },
      callPromptSeat: firstSeat,
      pendingCallSeats: ronHumanSeats.slice(1),
      phase: 'call_prompt',
    };
  }

  // CPU 槍槓チェック
  for (let offset = 1; offset <= 3; offset++) {
    const checkSeat = ((seat + offset) % 4) as SeatIndex;
    const target = baseAfterKakan.players[checkSeat];
    if (target.isHuman) continue;
    const ronScore = evaluateWashizuWin(baseAfterKakan, checkSeat, addedTile, false);
    if (ronScore && (target.isRiichi || ronScore.points >= 5200)) {
      return applyWashizuAgari(baseAfterKakan, checkSeat, seat, addedTile, ronScore);
    }
  }

  return drawRinshanAndOpenDora(baseAfterKakan, seat, nextPlayers);
}

/**
 * ポン・チー・大明槓を実行する
 */
export function executeCall(
  state: WashizuMatchState,
  callerSeat: SeatIndex,
  callType: MeldType,
  chiOption?: ChiOption,
  autoSort = true
): WashizuMatchState {
  if (!state.lastDiscard) return state;
  const { seat: fromSeat, tile: calledTile } = state.lastDiscard;
  const caller = state.players[callerSeat];

  let usedHandTiles: TileInstance[] = [];
  if (callType === 'pon') {
    usedHandTiles = caller.hand
      .filter((t) => t.typeId === calledTile.typeId)
      .slice(0, 2);
  } else if (callType === 'daiminkan') {
    if (state.kanCount >= 4) return state;
    usedHandTiles = caller.hand
      .filter((t) => t.typeId === calledTile.typeId)
      .slice(0, 3);
  } else if (callType === 'chi' && chiOption) {
    const set = new Set(chiOption.handTileUids);
    usedHandTiles = caller.hand.filter((t) => set.has(t.uid));
  }

  if (
    (callType === 'pon' && usedHandTiles.length !== 2) ||
    (callType === 'chi' && usedHandTiles.length !== 2) ||
    (callType === 'daiminkan' && usedHandTiles.length !== 3)
  ) {
    return state;
  }

  const usedSet = new Set(usedHandTiles.map((t) => t.uid));
  const nextHand = arrangeHandAfterAction(
    caller.hand.filter((t) => !usedSet.has(t.uid)),
    caller.isHuman ? autoSort : true,
    caller.deceptiveOrder
  );
  const newMeld: Meld = {
    type: callType,
    tiles: arrangeMeldTiles(usedHandTiles, calledTile, callType, callerSeat, fromSeat),
    calledFromSeat: fromSeat,
    calledTileUid: calledTile.uid,
  };

  // 鳴かれた牌を元の河から取り除き、全員の一発権を消滅させる
  const nextPlayers = state.players.map((p, idx) => {
    const cleared = { ...p, isIppatsuEligible: false };
    if (idx === callerSeat) {
      return { ...cleared, hand: nextHand, melds: [...p.melds, newMeld] };
    }
    if (idx === fromSeat) {
      return { ...cleared, discards: p.discards.slice(0, -1) };
    }
    return cleared;
  }) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  // 大明槓の場合は新ドラめくり＋嶺上ツモ
  if (callType === 'daiminkan') {
    return drawRinshanAndOpenDora(state, callerSeat, nextPlayers);
  }

  // ポン・チー後はツモなしで打牌待ち
  return {
    ...state,
    players: nextPlayers,
    isFirstTurnNoCall: false,
    isRinshanTurn: false,
    pendingChankan: null,
    currentTurnSeat: callerSeat,
    currentTsumo: null,
    lastDiscard: null,
    humanCalls: null,
    callPromptSeat: null,
    pendingCallSeats: [],
    phase: nextPlayers[callerSeat].isHuman ? 'player_action' : 'cpu_thinking',
  };
}

/**
 * 牌効率（シャンテン数最小＋受け入れ枚数最大）＋リーチ者へのベタオリでCPU打牌を決定
 */
export function chooseWashizuCpuDiscard(
  state: WashizuMatchState,
  seat: SeatIndex
): { discardUid: string; shouldRiichi: boolean } {
  const player = state.players[seat];
  const tsumo = state.currentTsumo;
  if (player.isRiichi && tsumo) {
    return { discardUid: tsumo.uid, shouldRiichi: false };
  }

  const allTiles = tsumo ? [...player.hand, tsumo] : [...player.hand];
  const doraTileId = getDoraFromIndicator(state.doraIndicator);

  // 卓上で見えている牌（自分の手牌＋全員の河＋全員の副露＋ドラ表示牌＋他家のガラス牌）
  const visibleCounts = new Array(TOTAL_TILE_TYPES).fill(0);
  visibleCounts[state.doraIndicator]++;
  for (const t of allTiles) visibleCounts[t.typeId]++;
  for (const p of state.players) {
    for (const d of p.discards) visibleCounts[d.tile.typeId]++;
    for (const m of p.melds) {
      for (const t of m.tiles) visibleCounts[t.typeId]++;
    }
    if (p.seat !== seat) {
      for (const t of p.hand) {
        if (t.isGlass) visibleCounts[t.typeId]++;
      }
    }
  }

  // 他家にリーチ者がいるか・現物セットを収集
  const riichiOpponents = state.players.filter((p) => p.seat !== seat && p.isRiichi);
  const safeTiles = new Set<TileTypeId>();
  for (const opp of riichiOpponents) {
    for (const d of opp.discards) safeTiles.add(d.tile.typeId);
  }

  // 各打牌候補のシャンテン数を計算
  const evaluated = allTiles.map((candidate) => {
    const remaining = allTiles.filter((t) => t.uid !== candidate.uid);
    const counts = toCountArray(remaining);
    const shanten = calculateShanten(counts, player.melds.length);
    return { candidate, remaining, counts, shanten };
  });

  const minShanten = Math.min(...evaluated.map((e) => e.shanten));

  // リーチ者がいて、かつ自分が2シャンテン以上ならベタオリ（現物・字牌優先）
  if (riichiOpponents.length > 0 && minShanten >= 2) {
    let bestSafeUid = allTiles[allTiles.length - 1].uid;
    let bestSafety = -Infinity;
    for (const e of evaluated) {
      let safety = 0;
      if (safeTiles.has(e.candidate.typeId)) safety += 100;
      if (visibleCounts[e.candidate.typeId] >= 4) safety += 80;
      if (isHonor(e.candidate.typeId)) safety += 25 + visibleCounts[e.candidate.typeId] * 10;
      if (isTerminal(e.candidate.typeId)) safety += 10;
      if (e.candidate.isRed || e.candidate.typeId === doraTileId) safety -= 15;
      if (safety > bestSafety) {
        bestSafety = safety;
        bestSafeUid = e.candidate.uid;
      }
    }
    return { discardUid: bestSafeUid, shouldRiichi: false };
  }

  // 最短シャンテン候補の中から受け入れ枚数・ドラ・黒牌温存で最善手を選ぶ
  const bestCandidates = evaluated.filter((e) => e.shanten === minShanten);
  let bestUid = bestCandidates[0].candidate.uid;
  let bestScore = -Infinity;

  for (const e of bestCandidates) {
    const ukeire = countUkeire(e.counts, player.melds.length, visibleCounts);
    let score = ukeire * 10;
    if (safeTiles.has(e.candidate.typeId)) score += 6;
    if (e.candidate.isRed) score -= 12;
    if (e.candidate.typeId === doraTileId) score -= 10;
    if (!e.candidate.isGlass) score -= 4; // 黒牌は隠せるのでやや残す
    if (isHonor(e.candidate.typeId)) score += 2; // 孤立字牌はやや切りやすい

    if (score > bestScore) {
      bestScore = score;
      bestUid = e.candidate.uid;
    }
  }

  let shouldRiichi = false;
  if (
    player.melds.length === 0 &&
    player.score >= 1000 &&
    minShanten === 0 &&
    state.wallIndex < state.deadWallEndIndex - 4
  ) {
    const remaining = allTiles.filter((t) => t.uid !== bestUid);
    if (getWashizuPlayerWaits(remaining, 0).length > 0) {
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
  const isDealer = winnerSeat === state.dealerSeat;
  const isTsumo = loserSeat === null;

  const yakumanCount = scoreResult.yaku.reduce(
    (s, y) => s + (y.isYakuman ? Math.max(1, Math.round(y.han / 13)) : 0),
    0
  );
  const { parentPay, childPay } = calcAgariPayments(
    scoreResult.totalHan,
    scoreResult.fu,
    yakumanCount,
    isDealer,
    isTsumo
  );

  if (isTsumo) {
    if (isDealer) {
      const eachPay = childPay + state.honba * 100;
      for (let s = 0; s < 4; s++) {
        if (s !== winnerSeat) {
          deltas[s] -= eachPay;
          deltas[winnerSeat] += eachPay;
        }
      }
    } else {
      const dPay = parentPay + state.honba * 100;
      const cPay = childPay + state.honba * 100;
      for (let s = 0; s < 4; s++) {
        if (s === winnerSeat) continue;
        const pay = s === state.dealerSeat ? dPay : cPay;
        deltas[s] -= pay;
        deltas[winnerSeat] += pay;
      }
    }
  } else {
    const pay = scoreResult.points + honbaBonus;
    deltas[loserSeat] -= pay;
    deltas[winnerSeat] += pay;
  }

  deltas[winnerSeat] += riichiBonus;

  const nextPlayers = state.players.map((p, idx) => ({
    ...p,
    score: p.score + deltas[idx],
  })) as unknown as [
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
    humanCalls: null,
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
    const p = state.players[s];
    if (getWashizuPlayerWaits(p.hand, p.melds.length).length > 0) {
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
  })) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  return {
    ...state,
    players: nextPlayers,
    currentTsumo: null,
    humanCalls: null,
    phase: 'round_end',
    roundResult: {
      type: 'ryuukyoku',
      tenpaiSeats,
      pointDeltas: deltas,
    },
  };
}

function resolveCpuCallsOrAdvanceDraw(
  baseAfterDiscard: WashizuMatchState,
  discardSeat: SeatIndex
): WashizuMatchState {
  if (!baseAfterDiscard.lastDiscard) {
    return advanceWashizuDraw(baseAfterDiscard, ((discardSeat + 1) % 4) as SeatIndex);
  }
  const discarded = baseAfterDiscard.lastDiscard.tile;

  // CPUのロンチェック（人間が誰もロンしなかった場合）
  for (let offset = 1; offset <= 3; offset++) {
    const checkSeat = ((discardSeat + offset) % 4) as SeatIndex;
    const player = baseAfterDiscard.players[checkSeat];
    if (player.isHuman) continue;
    const calls = getAvailableCallsForPlayer(
      baseAfterDiscard,
      checkSeat,
      discardSeat,
      discarded
    );
    if (calls.canRon && (player.isRiichi || calls.canRon.points >= 5200)) {
      return applyWashizuAgari(
        baseAfterDiscard,
        checkSeat,
        discardSeat,
        discarded,
        calls.canRon
      );
    }
  }

  // CPUの鳴き判断（役牌ポン・テンパイ前進時のポン・チー）
  for (let offset = 1; offset <= 3; offset++) {
    const checkSeat = ((discardSeat + offset) % 4) as SeatIndex;
    const cpu = baseAfterDiscard.players[checkSeat];
    if (cpu.isHuman) continue;
    const cpuCalls = getAvailableCallsForPlayer(
      baseAfterDiscard,
      checkSeat,
      discardSeat,
      discarded
    );
    const tid = discarded.typeId;
    const isYakuhai =
      tid >= 31 ||
      tid === baseAfterDiscard.roundWind ||
      tid === getWashizuSeatWind(checkSeat, baseAfterDiscard.dealerSeat);

    if (cpuCalls.canPon && (isYakuhai || cpu.melds.length > 0)) {
      return executeCall(baseAfterDiscard, checkSeat, 'pon');
    }

    const hasYakuhaiMeld = cpu.melds.some((m) => {
      const mTid = m.tiles[0].typeId;
      return (
        mTid >= 31 ||
        mTid === baseAfterDiscard.roundWind ||
        mTid === getWashizuSeatWind(checkSeat, baseAfterDiscard.dealerSeat)
      );
    });
    if (cpuCalls.chiOptions.length > 0 && hasYakuhaiMeld) {
      const curShanten = calculateShanten(toCountArray(cpu.hand), cpu.melds.length);
      for (const opt of cpuCalls.chiOptions) {
        const after = executeCall(baseAfterDiscard, checkSeat, 'chi', opt);
        const afterShanten = calculateShanten(
          toCountArray(after.players[checkSeat].hand),
          after.players[checkSeat].melds.length
        );
        if (afterShanten < curShanten) {
          return after;
        }
      }
    }
  }

  return advanceWashizuDraw(baseAfterDiscard, ((discardSeat + 1) % 4) as SeatIndex);
}

export function skipHumanCall(
  state: WashizuMatchState,
  noCallSeats: SeatIndex[] = []
): WashizuMatchState {
  if (state.phase !== 'call_prompt' || !state.lastDiscard) return state;
  const noCallSet = new Set(noCallSeats);
  const queue = state.pendingCallSeats ?? [];
  const { seat: discardSeat, tile: discarded } = state.lastDiscard;

  // 槍槓ロン待ち中のスキップ処理
  if (state.pendingChankan) {
    for (let i = 0; i < queue.length; i++) {
      const nextCheckSeat = queue[i];
      const ronScore = evaluateWashizuWin(state, nextCheckSeat, discarded, false);
      if (ronScore) {
        return {
          ...state,
          humanCalls: {
            canRon: ronScore,
            canPon: false,
            canDaiminkan: false,
            chiOptions: [],
          },
          callPromptSeat: nextCheckSeat,
          pendingCallSeats: queue.slice(i + 1),
          phase: 'call_prompt',
        };
      }
    }
    // 人間全員が槍槓をスルー → CPU槍槓チェック後、嶺上ツモ＋新ドラめくり
    const callerSeat = state.pendingChankan.callerSeat;
    for (let offset = 1; offset <= 3; offset++) {
      const checkSeat = ((callerSeat + offset) % 4) as SeatIndex;
      const target = state.players[checkSeat];
      if (target.isHuman) continue;
      const ronScore = evaluateWashizuWin(state, checkSeat, discarded, false);
      if (ronScore && (target.isRiichi || ronScore.points >= 5200)) {
        return applyWashizuAgari(state, checkSeat, callerSeat, discarded, ronScore);
      }
    }
    return drawRinshanAndOpenDora(state, callerSeat, state.players);
  }

  for (let i = 0; i < queue.length; i++) {
    const nextCheckSeat = queue[i];
    const rawCalls = getAvailableCallsForPlayer(
      state,
      nextCheckSeat,
      discardSeat,
      discarded
    );
    const filteredCalls: AvailableCalls = noCallSet.has(nextCheckSeat)
      ? { canRon: rawCalls.canRon, canPon: false, canDaiminkan: false, chiOptions: [] }
      : rawCalls;

    if (
      filteredCalls.canRon ||
      filteredCalls.canPon ||
      filteredCalls.canDaiminkan ||
      filteredCalls.chiOptions.length > 0
    ) {
      return {
        ...state,
        humanCalls: filteredCalls,
        callPromptSeat: nextCheckSeat,
        pendingCallSeats: queue.slice(i + 1),
        phase: 'call_prompt',
      };
    }
  }

  return resolveCpuCallsOrAdvanceDraw(
    { ...state, humanCalls: null, callPromptSeat: null, pendingCallSeats: [] },
    discardSeat
  );
}

export function executeWashizuDiscard(
  state: WashizuMatchState,
  seat: SeatIndex,
  discardUid: string,
  declareRiichi = false,
  options: { autoSort?: boolean; humanNoCall?: boolean; noCallSeats?: SeatIndex[] } = {}
): WashizuMatchState {
  const player = state.players[seat];
  const allTiles = state.currentTsumo
    ? [...player.hand, state.currentTsumo]
    : [...player.hand];
  const discarded = allTiles.find((t) => t.uid === discardUid);
  if (!discarded) return state;

  const shouldAutoSort = player.isHuman ? (options.autoSort ?? true) : true;
  const nextHand = arrangeHandAfterAction(
    allTiles.filter((t) => t.uid !== discardUid),
    shouldAutoSort,
    player.deceptiveOrder
  );
  let nextScore = player.score;
  let nextRiichiSticks = state.riichiSticks;
  let nextIsRiichi = player.isRiichi;
  let nextIsDoubleRiichi = Boolean(player.isDoubleRiichi);
  let nextIsIppatsuEligible = false; // 自分が打牌したら一発権利は消滅（新規リーチ時のみtrue）
  let nextRiichiTurn = player.riichiTurn;

  if (
    declareRiichi &&
    player.melds.every((m) => m.type === 'ankan') &&
    !player.isRiichi &&
    player.score >= 1000
  ) {
    nextScore -= 1000;
    nextRiichiSticks += 1;
    nextIsRiichi = true;
    nextIsDoubleRiichi = Boolean(state.isFirstTurnNoCall) && player.discards.length === 0;
    nextIsIppatsuEligible = true;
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
          isDoubleRiichi: nextIsDoubleRiichi,
          isIppatsuEligible: nextIsIppatsuEligible,
          riichiTurn: nextRiichiTurn,
        }
      : p
  ) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  // 全員が1巡捨て終わったら isFirstTurnNoCall を終了
  const stillFirstTurn =
    Boolean(state.isFirstTurnNoCall) &&
    !nextPlayers.every((p) => p.discards.length >= 1);

  const baseAfterDiscard: WashizuMatchState = {
    ...state,
    players: nextPlayers,
    riichiSticks: nextRiichiSticks,
    isFirstTurnNoCall: stillFirstTurn,
    isRinshanTurn: false,
    pendingChankan: null,
    currentTsumo: null,
    lastDiscard: { seat, tile: discarded },
  };

  const noCallSet = new Set<SeatIndex>(options.noCallSeats ?? []);
  if (options.humanNoCall) noCallSet.add(0);

  // 1. ロン優先で人間・CPUの呼び出し可能席を収集
  const ronHumanSeats: SeatIndex[] = [];
  const meldHumanSeats: SeatIndex[] = [];

  for (let offset = 1; offset <= 3; offset++) {
    const checkSeat = ((seat + offset) % 4) as SeatIndex;
    const targetPlayer = baseAfterDiscard.players[checkSeat];
    if (!targetPlayer.isHuman) continue;
    const calls = getAvailableCallsForPlayer(
      baseAfterDiscard,
      checkSeat,
      seat,
      discarded
    );
    if (calls.canRon) {
      ronHumanSeats.push(checkSeat);
    } else if (
      !noCallSet.has(checkSeat) &&
      (calls.canPon || calls.canDaiminkan || calls.chiOptions.length > 0)
    ) {
      meldHumanSeats.push(checkSeat);
    }
  }

  // ロンできる人間がいれば最優先（スルー時は次のロン人間、その次に鳴き可能人間へ）
  if (ronHumanSeats.length > 0) {
    const firstSeat = ronHumanSeats[0];
    const firstCalls = getAvailableCallsForPlayer(
      baseAfterDiscard,
      firstSeat,
      seat,
      discarded
    );
    return {
      ...baseAfterDiscard,
      humanCalls: firstCalls,
      callPromptSeat: firstSeat,
      pendingCallSeats: [...ronHumanSeats.slice(1), ...meldHumanSeats],
      phase: 'call_prompt',
    };
  }

  // ロンできる人間がいない場合、CPUがロン条件を満たせば即ロン
  for (let offset = 1; offset <= 3; offset++) {
    const checkSeat = ((seat + offset) % 4) as SeatIndex;
    const targetPlayer = baseAfterDiscard.players[checkSeat];
    if (targetPlayer.isHuman) continue;
    const calls = getAvailableCallsForPlayer(
      baseAfterDiscard,
      checkSeat,
      seat,
      discarded
    );
    if (calls.canRon && (targetPlayer.isRiichi || calls.canRon.points >= 5200)) {
      return applyWashizuAgari(
        baseAfterDiscard,
        checkSeat,
        seat,
        discarded,
        calls.canRon
      );
    }
  }

  // 2. 人間の鳴き（ポン・チー・カン）チェック
  if (meldHumanSeats.length > 0) {
    const firstSeat = meldHumanSeats[0];
    const firstCalls = getAvailableCallsForPlayer(
      baseAfterDiscard,
      firstSeat,
      seat,
      discarded
    );
    return {
      ...baseAfterDiscard,
      humanCalls: firstCalls,
      callPromptSeat: firstSeat,
      pendingCallSeats: meldHumanSeats.slice(1),
      phase: 'call_prompt',
    };
  }

  // 3. CPUの鳴き判断 → 次ツモ
  return resolveCpuCallsOrAdvanceDraw(baseAfterDiscard, seat);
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
    isRinshanTurn: false,
    pendingChankan: null,
    currentTurnSeat: nextSeat,
    currentTsumo: nextTsumo,
    humanCalls: null,
    callPromptSeat: null,
    pendingCallSeats: [],
    phase: state.players[nextSeat].isHuman ? 'player_action' : 'cpu_thinking',
    turnCount: state.turnCount + 1,
  };
}

export function finishRiipaiPrep(state: WashizuMatchState): WashizuMatchState {
  if (state.phase !== 'riipai_prep') return state;
  return {
    ...state,
    phase: state.players[state.dealerSeat].isHuman ? 'player_action' : 'cpu_thinking',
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

  const matchLength: MatchLength = state.matchLength ?? 'tonpuu';
  const someoneBusted = state.players.some((p) => p.score < 0);
  if (someoneBusted) {
    return {
      ...state,
      phase: 'match_end',
    };
  }

  let nextRoundWind = state.roundWind;
  let nextKyokuVal = nextKyoku;
  if (nextKyoku > 4) {
    if (matchLength === 'hanchan' && state.roundWind === 27) {
      nextRoundWind = 28; // 南1局へ
      nextKyokuVal = 1;
    } else {
      return {
        ...state,
        phase: 'match_end',
      };
    }
  }

  return setupWashizuRound({
    roundWind: nextRoundWind,
    kyoku: nextKyokuVal,
    honba: nextHonba,
    riichiSticks: state.riichiSticks,
    dealerSeat: nextDealer,
    players: state.players,
    seed: state.seed,
    withRiipaiPrep: state.withRiipaiPrep,
    matchLength,
  });
}
