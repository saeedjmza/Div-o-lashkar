import {
  AIDifficulty,
  BOARD_SIZE,
  Board,
  Coord,
  GameState,
  INITIAL_LASHKAR_COUNT,
  LASHKAR_MIN_THRESHOLD,
  Move,
  PlayerSide,
  THREEFOLD_REPETITION_LIMIT,
} from './types';
import type { StageDefinition } from './stages';

export function isInBounds(row: number, col: number): boolean {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

export function sameCoord(a: Coord | null | undefined, b: Coord | null | undefined): boolean {
  if (!a || !b) return false;
  return a.row === b.row && a.col === b.col;
}

/**
 * In the authentic 5x5 Zavareh Div-o-Lashkar (Alquerque) board:
 * - All adjacent horizontal and vertical points are connected.
 * - Diagonal lines exist only from points where (row + col) is even.
 */
export function hasDiagonals(row: number, col: number): boolean {
  return (row + col) % 2 === 0;
}

export function areConnected(a: Coord, b: Coord): boolean {
  if (!isInBounds(a.row, a.col) || !isInBounds(b.row, b.col)) return false;
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.col - b.col);
  if (dr === 0 && dc === 0) return false;
  if (dr > 1 || dc > 1) return false;
  if (dr === 1 && dc === 1) {
    return hasDiagonals(a.row, a.col) && hasDiagonals(b.row, b.col);
  }
  return true;
}

export function getNeighbors(row: number, col: number): Coord[] {
  const neighbors: Coord[] = [];
  const orthoDirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dr, dc] of orthoDirs) {
    const nr = row + dr;
    const nc = col + dc;
    if (isInBounds(nr, nc)) {
      neighbors.push({ row: nr, col: nc });
    }
  }

  if (hasDiagonals(row, col)) {
    const diagDirs = [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ];
    for (const [dr, dc] of diagDirs) {
      const nr = row + dr;
      const nc = col + dc;
      if (isInBounds(nr, nc)) {
        neighbors.push({ row: nr, col: nc });
      }
    }
  }
  return neighbors;
}

export function createInitialBoard(): Board {
  const board: Board = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => ({ div: false, lashkar: 0 }))
  );

  // 25 Lashkar pieces in 5 stacks of 5 on the first row (row 0)
  for (let col = 0; col < BOARD_SIZE; col++) {
    board[0][col].lashkar = 5;
  }

  // 3 Div pieces on the second row (row 1) as shown in the reference layout
  board[1][0].div = true;
  board[1][1].div = true;
  board[1][4].div = true;

  return board;
}

export function createInitialGameState(): GameState {
  return {
    board: createInitialBoard(),
    turn: 'lashkar',
    moveCount: 0,
    capturedCount: 0,
    winner: null,
    winReason: null,
    lastMove: null,
  };
}

export function createStageGameState(stage: StageDefinition): GameState {
  const board: Board = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => ({ div: false, lashkar: 0 }))
  );

  for (const [r, c] of stage.divs) {
    if (isInBounds(r, c)) board[r][c].div = true;
  }
  for (const [r, c] of stage.lashkars) {
    if (isInBounds(r, c)) board[r][c].lashkar = 1;
  }

  return {
    board,
    turn: 'lashkar',
    moveCount: 0,
    capturedCount: 0,
    winner: null,
    winReason: null,
    lastMove: null,
  };
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => ({ ...cell })));
}

export function countRemainingLashkar(board: Board): number {
  let total = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      total += board[r][c].lashkar;
    }
  }
  return total;
}

export function getLegalMovesForCell(board: Board, side: PlayerSide, from: Coord): Move[] {
  if (!isInBounds(from.row, from.col)) return [];
  const cell = board[from.row][from.col];
  const moves: Move[] = [];

  if (side === 'lashkar') {
    if (cell.lashkar <= 0) return [];
    const neighbors = getNeighbors(from.row, from.col);
    for (const to of neighbors) {
      if (!board[to.row][to.col].div && board[to.row][to.col].lashkar === 0) {
        moves.push({ side: 'lashkar', from, to });
      }
    }
    return moves;
  }

  // Div moves
  if (!cell.div) return [];
  const neighbors = getNeighbors(from.row, from.col);

  for (const neighbor of neighbors) {
    const neighborCell = board[neighbor.row][neighbor.col];
    // 1. Simple step to an empty adjacent connected point
    if (!neighborCell.div && neighborCell.lashkar === 0) {
      moves.push({ side: 'div', from, to: neighbor });
      continue;
    }

    // 2. Jump over an adjacent Lashkar stack onto the immediate empty point along the same line
    if (neighborCell.lashkar > 0) {
      const dr = neighbor.row - from.row;
      const dc = neighbor.col - from.col;
      const land: Coord = { row: neighbor.row + dr, col: neighbor.col + dc };
      if (
        isInBounds(land.row, land.col) &&
        areConnected(neighbor, land) &&
        !board[land.row][land.col].div &&
        board[land.row][land.col].lashkar === 0
      ) {
        moves.push({
          side: 'div',
          from,
          to: land,
          capturedAt: neighbor,
        });
      }
    }
  }

  return moves;
}

export function getAllLegalMoves(board: Board, side: PlayerSide): Move[] {
  const allMoves: Move[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (side === 'lashkar' && board[r][c].lashkar > 0) {
        allMoves.push(...getLegalMovesForCell(board, 'lashkar', { row: r, col: c }));
      } else if (side === 'div' && board[r][c].div) {
        allMoves.push(...getLegalMovesForCell(board, 'div', { row: r, col: c }));
      }
    }
  }
  return allMoves;
}

export function applyMove(state: GameState, move: Move): GameState {
  if (state.winner) return state;

  const nextBoard = cloneBoard(state.board);
  let capturedCount = state.capturedCount;

  if (move.side === 'lashkar') {
    nextBoard[move.from.row][move.from.col].lashkar -= 1;
    nextBoard[move.to.row][move.to.col].lashkar += 1;
  } else {
    nextBoard[move.from.row][move.from.col].div = false;
    nextBoard[move.to.row][move.to.col].div = true;
    if (move.capturedAt) {
      nextBoard[move.capturedAt.row][move.capturedAt.col].lashkar -= 1;
      capturedCount += 1;
    }
  }

  const remainingLashkar = countRemainingLashkar(nextBoard);
  const nextTurn: PlayerSide = state.turn === 'lashkar' ? 'div' : 'lashkar';

  let winner: PlayerSide | null = null;
  let winReason: GameState['winReason'] = null;

  if (remainingLashkar < LASHKAR_MIN_THRESHOLD) {
    winner = 'div';
    winReason = 'lashkar_depleted';
  } else if (nextTurn === 'div') {
    const divMoves = getAllLegalMoves(nextBoard, 'div');
    if (divMoves.length === 0) {
      winner = 'lashkar';
      winReason = 'div_trapped';
    }
  } else {
    const lashkarMoves = getAllLegalMoves(nextBoard, 'lashkar');
    if (lashkarMoves.length === 0) {
      winner = 'div';
      winReason = 'lashkar_blocked';
    }
  }

  return {
    board: nextBoard,
    turn: nextTurn,
    moveCount: state.moveCount + 1,
    capturedCount,
    winner,
    winReason,
    lastMove: move,
  };
}

/**
 * Evaluates board from the perspective of `perspective` (positive is good for `perspective`).
 */
function evaluateBoard(board: Board, perspective: PlayerSide): number {
  const remaining = countRemainingLashkar(board);
  if (remaining < LASHKAR_MIN_THRESHOLD) {
    return perspective === 'div' ? 100000 : -100000;
  }

  const divPositions: Coord[] = [];
  let lashkarAdvanceScore = 0;
  let lashkarCenterScore = 0;
  let spreadPoints = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      if (cell.div) {
        divPositions.push({ row: r, col: c });
      }
      if (cell.lashkar > 0) {
        spreadPoints += 1;
        // Encourage Lashkar to advance downward from row 0 toward rows 1-4
        const advance = r;
        lashkarAdvanceScore += advance * 3.5;
        // Slight preference for diagonal/central intersections
        if (hasDiagonals(r, c)) {
          lashkarCenterScore += 2;
        }
        if (r >= 1 && r <= 3 && c >= 1 && c <= 3) {
          lashkarCenterScore += 3;
        }
      }
    }
  }

  let totalDivMoves = 0;
  let totalDivCaptures = 0;
  let trappedDivs = 0;
  let lowMobilityDivs = 0;
  let divCenterControl = 0;

  for (const pos of divPositions) {
    const moves = getLegalMovesForCell(board, 'div', pos);
    totalDivMoves += moves.length;
    if (moves.length === 0) trappedDivs += 1;
    else if (moves.length === 1) lowMobilityDivs += 1;
    for (const m of moves) {
      if (m.capturedAt) totalDivCaptures += 1;
    }
    if (pos.row >= 1 && pos.row <= 3 && pos.col >= 1 && pos.col <= 3) {
      divCenterControl += 5;
    }
    if (hasDiagonals(pos.row, pos.col)) {
      divCenterControl += 3;
    }
  }

  if (totalDivMoves === 0) {
    return perspective === 'lashkar' ? 100000 : -100000;
  }

  // Score from Div perspective first
  let divScore = 0;
  divScore += (INITIAL_LASHKAR_COUNT - remaining) * 150; // Captures are huge
  divScore += totalDivCaptures * 36; // Threatening immediate captures
  divScore += totalDivMoves * 14; // Mobility
  divScore -= trappedDivs * 105; // Avoid letting a Div get boxed in
  divScore -= lowMobilityDivs * 24;
  divScore += divCenterControl;
  divScore -= spreadPoints * 4.5;
  divScore -= lashkarAdvanceScore * 0.65;
  divScore -= lashkarCenterScore * 0.5;

  return perspective === 'div' ? divScore : -divScore;
}

function orderMoves(moves: Move[]): Move[] {
  return [...moves].sort((a, b) => {
    const aCap = a.capturedAt ? 1 : 0;
    const bCap = b.capturedAt ? 1 : 0;
    if (aCap !== bCap) return bCap - aCap;
    const aCenter = (a.to.row >= 1 && a.to.row <= 3 && a.to.col >= 1 && a.to.col <= 3 ? 2 : 0) + (hasDiagonals(a.to.row, a.to.col) ? 1 : 0);
    const bCenter = (b.to.row >= 1 && b.to.row <= 3 && b.to.col >= 1 && b.to.col <= 3 ? 2 : 0) + (hasDiagonals(b.to.row, b.to.col) ? 1 : 0);
    return bCenter - aCenter;
  });
}

export function serializeBoardState(board: Board, turn: PlayerSide): string {
  let key = '';
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      key += cell.div ? 'D' : String.fromCharCode(97 + cell.lashkar);
    }
  }
  return `${key}:${turn}`;
}

export function buildPositionCounts(
  states: Array<Pick<GameState, 'board' | 'turn'>>
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const s of states) {
    const key = serializeBoardState(s.board, s.turn);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/**
 * Updates position frequency map after a move.
 * Since captures strictly decrease total Lashkar pieces, previous positions can never recur
 * after a capture — resetting the map keeps payloads compact for online matches.
 */
export function advancePositionCounts(
  prevCounts: Record<string, number> | undefined,
  nextState: GameState,
  wasCapture: boolean
): Record<string, number> {
  const key = serializeBoardState(nextState.board, nextState.turn);
  if (wasCapture || !prevCounts) {
    return { [key]: 1 };
  }
  return {
    ...prevCounts,
    [key]: (prevCounts[key] ?? 0) + 1,
  };
}

export function getPositionRepetitionCount(
  counts: Record<string, number> | undefined,
  state: Pick<GameState, 'board' | 'turn'>
): number {
  if (!counts) return 0;
  return counts[serializeBoardState(state.board, state.turn)] ?? 0;
}

export function applyThreefoldRepetitionCheck(
  state: GameState,
  counts: Record<string, number> | undefined
): GameState {
  if (state.winner || state.isDraw) return state;
  const occurrences = getPositionRepetitionCount(counts, state);
  if (occurrences >= THREEFOLD_REPETITION_LIMIT) {
    return {
      ...state,
      winner: null,
      isDraw: true,
      winReason: 'threefold_repetition',
    };
  }
  return state;
}

function getNearestEnemyDistanceScore(board: Board, move: Move, side: PlayerSide): number {
  let minDist = Infinity;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      const isEnemy = side === 'div' ? cell.lashkar > 0 : cell.div;
      if (isEnemy) {
        const d = Math.abs(move.to.row - r) + Math.abs(move.to.col - c);
        if (d < minDist) minDist = d;
      }
    }
  }
  if (!Number.isFinite(minDist)) return 0;
  return (8 - minDist) * 3;
}

function alphabeta(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  maximizingFor: PlayerSide,
  visitedCounts?: Map<string, number>
): number {
  if (state.winner) {
    if (state.winner === maximizingFor) return 200000 - state.moveCount;
    return -200000 + state.moveCount;
  }

  if (depth === 0) {
    return evaluateBoard(state.board, maximizingFor);
  }

  const legalMoves = orderMoves(getAllLegalMoves(state.board, state.turn));
  if (legalMoves.length === 0) {
    return state.turn === maximizingFor ? -150000 : 150000;
  }

  const isMax = state.turn === maximizingFor;
  if (isMax) {
    let value = -Infinity;
    for (const move of legalMoves) {
      const next = applyMove(state, move);
      let childVal = alphabeta(next, depth - 1, alpha, beta, maximizingFor, visitedCounts);
      if (visitedCounts && !next.winner) {
        const visits = visitedCounts.get(serializeBoardState(next.board, next.turn)) ?? 0;
        if (visits > 0) {
          childVal -= Math.min(3, visits) * 75;
        }
      }
      value = Math.max(value, childVal);
      alpha = Math.max(alpha, value);
      if (alpha >= beta) break;
    }
    return value;
  } else {
    let value = Infinity;
    for (const move of legalMoves) {
      const next = applyMove(state, move);
      value = Math.min(value, alphabeta(next, depth - 1, alpha, beta, maximizingFor, visitedCounts));
      beta = Math.min(beta, value);
      if (alpha >= beta) break;
    }
    return value;
  }
}

export function chooseAIMove(
  state: GameState,
  aiSide: PlayerSide,
  difficulty: AIDifficulty = 'medium',
  history: GameState[] = []
): Move | null {
  const legalMoves = getAllLegalMoves(state.board, aiSide);
  if (legalMoves.length === 0) return null;

  // Build position frequency table & recent AI/opponent move history to break loops
  const timeline = [...history, state];
  const visitedCounts = new Map<string, number>();
  const recentAIMoves: Move[] = [];
  const recentOpponentMoves: Move[] = [];

  for (const s of timeline) {
    const key = serializeBoardState(s.board, s.turn);
    visitedCounts.set(key, (visitedCounts.get(key) ?? 0) + 1);
    if (s.lastMove) {
      if (s.lastMove.side === aiSide) {
        recentAIMoves.push(s.lastMove);
      } else {
        recentOpponentMoves.push(s.lastMove);
      }
    }
  }

  const lastAIMove = recentAIMoves[recentAIMoves.length - 1];
  const prevAIMove2 = recentAIMoves[recentAIMoves.length - 2];
  const lastOppMove = recentOpponentMoves[recentOpponentMoves.length - 1];
  const prevOppMove2 = recentOpponentMoves[recentOpponentMoves.length - 2];

  const currentVisits = visitedCounts.get(serializeBoardState(state.board, state.turn)) ?? 1;
  const opponentIsOscillating = Boolean(
    lastOppMove &&
      prevOppMove2 &&
      sameCoord(lastOppMove.from, prevOppMove2.to) &&
      sameCoord(lastOppMove.to, prevOppMove2.from)
  );
  const loopPressure = currentVisits >= 2 || opponentIsOscillating;

  const isDirectReversal = (move: Move): boolean =>
    Boolean(
      lastAIMove &&
        !move.capturedAt &&
        sameCoord(move.from, lastAIMove.to) &&
        sameCoord(move.to, lastAIMove.from)
    );

  const isTwoTurnCycle = (move: Move): boolean =>
    Boolean(
      prevAIMove2 &&
        !move.capturedAt &&
        ((sameCoord(move.from, prevAIMove2.from) && sameCoord(move.to, prevAIMove2.to)) ||
          (lastAIMove &&
            sameCoord(move.from, lastAIMove.to) &&
            sameCoord(move.to, prevAIMove2.from)))
    );

  // Immediate winning move always takes absolute priority
  for (const move of legalMoves) {
    if (applyMove(state, move).winner === aiSide) {
      return move;
    }
  }

  // Easy: casual/random, but still breaks repetition loops when possible
  if (difficulty === 'easy') {
    const annotated = legalMoves.map((move) => {
      const next = applyMove(state, move);
      const visits = visitedCounts.get(serializeBoardState(next.board, next.turn)) ?? 0;
      const revPenalty = isDirectReversal(move) ? 1 : 0;
      const cycPenalty = isTwoTurnCycle(move) ? 1 : 0;
      return {
        move,
        next,
        loopRank: visits * 3 + revPenalty * 2 + cycPenalty,
      };
    });

    const minLoopRank = Math.min(...annotated.map((item) => item.loopRank));
    const freshPool = annotated
      .filter((item) => item.loopRank === minLoopRank)
      .map((item) => item.move);
    const pool = freshPool.length > 0 ? freshPool : legalMoves;

    const captureMoves = pool.filter((m) => Boolean(m.capturedAt));
    if (captureMoves.length > 0 && Math.random() < 0.6) {
      return captureMoves[Math.floor(Math.random() * captureMoves.length)];
    }
    if (Math.random() < 0.35) {
      const scored = pool.map((move) => ({
        move,
        score: evaluateBoard(applyMove(state, move).board, aiSide) + (Math.random() * 40 - 20),
      }));
      scored.sort((a, b) => b.score - a.score);
      return scored[0].move;
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Medium = depth 2, Hard = depth 3 with alpha-beta pruning & repetition avoidance
  const searchDepth = difficulty === 'hard' ? 3 : 2;
  const tieWindow = difficulty === 'hard' ? 0.5 : 8;
  const ordered = orderMoves(legalMoves);

  let bestScore = -Infinity;
  let bestMoves: Move[] = [];

  for (const move of ordered) {
    const afterAI = applyMove(state, move);
    let score = alphabeta(
      afterAI,
      searchDepth - 1,
      -Infinity,
      Infinity,
      aiSide,
      visitedCounts
    );

    if (aiSide === 'div' && move.capturedAt) {
      score += difficulty === 'hard' ? 15 : 22;
    }

    // 1. Strongly penalize revisiting any board state seen earlier in this match
    const nextKey = serializeBoardState(afterAI.board, afterAI.turn);
    const visits = visitedCounts.get(nextKey) ?? 0;
    if (visits === 1) {
      score -= 115;
    } else if (visits === 2) {
      score -= 420;
    } else if (visits >= 3) {
      score -= 1500;
    }

    // 2. Penalize immediately reversing AI's own previous move (without capturing)
    if (isDirectReversal(move)) {
      score -= loopPressure ? 110 : 55;
    }

    // 3. Penalize 2-turn piece oscillation cycles even when distant pieces changed
    if (isTwoTurnCycle(move)) {
      score -= loopPressure ? 95 : 50;
    }

    // 4. When repetition pressure is detected, gently favor progressive moves
    if (loopPressure && !move.capturedAt) {
      if (aiSide === 'lashkar') {
        const fromStack = state.board[move.from.row][move.from.col].lashkar;
        if (fromStack > 1) {
          score += 18; // Deploy fresh Lashkar from reserve stack
        }
        score += (move.to.row - move.from.row) * 8;
        score += getNearestEnemyDistanceScore(state.board, move, 'lashkar');
      } else {
        score += getNearestEnemyDistanceScore(state.board, move, 'div');
      }
    }

    if (score > bestScore + tieWindow) {
      bestScore = score;
      bestMoves = [move];
    } else if (Math.abs(score - bestScore) <= tieWindow) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

/**
 * Bounded exact survival check for defending Div in Stage Mode when Lashkar has <= 2 moves left.
 */
function canLashkarWinWithin(
  state: GameState,
  lashkarMovesLeft: number,
  nodes: { count: number }
): boolean {
  if (state.winner === 'lashkar') return true;
  if (state.winner === 'div') return false;
  if (state.turn === 'lashkar' && lashkarMovesLeft <= 0) return false;
  if (nodes.count > 2500) return false;
  nodes.count += 1;

  const legal = getAllLegalMoves(state.board, state.turn);
  if (legal.length === 0) return state.turn === 'div';

  if (state.turn === 'lashkar') {
    for (const m of legal) {
      if (canLashkarWinWithin(applyMove(state, m), lashkarMovesLeft - 1, nodes)) {
        return true;
      }
    }
    return false;
  } else {
    for (const m of legal) {
      if (!canLashkarWinWithin(applyMove(state, m), lashkarMovesLeft, nodes)) {
        return false;
      }
    }
    return true;
  }
}

/**
 * Smart defending Div AI for Stage Mode: tries to survive past `lashkarMovesRemaining`,
 * prioritizes winning captures, and resists boxing in using depth-3 alpha-beta.
 */
export function chooseStageDivMove(
  state: GameState,
  lashkarMovesRemaining: number
): Move | null {
  const legalMoves = getAllLegalMoves(state.board, 'div');
  if (legalMoves.length === 0) return null;

  const ordered = orderMoves(legalMoves);

  // 1. Immediate win check
  for (const m of ordered) {
    const next = applyMove(state, m);
    if (next.winner === 'div') return m;
  }

  // 2. If few moves remain, check if any move strictly survives Lashkar's remaining budget
  if (lashkarMovesRemaining <= 2) {
    const survivingMoves: Move[] = [];
    for (const m of ordered) {
      const next = applyMove(state, m);
      if (!canLashkarWinWithin(next, lashkarMovesRemaining, { count: 0 })) {
        survivingMoves.push(m);
      }
    }
    if (survivingMoves.length > 0) {
      // Pick the highest-rated surviving move
      let best = survivingMoves[0];
      let bestEval = -Infinity;
      for (const m of survivingMoves) {
        const sc = evaluateBoard(applyMove(state, m).board, 'div') + (m.capturedAt ? 25 : 0);
        if (sc > bestEval) {
          bestEval = sc;
          best = m;
        }
      }
      return best;
    }
  }

  // 3. Depth-3 alpha-beta search maximizing Div survival/captures
  let bestScore = -Infinity;
  let bestMoves: Move[] = [];

  for (const move of ordered) {
    const afterDiv = applyMove(state, move);
    let score = alphabeta(afterDiv, 2, -Infinity, Infinity, 'div');
    if (move.capturedAt) score += 20;

    if (score > bestScore + 0.5) {
      bestScore = score;
      bestMoves = [move];
    } else if (Math.abs(score - bestScore) <= 0.5) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianNumber(num: number): string {
  return String(num)
    .split('')
    .map((ch) => (ch >= '0' && ch <= '9' ? PERSIAN_DIGITS[Number(ch)] : ch))
    .join('');
}
