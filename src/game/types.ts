export type PlayerSide = 'lashkar' | 'div';

export type GameMode = 'local' | 'ai' | 'stages' | 'online';

export type AIDifficulty = 'easy' | 'medium' | 'hard';

export interface Coord {
  row: number;
  col: number;
}

export interface CellState {
  div: boolean;
  lashkar: number;
}

export type Board = CellState[][];

export interface Move {
  side: PlayerSide;
  from: Coord;
  to: Coord;
  /** For Div capture jumps, the jumped cell containing at least 1 Lashkar piece */
  capturedAt?: Coord;
}

export type WinReason =
  | 'div_trapped'
  | 'lashkar_depleted'
  | 'lashkar_blocked'
  | 'opponent_forfeit'
  | 'threefold_repetition';

export interface GameState {
  board: Board;
  turn: PlayerSide;
  moveCount: number;
  capturedCount: number;
  winner: PlayerSide | null;
  isDraw?: boolean;
  winReason: WinReason | null;
  lastMove: Move | null;
}

export interface StageBestRecord {
  stageId: number;
  bestMoves: number;
  bestTimeSeconds?: number;
  score?: number;
  stars: 1 | 2 | 3;
  playerName: string;
  updatedAt: number;
}

export interface CompetitiveBestRecord {
  id: string;
  playerName: string;
  mode: 'ai' | 'local';
  side: PlayerSide;
  difficulty?: AIDifficulty;
  moves: number;
  durationSeconds?: number;
  score?: number;
  isDraw?: boolean;
  lashkarRemaining: number;
  capturedCount: number;
  createdAt: number;
}

export interface RecordsStore {
  unlockedStageId: number;
  stageBest: Record<number, StageBestRecord>;
  competitiveRecords: CompetitiveBestRecord[];
}

export const BOARD_SIZE = 5;
export const INITIAL_LASHKAR_COUNT = 25;
export const LASHKAR_MIN_THRESHOLD = 10;
export const THREEFOLD_REPETITION_LIMIT = 3;
