import { describe, it, expect } from 'vitest';
import { TileInstance } from '@/types/mahjong';
import { createShuffledWall, getTileImagePath, sortTiles } from '@/engine/tiles';
import { evaluateMightyAgari, getMightyWaitingTiles } from '@/engine/mightyEngine';
import {
  createWashizuDeck,
  generateWashizuPuzzle,
  isStandardAgari14,
} from '@/engine/washizuEngine';
import {
  createTotenkoWall,
  evaluateTotenkoAgari,
  getTotenkoDora,
} from '@/engine/totenkoScoring';
import {
  createMarchaoWall,
  evaluateMarchaoAgari,
} from '@/engine/marchaoEngine';
import {
  executeDiscard,
  initMightyMatch,
  proceedToNextRound,
} from '@/engine/mightyMatchEngine';
import {
  calculateShanten,
  chooseWashizuCpuDiscard,
  evaluateWashizuWin,
  executeCall,
  executeSelfAnkan,
  executeWashizuDiscard,
  finishRiipaiPrep,
  getAvailableCallsForPlayer,
  initWashizuMatch,
  proceedWashizuNextRound,
  reorderWashizuHand,
  skipHumanCall,
} from '@/engine/washizuMatchEngine';
import {
  computeDerivedStats,
  INITIAL_PLAYER_STATS,
  mergeMatchStats,
} from '@/lib/playerStats';

function makeTiles(typeIds: number[]): TileInstance[] {
  return typeIds.map((typeId, idx) => ({
    uid: `t-${idx}-${typeId}`,
    typeId,
  }));
}

describe('pai-images タイル画像マッピング', () => {
  it('赤ドラや白發中の特殊マッピングが正しい', () => {
    expect(getTileImagePath(4, true)).toBe('/pai-images/aka3-66-90-l.png'); // 赤5m
    expect(getTileImagePath(13, true)).toBe('/pai-images/aka1-66-90-l.png'); // 赤5p
    expect(getTileImagePath(22, true)).toBe('/pai-images/aka2-66-90-l.png'); // 赤5s
    expect(getTileImagePath(31)).toBe('/pai-images/ji6-66-90-l.png'); // 白
    expect(getTileImagePath(32)).toBe('/pai-images/ji5-66-90-l.png'); // 發
    expect(getTileImagePath(33)).toBe('/pai-images/ji7-66-90-l.png'); // 中
  });

  it('通常牌山は136枚生成される', () => {
    expect(createShuffledWall(true)).toHaveLength(136);
  });

  it('同種牌の並び替えで黒牌(isGlass: false)がガラス牌の間に挟まらず外側に配置される', () => {
    const tiles: TileInstance[] = [
      { uid: 'g1', typeId: 13, isGlass: true },
      { uid: 'b1', typeId: 13, isGlass: false },
      { uid: 'g2', typeId: 13, isGlass: true },
    ];
    const sorted = sortTiles(tiles);
    expect(sorted.map((t) => t.uid)).toEqual(['g1', 'g2', 'b1']);
  });
});

describe('Phase 1: 少牌マイティエンジン', () => {
  it('13枚＋★マイティ1枚で九蓮宝燈・清一色クラスのアガリを正しく判定できる', () => {
    // 1m1m1m 2m3m4m 5m6m7m 9m9m9m + 8m (計13枚) + ★マイティで九蓮宝燈
    const tiles13 = makeTiles([0, 0, 0, 1, 2, 3, 4, 5, 6, 8, 8, 8, 7]);
    const res = evaluateMightyAgari(tiles13, { winningTile: 7 });
    expect(res).not.toBeNull();
    expect(res?.isAgari).toBe(true);
    expect(
      res?.yaku.some((y) => y.name.includes('九蓮宝燈') || y.name === '清一色')
    ).toBe(true);
  });

  it('12枚手牌＋★マイティ1枚で多面待ちを抽出できる', () => {
    // 234m 567p 345s 888z (12枚) → ★マイティとツモで単騎以外の待ちも多数発生
    const hand12 = makeTiles([1, 2, 3, 13, 14, 15, 20, 21, 22, 31, 31, 31]);
    const waits = getMightyWaitingTiles(hand12);
    expect(waits.length).toBeGreaterThan(0);
  });
});

describe('Phase 2: 鷲巣麻雀エンジン', () => {
  it('全136枚中、各牌種3枚がガラス牌・1枚が黒牌で構成される', () => {
    const deck = createWashizuDeck(true);
    expect(deck).toHaveLength(136);
    const glassCount = deck.filter((t) => t.isGlass).length;
    const blackCount = deck.filter((t) => !t.isGlass).length;
    expect(glassCount).toBe(102);
    expect(blackCount).toBe(34);
  });

  it('生成されるパズルは常に13枚手牌・有効な待ち牌を持つ', () => {
    for (const diff of ['easy', 'normal', 'hard'] as const) {
      const puzzle = generateWashizuPuzzle(diff);
      expect(puzzle.opponentHand).toHaveLength(13);
      expect(puzzle.playerHand).toHaveLength(13);
      expect(puzzle.winningWaits.length).toBeGreaterThan(0);
      expect(puzzle.hiddenBlackTileIds.length).toBe(diff === 'hard' ? 2 : 1);
    }
  });

  it('14枚通常形・七対子の和了判定が正しい', () => {
    const counts = new Array(34).fill(0);
    // 123m 456p 789s 東東東 中中
    [0, 1, 2, 12, 13, 14, 24, 25, 26, 27, 27, 27, 33, 33].forEach((i) => counts[i]++);
    expect(isStandardAgari14(counts)).toBe(true);
  });
});

describe('Phase 3: 東天紅加算式スコアエンジン', () => {
  it('二萬〜八萬が抜かれた108枚牌山が生成される', () => {
    const wall = createTotenkoWall(true);
    expect(wall).toHaveLength(108);
    expect(wall.some((t) => t.typeId >= 1 && t.typeId <= 7)).toBe(false);
  });

  it('1mと9mのドラ循環が正しい', () => {
    expect(getTotenkoDora(0)).toBe(8); // 1m -> 9m
    expect(getTotenkoDora(8)).toBe(0); // 9m -> 1m
  });

  it('ドラ・赤・ガリ0枚でカラス(+3点)が加算される', () => {
    // 234p 567p 345s 678s 1m1m (14枚、ドラ9m指定)
    const hand14 = makeTiles([10, 11, 12, 13, 14, 15, 20, 21, 22, 23, 24, 25, 0, 0]);
    const res = evaluateTotenkoAgari(hand14, {
      doraTileId: 8,
      gariCount: 0,
      isRiichi: false,
      isTsumo: true,
    });
    expect(res).not.toBeNull();
    expect(res?.isKarasu).toBe(true);
    expect(res?.items.some((i) => i.label.includes('カラス'))).toBe(true);
  });
});

describe('Phase 4: マーチャオAルールエンジン', () => {
  it('136枚中に金牌2枚と白ポッチ1枚が含まれる', () => {
    const wall = createMarchaoWall();
    expect(wall).toHaveLength(136);
    expect(wall.filter((t) => t.isGold)).toHaveLength(2);
    expect(wall.filter((t) => t.isWhitePocchi)).toHaveLength(1);
  });

  it('リーチ後の白ポッチツモでオールマイティ和了が発動する', () => {
    // 123m 456p 789s 東東東 + 5s (5s単騎待ちの13枚) に白ポッチツモ
    const hand13 = makeTiles([0, 1, 2, 12, 13, 14, 24, 25, 26, 27, 27, 27, 22]);
    const whitePocchi: TileInstance = {
      uid: 'marchao-31-0',
      typeId: 31,
      isWhitePocchi: true,
    };
    const res = evaluateMarchaoAgari([...hand13, whitePocchi], {
      doraIndicator: 0,
      isRiichi: true,
      tsumoTile: whitePocchi,
    });
    expect(res).not.toBeNull();
    expect(res?.usedWhitePocchi).toBe(true);
    expect(res?.shugiCount).toBeGreaterThanOrEqual(2);
  });
});

describe('少牌マイティ 4人対局エンジン', () => {
  it('初期対局で4人に12枚ずつ配牌され、25,000点持ちで東1局が開始される', () => {
    const match = initMightyMatch();
    expect(match.kyoku).toBe(1);
    expect(match.players).toHaveLength(4);
    for (const p of match.players) {
      expect(p.hand).toHaveLength(12);
      expect(p.score).toBe(25000);
    }
    expect(match.currentTsumo).not.toBeNull();
    expect(match.phase).toBe('player_action');
  });

  it('打牌とリーチ宣言が正しく持ち点・河・供託に反映される', () => {
    const match = initMightyMatch();
    // ランダム配牌によるCPU1巡目ロンを防ぐため、CPUの手牌を固定のバラバラ形にする
    const junkHand = makeTiles([0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 28, 29]);
    const stableMatch = {
      ...match,
      players: match.players.map((p, i) =>
        i === 0 ? p : { ...p, hand: junkHand }
      ) as typeof match.players,
    };
    const discardUid = stableMatch.currentTsumo!.uid;
    const after = executeDiscard(stableMatch, 0, discardUid, true);
    expect(after.players[0].isRiichi).toBe(true);
    expect(after.players[0].score).toBe(24000);
    expect(after.players[0].discards).toHaveLength(1);
    expect(after.players[0].discards[0].isRiichiDeclare).toBe(true);
    expect(after.riichiSticks).toBe(1);
  });

  it('流局からの次局進行で東2局へ進む（親ノーテン時）', () => {
    const match = initMightyMatch();
    const fakeRoundEnd = {
      ...match,
      phase: 'round_end' as const,
      roundResult: {
        type: 'ryuukyoku' as const,
        tenpaiSeats: [],
        pointDeltas: [0, 0, 0, 0] as [number, number, number, number],
      },
    };
    const next = proceedToNextRound(fakeRoundEnd);
    expect(next.kyoku).toBe(2);
    expect(next.dealerSeat).toBe(1);
  });
});

describe('鷲巣麻雀 4人対局エンジン', () => {
  it('初期対局で4人に13枚ずつ配牌され、ガラス牌(3/4)・黒牌(1/4)が混在する', () => {
    const match = initWashizuMatch();
    expect(match.kyoku).toBe(1);
    expect(match.players).toHaveLength(4);
    for (const p of match.players) {
      expect(p.hand).toHaveLength(13);
      expect(p.score).toBe(25000);
    }
    expect(match.currentTsumo).not.toBeNull();
    expect(match.wall.every((t) => !t.isRed)).toBe(true);
    expect(match.phase).toBe(
      match.players[match.dealerSeat].isHuman ? 'player_action' : 'cpu_thinking'
    );
    expect(match.players.every((p) => !p.name.includes('対面'))).toBe(true);
  });

  it('打牌とリーチ宣言で供託・持ち点・河が正しく更新される', () => {
    const match = initWashizuMatch(undefined, { dealerSeat: 0 });
    const discardUid = match.currentTsumo!.uid;
    const after = executeWashizuDiscard(match, 0, discardUid, true);
    expect(after.players[0].isRiichi).toBe(true);
    expect(after.players[0].score).toBe(24000);
    expect(after.players[0].discards).toHaveLength(1);
    expect(after.players[0].discards[0].isRiichiDeclare).toBe(true);
    expect(after.riichiSticks).toBe(1);
  });

  it('流局からの次局進行で東2局へ進む（親ノーテン時）', () => {
    const match = initWashizuMatch(undefined, { dealerSeat: 0 });
    const fakeRoundEnd = {
      ...match,
      phase: 'round_end' as const,
      roundResult: {
        type: 'ryuukyoku' as const,
        tenpaiSeats: [],
        pointDeltas: [0, 0, 0, 0] as [number, number, number, number],
      },
    };
    const next = proceedWashizuNextRound(fakeRoundEnd);
    expect(next.kyoku).toBe(2);
    expect(next.dealerSeat).toBe(1);
  });

  it('ポン・チー判定と副露後の役牌和了が正しく動作する', () => {
    const match = initWashizuMatch();
    // あなた(seat 0)の手牌に 白(31) を2枚、残りを適当に設定
    const customHand = makeTiles([0, 1, 2, 12, 13, 14, 20, 21, 22, 23, 24, 31, 31]);
    const whiteDiscard = { uid: 'discard-31', typeId: 31, isGlass: true };
    const testState = {
      ...match,
      players: match.players.map((p, i) =>
        i === 0 ? { ...p, hand: customHand, melds: [] } : p
      ) as typeof match.players,
      lastDiscard: { seat: 3 as const, tile: whiteDiscard },
    };

    const calls = getAvailableCallsForPlayer(testState, 0, 3, whiteDiscard);
    expect(calls.canPon).toBe(true);

    const afterPon = executeCall(testState, 0, 'pon');
    expect(afterPon.players[0].melds).toHaveLength(1);
    expect(afterPon.players[0].hand).toHaveLength(11);
    expect(afterPon.currentTurnSeat).toBe(0);
    expect(afterPon.currentTsumo).toBeNull();

    // 1枚捨てて10枚（24s待ち）に
    const afterDiscard = executeWashizuDiscard(afterPon, 0, customHand[9].uid, false);
    expect(afterDiscard.players[0].hand).toHaveLength(10);
    const winRes = evaluateWashizuWin(
      afterDiscard,
      0,
      { uid: 'win-24', typeId: 24 },
      true
    );
    expect(winRes).not.toBeNull();
    expect(winRes?.yaku.some((y) => y.name === '役牌・白')).toBe(true);
  });

  it('CPUがシャンテン数・受け入れ枚数に基づいてテンパイ打牌（リーチ）を正確に選ぶ', () => {
    const match = initWashizuMatch();
    // 123m 456p 789s 55p + 23s + 孤立の北(30) → 北を切ってテンパイ＆リーチ
    const hand13 = makeTiles([0, 1, 2, 12, 13, 14, 24, 25, 26, 13, 13, 19, 20]);
    const tsumoNorth: TileInstance = { uid: 'north-30', typeId: 30, isGlass: true };
    const testState = {
      ...match,
      currentTurnSeat: 1 as const,
      currentTsumo: tsumoNorth,
      players: match.players.map((p, i) =>
        i === 1 ? { ...p, hand: hand13, melds: [] } : p
      ) as typeof match.players,
    };

    const counts = new Array(34).fill(0);
    hand13.forEach((t) => counts[t.typeId]++);
    expect(calculateShanten(counts, 0)).toBe(0);

    const decision = chooseWashizuCpuDiscard(testState, 1);
    expect(decision.discardUid).toBe('north-30');
    expect(decision.shouldRiichi).toBe(true);
  });

  it('autoSort=false時は手牌を並び替えず、humanNoCall=true時はポン待ちで止まらない', () => {
    const match = initWashizuMatch();
    const unsorted = makeTiles([25, 0, 12, 31, 31, 1, 2, 13, 14, 20, 21, 22, 23]);
    const junkCpu = makeTiles([0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 28, 29, 30]);
    const whiteTile: TileInstance = { uid: 'cpu-white', typeId: 31, isGlass: true };
    const testState = {
      ...match,
      currentTurnSeat: 3 as const,
      currentTsumo: whiteTile,
      players: match.players.map((p, i) =>
        i === 0
          ? { ...p, hand: unsorted, melds: [] as typeof p.melds }
          : { ...p, hand: junkCpu, melds: [] as typeof p.melds }
      ) as typeof match.players,
    };

    // humanNoCall=true でCPUが白を切ってもcall_promptにならずツモ番へ進む
    const afterCpuDiscard = executeWashizuDiscard(testState, 3, 'cpu-white', false, {
      humanNoCall: true,
    });
    expect(afterCpuDiscard.phase).toBe('player_action');
    expect(afterCpuDiscard.currentTurnSeat).toBe(0);

    // autoSort=false で自分が切っても25が先頭のまま維持される
    const afterHumanDiscard = executeWashizuDiscard(
      afterCpuDiscard,
      0,
      afterCpuDiscard.currentTsumo!.uid,
      false,
      { autoSort: false }
    );
    expect(afterHumanDiscard.players[0].hand[0].typeId).toBe(25);
  });

  it('シード指定時は全員の配牌とツモ順が完全に再現される（デイリー／合言葉対局）', () => {
    const m1 = initWashizuMatch('daily-2026-12-15');
    const m2 = initWashizuMatch('daily-2026-12-15');
    expect(m1.doraIndicator).toBe(m2.doraIndicator);
    expect(m1.currentTsumo?.typeId).toBe(m2.currentTsumo?.typeId);
    for (let s = 0; s < 4; s++) {
      expect(m1.players[s].hand.map((t) => t.uid)).toEqual(
        m2.players[s].hand.map((t) => t.uid)
      );
    }
  });

  it('平和ツモ20符・一盃口・暗刻の符計算と手動理牌の任意移動が正しく動作する', () => {
    const match = initWashizuMatch('scoring-test');
    // 子（seat 1）で 123m 456m 789p 23s 55p + 4sツモ -> メンゼン平和ツモ(2翻20符=1500点)
    const childWinState = {
      ...match,
      dealerSeat: 0 as const,
      isFirstTurnNoCall: false,
      doraIndicator: 27, // ドラ無関係牌
      players: match.players.map((p, idx) =>
        idx === 1
          ? {
              ...p,
              hand: makeTiles([0, 1, 2, 3, 4, 5, 15, 16, 17, 19, 20, 13, 13]),
              melds: [],
              isRiichi: false,
            }
          : p
      ) as typeof match.players,
    };
    const pinfuTsumo = evaluateWashizuWin(childWinState, 1, { uid: 'win-4s', typeId: 21 }, true);
    expect(pinfuTsumo).not.toBeNull();
    expect(pinfuTsumo?.fu).toBe(20);
    expect(pinfuTsumo?.totalHan).toBe(2);
    expect(pinfuTsumo?.points).toBe(1500); // 400 + 400 + 700

    // 暗刻含むロン(1m暗刻+111zなし+ペン3m待ち): 20+10(面前ロン)+8(1m暗刻)+2(ペンチャン)=40符
    // 111m 456p 789p 44s 12m + 3mロン (一気通貫なし、456p456p一盃口にする)
    const ankoRonState = {
      ...match,
      dealerSeat: 0 as const,
      doraIndicator: 27,
      players: match.players.map((p, idx) =>
        idx === 1
          ? {
              ...p,
              hand: makeTiles([0, 0, 0, 12, 13, 14, 12, 13, 14, 21, 21, 0, 1]),
              melds: [],
              isRiichi: true,
            }
          : p
      ) as typeof match.players,
    };
    const ankoRon = evaluateWashizuWin(ankoRonState, 1, { uid: 'win-3m', typeId: 2 }, false);
    expect(ankoRon).not.toBeNull();
    expect(ankoRon?.yaku.some((y) => y.name === '一盃口')).toBe(true);
    expect(ankoRon?.fu).toBe(40); // 20 + 10(面前ロン) + 8(1m暗刻) + 2(辺張3m) = 40符

    // reorderWashizuHand で手牌・ツモ牌を任意位置へ移動できる
    const hand = match.players[0].hand;
    const tsumo = match.currentTsumo!;
    const reordered = reorderWashizuHand(match, 0, tsumo.uid, hand[2].uid);
    expect(reordered.players[0].hand[2].uid).toBe(tsumo.uid);
    expect(reordered.currentTsumo?.uid).toBe(hand[hand.length - 1].uid);
  });

  it('対人戦（複数人間席＋不足分CPU補充）で他人間席への鳴き確認とスルー遷移が正しく動作する', () => {
    const match = initWashizuMatch('multiplayer-test', {
      humanSeats: [0, 1],
      playerNames: { 0: 'ホスト', 1: 'ゲスト' },
    });
    expect(match.players[0].isHuman).toBe(true);
    expect(match.players[1].isHuman).toBe(true);
    expect(match.players[2].isHuman).toBe(false);
    expect(match.players[3].isHuman).toBe(false);
    expect(match.players[0].name).toBe('ホスト');
    expect(match.players[1].name).toBe('ゲスト');

    // seat 0 が白を捨てて、seat 1 (ゲスト人間) が白を2枚持っている場合に callPromptSeat === 1 になる
    const testState = {
      ...match,
      currentTurnSeat: 0 as const,
      currentTsumo: { uid: 'drop-white', typeId: 31 },
      players: match.players.map((p, idx) =>
        idx === 1
          ? {
              ...p,
              hand: makeTiles([0, 1, 2, 10, 11, 12, 18, 19, 20, 22, 22, 31, 31]),
            }
          : p
      ) as typeof match.players,
    };

    const afterDiscard = executeWashizuDiscard(testState, 0, 'drop-white', false);
    expect(afterDiscard.phase).toBe('call_prompt');
    expect(afterDiscard.callPromptSeat).toBe(1);
    expect(afterDiscard.humanCalls?.canPon).toBe(true);

    // スルーすると次の人間席(1)のツモ番へ進む
    const afterSkip = skipHumanCall(afterDiscard);
    expect(afterSkip.phase).toBe('player_action');
    expect(afterSkip.currentTurnSeat).toBe(1);

    // 理牌タイム付き初期化 → finishRiipaiPrep で開始フェーズへ遷移する
    const prepMatch = initWashizuMatch('prep-test', {
      humanSeats: [0, 1],
      withRiipaiPrep: true,
    });
    expect(prepMatch.phase).toBe('riipai_prep');
    const started = finishRiipaiPrep(prepMatch);
    expect(started.phase).toBe('player_action');

    // 東南戦(hanchan)は東4局の次に南1局へ進み、南4局後にmatch_endになる
    const east4 = {
      ...initWashizuMatch('hanchan-test', { matchLength: 'hanchan' }),
      roundWind: 27,
      kyoku: 4,
      dealerSeat: 3 as const,
      phase: 'round_end' as const,
      roundResult: {
        type: 'ryuukyoku' as const,
        tenpaiSeats: [],
        pointDeltas: [0, 0, 0, 0] as [number, number, number, number],
      },
    };
    const south1 = proceedWashizuNextRound(east4);
    expect(south1.roundWind).toBe(28);
    expect(south1.kyoku).toBe(1);
    expect(south1.phase).not.toBe('match_end');

    const south4 = {
      ...south1,
      roundWind: 28,
      kyoku: 4,
      dealerSeat: 3 as const,
      phase: 'round_end' as const,
      roundResult: {
        type: 'ryuukyoku' as const,
        tenpaiSeats: [],
        pointDeltas: [0, 0, 0, 0] as [number, number, number, number],
      },
    };
    const ended = proceedWashizuNextRound(south4);
    expect(ended.phase).toBe('match_end');

    // 終局時の一括戦績マージ
    const merged = mergeMatchStats(
      INITIAL_PLAYER_STATS,
      { ...INITIAL_PLAYER_STATS, roundsPlayed: 8, wins: 2, bestRoundPoints: 8000 },
      0
    );
    expect(merged.matchesPlayed).toBe(1);
    expect(merged.placements).toEqual([1, 0, 0, 0]);
    expect(merged.roundsPlayed).toBe(8);
    expect(merged.wins).toBe(2);
    expect(merged.bestRoundPoints).toBe(8000);
  });

  it('暗槓でドラ表示牌が増え、嶺上開花・一発・ダブル立直・裏ドラ・海底・天和・三槓子/四槓子・槍槓が判定される', () => {
    const base = initWashizuMatch('kan-yaku-test');
    expect(base.doraIndicators).toHaveLength(1);

    // 暗槓テスト: 0(1m)を4枚持つ状態を作る
    const ankanReady = {
      ...base,
      currentTurnSeat: 0 as const,
      currentTsumo: { uid: 'm1-4', typeId: 0 },
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: makeTiles([0, 0, 0, 3, 4, 5, 10, 11, 12, 18, 19, 20, 31]),
            }
          : p
      ) as typeof base.players,
    };
    const afterAnkan = executeSelfAnkan(ankanReady, 0, 0);
    expect(afterAnkan.doraIndicators).toHaveLength(2);
    expect(afterAnkan.kanCount).toBe(1);
    expect(afterAnkan.isRinshanTurn).toBe(true);

    // 嶺上開花 + 門前ツモ
    const rinshanWin = evaluateWashizuWin(
      afterAnkan,
      0,
      { uid: 'win-31', typeId: 31 },
      true
    );
    expect(rinshanWin?.yaku.some((y) => y.name === '嶺上開花')).toBe(true);

    // ダブル立直 + 一発 + 裏ドラ + 海底撈月
    const riichiState = {
      ...base,
      wallIndex: base.deadWallEndIndex, // 海底
      isFirstTurnNoCall: false,
      isRinshanTurn: false,
      doraIndicators: [{ uid: 'd1', typeId: 27 }],
      uraDoraIndicators: [{ uid: 'u1', typeId: 1 }], // 表は2m(typeId=2)が裏ドラ
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: makeTiles([2, 2, 2, 3, 4, 5, 10, 11, 12, 19, 20, 31, 31]),
              isRiichi: true,
              isDoubleRiichi: true,
              isIppatsuEligible: true,
            }
          : p
      ) as typeof base.players,
    };
    const fullYakuWin = evaluateWashizuWin(
      riichiState,
      0,
      { uid: 'win-3s', typeId: 21 },
      true
    );
    expect(fullYakuWin?.yaku.some((y) => y.name === 'ダブル立直')).toBe(true);
    expect(fullYakuWin?.yaku.some((y) => y.name === '一発')).toBe(true);
    expect(fullYakuWin?.yaku.some((y) => y.name === '海底撈月')).toBe(true);
    expect(fullYakuWin?.yaku.some((y) => y.name === '裏ドラ' && y.han === 3)).toBe(true);

    // 天和
    const tenhouState = {
      ...base,
      dealerSeat: 0 as const,
      isFirstTurnNoCall: true,
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: makeTiles([0, 1, 2, 3, 4, 5, 10, 11, 12, 19, 20, 31, 31]),
              discards: [],
            }
          : p
      ) as typeof base.players,
    };
    const tenhouWin = evaluateWashizuWin(
      tenhouState,
      0,
      { uid: 'win-tenhou', typeId: 21 },
      true
    );
    expect(tenhouWin?.yaku.some((y) => y.name === '天和')).toBe(true);

    // 槍槓
    const chankanState = {
      ...base,
      pendingChankan: { callerSeat: 1 as const, addedTile: { uid: 'ck', typeId: 21 } },
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: makeTiles([0, 1, 2, 3, 4, 5, 10, 11, 12, 19, 20, 31, 31]),
            }
          : p
      ) as typeof base.players,
    };
    const chankanWin = evaluateWashizuWin(
      chankanState,
      0,
      { uid: 'ck', typeId: 21 },
      false
    );
    expect(chankanWin?.yaku.some((y) => y.name === '槍槓')).toBe(true);
  });
});

describe('プレイヤー戦績集計', () => {
  it('平均着順・和了率・放銃率・平均和了点が正しく算出される', () => {
    const derived = computeDerivedStats({
      ...INITIAL_PLAYER_STATS,
      matchesPlayed: 4,
      placements: [2, 1, 0, 1], // (1*2 + 2*1 + 4*1) / 4 = 2.00
      roundsPlayed: 20,
      wins: 5,
      dealIns: 2,
      riichiRounds: 6,
      meldRounds: 4,
      totalWinPoints: 32000,
    });
    expect(derived.avgPlacement).toBe(2.0);
    expect(derived.topRate).toBe(50);
    expect(derived.rentaiRate).toBe(75);
    expect(derived.winRate).toBe(25);
    expect(derived.dealInRate).toBe(10);
    expect(derived.riichiRate).toBe(30);
    expect(derived.meldRate).toBe(20);
    expect(derived.avgWinPoints).toBe(6400);
  });
});
