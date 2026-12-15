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

export type MeldType = 'pon' | 'chi' | 'daiminkan';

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
  doraIndicator: TileTypeId;
  currentTurnSeat: SeatIndex;
  currentTsumo: TileInstance | null; // 鳴き直後は null（打牌待ち）
  lastDiscard: { seat: SeatIndex; tile: TileInstance } | null;
  humanCalls: AvailableCalls | null;
  phase:
    | 'player_action'
    | 'cpu_thinking'
    | 'call_prompt'
    | 'round_end'
    | 'match_end';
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
export function initWashizuMatch(seed?: string): WashizuMatchState {
  const players: [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ] = [
    {
      seat: 0,
      name: 'あなた',
      isHuman: true,
      score: 25000,
      hand: [],
      melds: [],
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
      melds: [],
      discards: [],
      isRiichi: false,
      riichiTurn: null,
    },
    {
      seat: 2,
      name: 'CPU 対面',
      isHuman: false,
      score: 25000,
      hand: [],
      melds: [],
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
      melds: [],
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
    seed,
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
}): WashizuMatchState {
  const rng = params.seed
    ? createSeededRng(`${params.seed}-k${params.kyoku}-h${params.honba}`)
    : Math.random;
  const wall = shuffleWall(createWashizuDeck(true), rng);
  const doraIndicator = wall[0].typeId;
  let idx = 1;

  const nextPlayers = params.players.map((p, idx): WashizuPlayerState => {
    const rawSlice = wall.slice(idx * 13 + 1, (idx + 1) * 13 + 1);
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
      riichiTurn: null,
      deceptiveOrder,
    };
  }) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];
  idx = 1 + 4 * 13;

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
    humanCalls: null,
    phase: params.dealerSeat === 0 ? 'player_action' : 'cpu_thinking',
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

function calcStandardPoints(
  han: number,
  fu: number,
  yakumanCount: number,
  isParent: boolean
): { points: number; rankName: string } {
  const mult = isParent ? 1.5 : 1;
  const round100 = (n: number) => Math.ceil(n / 100) * 100;

  if (yakumanCount > 0) {
    return {
      points: round100(32000 * yakumanCount * mult),
      rankName: yakumanCount >= 2 ? 'ダブル役満' : '役満',
    };
  }
  if (han >= 13) return { points: round100(32000 * mult), rankName: '数え役満' };
  if (han >= 11) return { points: round100(24000 * mult), rankName: '三倍満' };
  if (han >= 8) return { points: round100(16000 * mult), rankName: '倍満' };
  if (han >= 6) return { points: round100(12000 * mult), rankName: '跳満' };
  if (han === 5 || (han === 4 && fu >= 40) || (han === 3 && fu >= 70)) {
    return { points: round100(8000 * mult), rankName: '満貫' };
  }
  const base = fu * Math.pow(2, han + 2);
  return {
    points: round100(Math.min(base * (isParent ? 6 : 4), 8000 * mult)),
    rankName: `${han}翻${fu}符`,
  };
}

/**
 * 副露あり／なし両対応の和了評価（1翻縛りあり）
 */
export function evaluateWashizuWin(
  state: WashizuMatchState,
  seat: SeatIndex,
  winningTile: TileInstance,
  isTsumo: boolean
): ScoreResult | null {
  const player = state.players[seat];
  const melds = player.melds;
  const isMenzen = melds.length === 0;
  const handWithWin = [...player.hand, winningTile];
  const expectedSize = 14 - melds.length * 3;
  if (handWithWin.length !== expectedSize) return null;

  const isParent = seat === state.dealerSeat;
  const seatWind = getWashizuSeatWind(seat, state.dealerSeat);
  const doraTileId = getDoraFromIndicator(state.doraIndicator);

  const allTiles = [...handWithWin, ...melds.flatMap((m) => m.tiles)];
  const allCounts = toCountArray(allTiles);
  const redCount = allTiles.filter((t) => t.isRed).length;
  const doraCount = allCounts[doraTileId] || 0;

  const presentIds: TileTypeId[] = [];
  for (let i = 0; i < TOTAL_TILE_TYPES; i++) {
    if (allCounts[i] > 0) presentIds.push(i);
  }
  const allTanyao = presentIds.every((id) => isSimple(id));
  const suits = new Set(presentIds.filter((id) => !isHonor(id)).map((id) => getSuit(id)));
  const hasHonors = presentIds.some((id) => isHonor(id));

  const handCounts = toCountArray(handWithWin);
  let best: ScoreResult | null = null;

  // 七対子（メンゼンのみ）
  if (isMenzen) {
    let pairs = 0;
    for (let i = 0; i < TOTAL_TILE_TYPES; i++) {
      if (handCounts[i] === 2) pairs++;
      else if (handCounts[i] !== 0) {
        pairs = -1;
        break;
      }
    }
    if (pairs === 7) {
      const yaku: YakuResult[] = [{ name: '七対子', han: 2 }];
      if (player.isRiichi) yaku.unshift({ name: '立直', han: 1 });
      if (isTsumo) yaku.push({ name: '門前清自摸和', han: 1 });
      if (allTanyao) yaku.push({ name: '断幺九', han: 1 });
      if (suits.size === 1 && hasHonors) yaku.push({ name: '混一色', han: 3 });
      if (suits.size === 1 && !hasHonors) yaku.push({ name: '清一色', han: 6 });
      if (doraCount > 0) yaku.push({ name: 'ドラ', han: doraCount });
      if (redCount > 0) yaku.push({ name: '赤ドラ', han: redCount });
      const totalHan = yaku.reduce((s, y) => s + y.han, 0);
      const { points, rankName } = calcStandardPoints(totalHan, 25, 0, isParent);
      best = {
        isAgari: true,
        substitutedTile: winningTile.typeId,
        yaku,
        totalHan,
        fu: 25,
        points,
        rankName,
      };
    }
  }

  // 通常形（4面子1雀頭）
  const decomps = decomposeRemainingHand(handCounts, 4 - melds.length);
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

    const yaku: YakuResult[] = [];
    let yakumanCount = 0;

    // 役満チェック
    if (isMenzen && dec.mentsu.filter((m) => m.type === 'koutsu').length === 4) {
      yaku.push({ name: '四暗刻', han: 13, isYakuman: true });
      yakumanCount++;
    }
    const sangenKoutsu = koutsuList.filter((m) => m.tiles[0] >= 31 && m.tiles[0] <= 33).length;
    if (sangenKoutsu === 3) {
      yaku.push({ name: '大三元', han: 13, isYakuman: true });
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

    if (yakumanCount === 0) {
      if (isMenzen && player.isRiichi) yaku.push({ name: '立直', han: 1 });
      if (isMenzen && isTsumo) yaku.push({ name: '門前清自摸和', han: 1 });
      if (allTanyao) yaku.push({ name: '断幺九', han: 1 });

      // 平和（メンゼン＋4順子＋役牌でない頭＋両面）
      const isPinHead =
        !isHonor(dec.head) ||
        (dec.head !== seatWind && dec.head !== state.roundWind && dec.head < 31);
      if (isMenzen && shuntsuList.length === 4 && isPinHead) {
        yaku.push({ name: '平和', han: 1 });
      }

      // 役牌
      for (const k of koutsuList) {
        const t = k.tiles[0];
        if (t === 31) yaku.push({ name: '役牌・白', han: 1 });
        if (t === 32) yaku.push({ name: '役牌・發', han: 1 });
        if (t === 33) yaku.push({ name: '役牌・中', han: 1 });
        if (t === state.roundWind) yaku.push({ name: '場風・東', han: 1 });
        if (t === seatWind) yaku.push({ name: '自風', han: 1 });
      }

      if (koutsuList.length === 4) yaku.push({ name: '対々和', han: 2 });
      const concealedKoutsu = dec.mentsu.filter((m) => m.type === 'koutsu').length;
      if (concealedKoutsu >= 3) yaku.push({ name: '三暗刻', han: 2 });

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
        yaku.push({ name: '混全帯幺九', han: isMenzen ? 2 : 1 });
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
    }

    const totalHan = yaku.reduce((s, y) => s + y.han, 0);
    const fu = isMenzen ? 30 : 30;
    const { points, rankName } = calcStandardPoints(totalHan, fu, yakumanCount, isParent);
    if (!best || points > best.points || (points === best.points && totalHan > best.totalHan)) {
      best = {
        isAgari: true,
        substitutedTile: winningTile.typeId,
        yaku,
        totalHan,
        fu,
        points,
        rankName,
      };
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
    callerSeat === 0 ? autoSort : true,
    caller.deceptiveOrder
  );
  const newMeld: Meld = {
    type: callType,
    tiles: arrangeMeldTiles(usedHandTiles, calledTile, callType, callerSeat, fromSeat),
    calledFromSeat: fromSeat,
    calledTileUid: calledTile.uid,
  };

  // 鳴かれた牌を元の河から取り除く（見た目も雀魂準拠）
  const nextPlayers = state.players.map((p, idx) => {
    if (idx === callerSeat) {
      return { ...p, hand: nextHand, melds: [...p.melds, newMeld] };
    }
    if (idx === fromSeat) {
      return { ...p, discards: p.discards.slice(0, -1) };
    }
    return p;
  }) as unknown as [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];

  // 大明槓の場合は嶺上ツモを1枚引く
  if (callType === 'daiminkan') {
    if (state.wallIndex >= state.deadWallEndIndex) {
      return applyWashizuRyuukyoku(state);
    }
    const rinshan = state.wall[state.wallIndex];
    return {
      ...state,
      players: nextPlayers,
      wallIndex: state.wallIndex + 1,
      currentTurnSeat: callerSeat,
      currentTsumo: rinshan,
      lastDiscard: null,
      humanCalls: null,
      phase: callerSeat === 0 ? 'player_action' : 'cpu_thinking',
    };
  }

  // ポン・チー後はツモなしで打牌待ち
  return {
    ...state,
    players: nextPlayers,
    currentTurnSeat: callerSeat,
    currentTsumo: null,
    lastDiscard: null,
    humanCalls: null,
    phase: callerSeat === 0 ? 'player_action' : 'cpu_thinking',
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

export function executeWashizuDiscard(
  state: WashizuMatchState,
  seat: SeatIndex,
  discardUid: string,
  declareRiichi = false,
  options: { autoSort?: boolean; humanNoCall?: boolean } = {}
): WashizuMatchState {
  const player = state.players[seat];
  const allTiles = state.currentTsumo
    ? [...player.hand, state.currentTsumo]
    : [...player.hand];
  const discarded = allTiles.find((t) => t.uid === discardUid);
  if (!discarded) return state;

  const shouldAutoSort = seat === 0 ? options.autoSort ?? true : true;
  const nextHand = arrangeHandAfterAction(
    allTiles.filter((t) => t.uid !== discardUid),
    shouldAutoSort,
    player.deceptiveOrder
  );
  let nextScore = player.score;
  let nextRiichiSticks = state.riichiSticks;
  let nextIsRiichi = player.isRiichi;
  let nextRiichiTurn = player.riichiTurn;

  if (
    declareRiichi &&
    player.melds.length === 0 &&
    !player.isRiichi &&
    player.score >= 1000
  ) {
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
  ) as unknown as [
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

  // 1. ロン優先チェック（全他家）
  for (let offset = 1; offset <= 3; offset++) {
    const checkSeat = ((seat + offset) % 4) as SeatIndex;
    const calls = getAvailableCallsForPlayer(
      baseAfterDiscard,
      checkSeat,
      seat,
      discarded
    );
    if (calls.canRon) {
      if (checkSeat === 0) {
        return {
          ...baseAfterDiscard,
          humanCalls: calls,
          phase: 'call_prompt',
        };
      }
      if (baseAfterDiscard.players[checkSeat].isRiichi || calls.canRon.points >= 5200) {
        return applyWashizuAgari(
          baseAfterDiscard,
          checkSeat,
          seat,
          discarded,
          calls.canRon
        );
      }
    }
  }

  // 2. 人間の鳴き（ポン・チー・カン）チェック（鳴きなしモード時は自動スキップ）
  if (seat !== 0 && !options.humanNoCall) {
    const humanCalls = getAvailableCallsForPlayer(
      baseAfterDiscard,
      0,
      seat,
      discarded
    );
    if (humanCalls.canPon || humanCalls.canDaiminkan || humanCalls.chiOptions.length > 0) {
      return {
        ...baseAfterDiscard,
        humanCalls,
        phase: 'call_prompt',
      };
    }
  }

  // 3. CPUの鳴き判断（役牌ポン・タンヤオ/テンパイ前進時のポン・チー）
  for (let offset = 1; offset <= 3; offset++) {
    const checkSeat = ((seat + offset) % 4) as SeatIndex;
    if (checkSeat === 0) continue;
    const cpu = baseAfterDiscard.players[checkSeat];
    const cpuCalls = getAvailableCallsForPlayer(
      baseAfterDiscard,
      checkSeat,
      seat,
      discarded
    );
    const tid = discarded.typeId;
    const isYakuhai =
      tid >= 31 ||
      tid === state.roundWind ||
      tid === getWashizuSeatWind(checkSeat, state.dealerSeat);

    if (cpuCalls.canPon && (isYakuhai || cpu.melds.length > 0)) {
      return executeCall(baseAfterDiscard, checkSeat, 'pon');
    }

    // すでに役が確定している（役牌副露済み、またはタンヤオ手）ならチーでテンパイ前進
    const hasYakuhaiMeld = cpu.melds.some((m) => {
      const mTid = m.tiles[0].typeId;
      return (
        mTid >= 31 ||
        mTid === state.roundWind ||
        mTid === getWashizuSeatWind(checkSeat, state.dealerSeat)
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
    humanCalls: null,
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
    seed: state.seed,
  });
}
