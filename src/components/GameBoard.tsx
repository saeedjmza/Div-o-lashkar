import React, { useState } from 'react';
import { BOARD_SIZE, Board, Coord, Move, PlayerSide } from '../game/types';
import { sameCoord, toPersianNumber } from '../game/engine';

interface GameBoardProps {
  board: Board;
  turn: PlayerSide;
  moveCount: number;
  selected: Coord | null;
  legalMovesFromSelected: Move[];
  lastMove: Move | null;
  disabled: boolean;
  isStageMode?: boolean;
  onSelectCell: (coord: Coord) => void;
}

const PAD = 60;
const STEP = 95;
const VIEWBOX_SIZE = 500; // 60 + 4 * 95 + 60 = 500

function coordToSvg(row: number, col: number): { x: number; y: number } {
  return {
    x: PAD + col * STEP,
    y: PAD + row * STEP,
  };
}

function coordToPercent(row: number, col: number): { left: string; top: string } {
  const { x, y } = coordToSvg(row, col);
  return {
    left: `${(x / VIEWBOX_SIZE) * 100}%`,
    top: `${(y / VIEWBOX_SIZE) * 100}%`,
  };
}

const DIAGONAL_SEGMENTS: Array<[Coord, Coord]> = [
  [{ row: 0, col: 0 }, { row: 4, col: 4 }],
  [{ row: 0, col: 4 }, { row: 4, col: 0 }],
  [{ row: 0, col: 2 }, { row: 2, col: 0 }],
  [{ row: 0, col: 2 }, { row: 2, col: 4 }],
  [{ row: 2, col: 0 }, { row: 4, col: 2 }],
  [{ row: 2, col: 4 }, { row: 4, col: 2 }],
];

export const GameBoard: React.FC<GameBoardProps> = ({
  board,
  turn,
  moveCount,
  selected,
  legalMovesFromSelected,
  lastMove,
  disabled,
  isStageMode = false,
  onSelectCell,
}) => {
  const [hoveredTarget, setHoveredTarget] = useState<Coord | null>(null);

  const hoveredMove = hoveredTarget
    ? legalMovesFromSelected.find((m) => sameCoord(m.to, hoveredTarget))
    : undefined;

  // Compute shortened arrow endpoints so the arrowhead sits cleanly right before the destination piece
  const arrowPoints = (() => {
    if (!lastMove) return null;
    const pFrom = coordToSvg(lastMove.from.row, lastMove.from.col);
    const pTo = coordToSvg(lastMove.to.row, lastMove.to.col);
    const dx = pTo.x - pFrom.x;
    const dy = pTo.y - pFrom.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return null;
    const trimEnd = 24;
    const trimStart = 12;
    const ratioStart = Math.min(0.25, trimStart / len);
    const ratioEnd = Math.max(0.55, (len - trimEnd) / len);
    return {
      x1: pFrom.x + dx * ratioStart,
      y1: pFrom.y + dy * ratioStart,
      x2: pFrom.x + dx * ratioEnd,
      y2: pFrom.y + dy * ratioEnd,
      originX: pFrom.x,
      originY: pFrom.y,
      isCapture: Boolean(lastMove.capturedAt),
    };
  })();

  return (
    <div
      className="relative mx-auto select-none w-full"
      style={{
        maxWidth: 'min(100%, 520px, max(210px, calc(100dvh - 265px)))',
      }}
    >
      {/* Carved wooden frame with brass inlay */}
      <div
        className="relative aspect-square w-full rounded-2xl p-[2.4%] sm:p-3.5 md:p-4 shadow-[0_18px_40px_-16px_rgba(48,30,18,0.42)]"
        style={{
          background: 'linear-gradient(145deg, #4b3022 0%, #362116 100%)',
          border: '1px solid rgba(196, 154, 86, 0.45)',
        }}
      >
        {/* Subtle brass inner frame + container query context for piece slide animation */}
        <div
          className="board-container relative w-full h-full rounded-xl overflow-hidden"
          style={{
            background: 'linear-gradient(160deg, #dcecef 0%, #c8dfe4 55%, #bdd6dc 100%)',
            border: '2px solid rgba(182, 139, 76, 0.72)',
            boxShadow: 'inset 0 2px 14px rgba(24, 52, 58, 0.14)',
          }}
        >
          {/* SVG Board Geometry & Directional Move Arrow */}
          <svg
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
            className="w-full h-full block"
            aria-hidden="true"
          >
            <defs>
              <marker
                id="move-arrow-teal"
                markerWidth="8"
                markerHeight="8"
                refX="5"
                refY="4"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="#0f766e" />
              </marker>
              <marker
                id="move-arrow-red"
                markerWidth="8"
                markerHeight="8"
                refX="5"
                refY="4"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="#b91c1c" />
              </marker>
            </defs>

            {/* Subtle corner Girih geometric brackets */}
            <g stroke="rgba(29, 78, 84, 0.24)" strokeWidth="1.6" fill="none">
              <path d="M 18 42 L 18 18 L 42 18" />
              <path d="M 458 18 L 482 18 L 482 42" />
              <path d="M 18 458 L 18 482 L 42 482" />
              <path d="M 458 482 L 482 482 L 482 458" />
            </g>

            {/* Subtle Etched Eight-Lobed Zavareh Fountain Crest at Center (2,2) */}
            <g transform="translate(250 250)" opacity="0.22" fill="none" stroke="#0f766e" strokeWidth="1.2">
              {Array.from({ length: 8 }).map((_, idx) => (
                <path
                  key={`board-center-lobe-${idx}`}
                  transform={`rotate(${idx * 45})`}
                  d="M 0 -28 C 6 -28, 9 -20, 4 -15 C 2 -13, -2 -13, -4 -15 C -9 -20, -6 -28, 0 -28 Z"
                  fill="rgba(15, 118, 110, 0.14)"
                />
              ))}
              <circle cx="0" cy="0" r="10" stroke="#92400e" strokeOpacity="0.45" />
            </g>

            {/* Horizontal & Vertical Lines */}
            <g stroke="#22373b" strokeWidth="2.6" strokeLinecap="round">
              {Array.from({ length: BOARD_SIZE }).map((_, i) => {
                const startH = coordToSvg(i, 0);
                const endH = coordToSvg(i, BOARD_SIZE - 1);
                const startV = coordToSvg(0, i);
                const endV = coordToSvg(BOARD_SIZE - 1, i);
                return (
                  <React.Fragment key={`grid-line-${i}`}>
                    <line x1={startH.x} y1={startH.y} x2={endH.x} y2={endH.y} />
                    <line x1={startV.x} y1={startV.y} x2={endV.x} y2={endV.y} />
                  </React.Fragment>
                );
              })}

              {/* Authentic Zavareh Diagonal Lines */}
              {DIAGONAL_SEGMENTS.map(([a, b], idx) => {
                const pa = coordToSvg(a.row, a.col);
                const pb = coordToSvg(b.row, b.col);
                return (
                  <line
                    key={`diag-${idx}`}
                    x1={pa.x}
                    y1={pa.y}
                    x2={pb.x}
                    y2={pb.y}
                  />
                );
              })}
            </g>

            {/* 25 Intersection Anchors */}
            {Array.from({ length: BOARD_SIZE }).map((_, r) =>
              Array.from({ length: BOARD_SIZE }).map((__, c) => {
                const { x, y } = coordToSvg(r, c);
                return (
                  <circle
                    key={`anchor-${r}-${c}`}
                    cx={x}
                    cy={y}
                    r="5.5"
                    fill="#22373b"
                    stroke="#dcecef"
                    strokeWidth="1.5"
                  />
                );
              })
            )}

            {/* Last Move Directional Arrow & Origin Indicator */}
            {arrowPoints && (
              <g key={`trail-${moveCount}`}>
                <circle
                  cx={arrowPoints.originX}
                  cy={arrowPoints.originY}
                  r="14"
                  fill={arrowPoints.isCapture ? 'rgba(185,28,28,0.12)' : 'rgba(15,118,110,0.14)'}
                  stroke={arrowPoints.isCapture ? '#b91c1c' : '#0f766e'}
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
                <line
                  x1={arrowPoints.x1}
                  y1={arrowPoints.y1}
                  x2={arrowPoints.x2}
                  y2={arrowPoints.y2}
                  stroke={arrowPoints.isCapture ? '#b91c1c' : '#0f766e'}
                  strokeWidth="4"
                  strokeOpacity="0.78"
                  strokeLinecap="round"
                  markerEnd={
                    arrowPoints.isCapture ? 'url(#move-arrow-red)' : 'url(#move-arrow-teal)'
                  }
                />
              </g>
            )}
          </svg>

          {/* Interactive Intersection Nodes & Pieces */}
          <div className="absolute inset-0">
            {board.map((rowCells, r) =>
              rowCells.map((cell, c) => {
                const coord = { row: r, col: c };
                const pos = coordToPercent(r, c);
                const isSelected = sameCoord(selected, coord);
                const targetMove = legalMovesFromSelected.find((m) => sameCoord(m.to, coord));
                const isValidTarget = Boolean(targetMove);
                const isCaptureTarget = Boolean(targetMove?.capturedAt);
                const isAboutToBeCaptured = Boolean(
                  hoveredMove?.capturedAt && sameCoord(hoveredMove.capturedAt, coord)
                );
                const isLastDest = Boolean(lastMove && sameCoord(lastMove.to, coord));
                const wasJustCapturedAt = Boolean(
                  lastMove?.capturedAt && sameCoord(lastMove.capturedAt, coord)
                );

                const isOwnPiece =
                  (turn === 'lashkar' && cell.lashkar > 0) ||
                  (turn === 'div' && cell.div);

                const canClick = !disabled && (isOwnPiece || isValidTarget);

                const slideStyle =
                  isLastDest && lastMove
                    ? ({
                        '--move-dx': `${(lastMove.from.col - lastMove.to.col) * 19}cqw`,
                        '--move-dy': `${(lastMove.from.row - lastMove.to.row) * 19}cqw`,
                      } as React.CSSProperties)
                    : undefined;

                let ariaLabel = `نقطه سطر ${toPersianNumber(r + 1)} ستون ${toPersianNumber(c + 1)}`;
                if (cell.div) {
                  ariaLabel += ' — دیو';
                } else if (cell.lashkar > 0) {
                  ariaLabel += ` — ${toPersianNumber(cell.lashkar)} مهره لشکر`;
                } else {
                  ariaLabel += ' — خالی';
                }
                if (isCaptureTarget) {
                  ariaLabel += ' (هدف پرش و زدن لشکر)';
                } else if (isValidTarget) {
                  ariaLabel += ' (حرکت مجاز)';
                }

                return (
                  <button
                    key={`node-${r}-${c}`}
                    type="button"
                    disabled={!canClick}
                    onClick={() => onSelectCell(coord)}
                    onMouseEnter={() => {
                      if (isValidTarget) setHoveredTarget(coord);
                    }}
                    onMouseLeave={() => {
                      if (hoveredTarget && sameCoord(hoveredTarget, coord)) {
                        setHoveredTarget(null);
                      }
                    }}
                    aria-label={ariaLabel}
                    style={{ left: pos.left, top: pos.top }}
                    className={`
                      absolute -translate-x-1/2 -translate-y-1/2
                      w-[16.5%] h-[16.5%] min-w-[44px] min-h-[44px] rounded-full
                      flex items-center justify-center
                      transition-transform duration-150 ease-out
                      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2
                      ${canClick ? 'cursor-pointer active:scale-95' : 'cursor-default'}
                    `}
                  >
                    {/* Valid Move / Capture Target Highlight */}
                    {isValidTarget && (
                      <span
                        className={`
                          absolute inset-0.5 rounded-full transition-transform duration-150
                          ${
                            isCaptureTarget
                              ? 'border-[3px] border-dashed border-red-700 bg-red-600/15 scale-105'
                              : 'border-[3px] border-teal-700 bg-teal-600/18 hover:scale-105'
                          }
                        `}
                      />
                    )}

                    {/* Empty Target Center Dot */}
                    {isValidTarget && !cell.div && cell.lashkar === 0 && (
                      <span
                        className={`
                          w-[28%] h-[28%] rounded-full shadow-sm
                          ${isCaptureTarget ? 'bg-red-700 ring-2 ring-white' : 'bg-teal-700 ring-2 ring-white/90'}
                        `}
                      />
                    )}

                    {/* Capture Preview Marker on Victim Stack */}
                    {isAboutToBeCaptured && (
                      <span className="absolute -inset-1 rounded-full border-2 border-red-700 bg-red-600/20 pointer-events-none" />
                    )}

                    {/* Destination Ripple Effect after Last Move */}
                    {isLastDest && !isSelected && !isValidTarget && (
                      <span
                        key={`ripple-${moveCount}`}
                        className={`
                          animate-move-ripple absolute inset-0 rounded-full border-2 pointer-events-none
                          ${lastMove?.capturedAt ? 'border-red-700' : 'border-teal-700'}
                        `}
                      />
                    )}

                    {/* Persistent Subtle Highlight on Destination Piece */}
                    {isLastDest && !isSelected && !isValidTarget && (
                      <span
                        className={`
                          absolute inset-0.5 rounded-full border-2 pointer-events-none
                          ${lastMove?.capturedAt ? 'border-red-700/65' : 'border-teal-700/60'}
                        `}
                      />
                    )}

                    {/* DIV PIECE */}
                    {cell.div && (
                      <div
                        key={isLastDest ? `div-slide-${moveCount}` : 'div-static'}
                        style={{
                          ...slideStyle,
                          background:
                            'radial-gradient(circle at 32% 28%, #c9343b 0%, #8f161d 68%, #5e0c11 100%)',
                          border: '2px solid #f4d38a',
                        }}
                        className={`
                          relative w-[78%] h-[78%] rounded-full
                          flex items-center justify-center
                          transition-transform duration-150
                          ${isLastDest ? 'animate-piece-slide' : ''}
                          ${isSelected ? 'scale-112 ring-4 ring-amber-400/90 shadow-lg' : 'shadow-md'}
                          ${!disabled && turn === 'div' && !isSelected ? 'hover:scale-105' : ''}
                        `}
                      >
                        <svg viewBox="0 0 32 32" className="w-[62%] h-[62%] text-amber-200 drop-shadow-sm" fill="currentColor">
                          <path d="M8.5 7.5C7 10.5 7.5 14 10 15.5C9 13 9.2 10.2 11 8.5C11.2 10.8 12.5 12 16 12C19.5 12 20.8 10.8 21 8.5C22.8 10.2 23 13 22 15.5C24.5 14 25 10.5 23.5 7.5C25.5 9.8 26.2 13.5 24.5 16.8C23.2 19.3 20.5 24.5 16 25.5C11.5 24.5 8.8 19.3 7.5 16.8C5.8 13.5 6.5 9.8 8.5 7.5ZM12.5 17.2C12.5 18 13.2 18.6 14 18.6C14.8 18.6 15.4 18 15.4 17.2C15.4 16.4 14.8 15.8 14 15.8C13.2 15.8 12.5 16.4 12.5 17.2ZM16.6 17.2C16.6 18 17.2 18.6 18 18.6C18.8 18.6 19.5 18 19.5 17.2C19.5 16.4 18.8 15.8 18 15.8C17.2 15.8 16.6 16.4 16.6 17.2Z" />
                        </svg>
                      </div>
                    )}

                    {/* LASHKAR STACK PIECE */}
                    {cell.lashkar > 0 && (
                      <div
                        key={isLastDest ? `lashkar-slide-${moveCount}` : 'lashkar-static'}
                        style={{
                          ...slideStyle,
                          background:
                            'radial-gradient(circle at 30% 25%, #f6b93b 0%, #d4820a 65%, #9d5704 100%)',
                          border: cell.lashkar > 1 ? '2.5px solid #fff7e6' : '2px solid #fef3c7',
                          boxShadow:
                            cell.lashkar > 1
                              ? '0 3px 0 #7c4203, 0 5px 10px rgba(45, 25, 5, 0.35)'
                              : '0 2px 6px rgba(45, 25, 5, 0.3)',
                        }}
                        className={`
                          relative w-[74%] h-[74%] rounded-full
                          flex items-center justify-center
                          transition-transform duration-150
                          ${isLastDest ? 'animate-piece-slide' : ''}
                          ${isSelected ? 'scale-112 ring-4 ring-teal-600 shadow-lg' : 'shadow-md'}
                          ${!disabled && turn === 'lashkar' && !isSelected ? 'hover:scale-105' : ''}
                          ${isAboutToBeCaptured ? 'ring-2 ring-red-700' : ''}
                        `}
                      >
                        <span className="w-[68%] h-[68%] rounded-full bg-[#fffaf0] text-[#452402] font-extrabold text-[clamp(0.75rem,3.6cqw,1.1rem)] flex items-center justify-center tabular-nums shadow-inner">
                          {toPersianNumber(cell.lashkar)}
                        </span>
                      </div>
                    )}

                    {/* Floating -1 Capture Indicator when Div jumped over this point */}
                    {wasJustCapturedAt && (
                      <span
                        key={`cap-badge-${moveCount}`}
                        className="animate-capture-float absolute -top-3 px-1.5 py-0.5 rounded-full bg-red-800 text-white text-xs font-extrabold shadow-md pointer-events-none"
                      >
                        -۱
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Subtle Axis / Orientation Caption */}
      {isStageMode ? (
        <div className="mt-1.5 flex items-center justify-center px-2 text-[11px] sm:text-xs text-stone-600 text-center min-w-0">
          <span className="truncate">مهره لشکر را انتخاب کرده و راه حرکت و پرش هر ۳ دیو را ببندید</span>
        </div>
      ) : (
        <div className="mt-1.5 flex items-center justify-between gap-2 px-2 text-[11px] sm:text-xs text-stone-600">
          <span className="truncate">ردیف بالا: ۵ پشته ۵تایی لشکر</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">ردیف دوم: جایگاه ۳ دیو</span>
        </div>
      )}
    </div>
  );
};
