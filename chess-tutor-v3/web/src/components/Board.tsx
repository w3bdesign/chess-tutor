import { Chess, type Square } from "chess.js";
import { type CSSProperties, useMemo, useState } from "react";
import { Chessboard } from "react-chessboard";

import type { ArrowJSON, ArrowKind, ColorName, Promotion } from "../api/types";
import PromotionPicker from "./PromotionPicker";

// v2's arrow meanings (gui/theme.py), slightly translucent like chessboard2's.
const ARROW_COLOR: Record<ArrowKind, string> = {
  played: "rgba(37, 99, 235, 0.75)",
  best: "rgba(22, 163, 74, 0.8)",
  reply: "rgba(220, 38, 38, 0.8)",
  attack: "rgba(234, 88, 12, 0.75)",
};

const LAST_MOVE = "rgba(250, 204, 21, 0.38)";
const SELECTED = "rgba(250, 204, 21, 0.55)";
const MARK = "inset 0 0 0 3px rgba(37, 99, 235, 0.85)";
const DOT = "radial-gradient(circle, rgba(15, 23, 42, 0.28) 22%, transparent 24%)";
const RING = "radial-gradient(circle, transparent 58%, rgba(15, 23, 42, 0.28) 60%)";
const EMPTY_BOARD = "8/8/8/8/8/8/8/8 w - - 0 1";
const CHECK = "radial-gradient(circle, rgba(220, 38, 38, 0.85) 0%, rgba(220, 38, 38, 0.35) 45%, transparent 72%)";

export interface BoardProps {
  fen: string;
  orientation: ColorName;
  /** Whether the user may move pieces right now (their turn, live position). */
  interactive: boolean;
  arrows?: ArrowJSON[];
  marks?: string[];
  lastMove?: string | null;
  checkSquare?: string | null;
  onMove: (from: string, to: string, promotion?: Promotion) => Promise<boolean> | boolean;
  /** Right-click a legal target of the selected piece: "what if I played that?" */
  onWhatIf?: (from: string, to: string) => void;
  label?: string;
}

interface PendingPromotion {
  from: string;
  to: string;
  color: ColorName;
}

export default function Board({
  fen,
  orientation,
  interactive,
  arrows = [],
  marks = [],
  lastMove,
  checkSquare,
  onMove,
  onWhatIf,
  label = "Chess board",
}: BoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingPromotion | null>(null);
  const [selectedFen, setSelectedFen] = useState(fen);

  // A new position clears any selection (render-time reset, no effect needed).
  if (selectedFen !== fen) {
    setSelectedFen(fen);
    setSelected(null);
    setPending(null);
  }

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);

  const targets = useMemo(() => {
    if (!chess || !selected) return new Map<string, boolean>();
    const moves = chess.moves({ square: selected as Square, verbose: true });
    return new Map(moves.map((m) => [m.to, m.isPromotion()]));
  }, [chess, selected]);

  const ownPiece = (square: string): boolean => {
    const piece = chess?.get(square as Square);
    return !!piece && piece.color === chess?.turn();
  };

  const attempt = async (from: string, to: string): Promise<boolean> => {
    if (!chess) return false;
    const legal = chess.moves({ square: from as Square, verbose: true }).filter((m) => m.to === to);
    if (legal.length === 0) return false;
    if (legal.some((m) => m.isPromotion())) {
      setPending({ from, to, color: chess.turn() === "w" ? "white" : "black" });
      return false; // wait for the picker; the board snaps back meanwhile
    }
    setSelected(null);
    return await onMove(from, to);
  };

  const onSquareClick = ({ square }: { square: string }) => {
    if (!interactive) return;
    if (selected && targets.has(square)) {
      void attempt(selected, square);
      return;
    }
    setSelected(ownPiece(square) && square !== selected ? square : null);
  };

  const onSquareRightClick = ({ square }: { square: string }) => {
    if (interactive && selected && targets.has(square) && onWhatIf) {
      onWhatIf(selected, square);
      setSelected(null);
    }
  };

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};
    const add = (sq: string, style: CSSProperties) => {
      styles[sq] = { ...styles[sq], ...style };
    };
    if (lastMove && lastMove.length >= 4) {
      add(lastMove.slice(0, 2), { backgroundColor: LAST_MOVE });
      add(lastMove.slice(2, 4), { backgroundColor: LAST_MOVE });
    }
    if (checkSquare) add(checkSquare, { backgroundImage: CHECK });
    for (const sq of marks) add(sq, { boxShadow: MARK });
    if (selected) add(selected, { backgroundColor: SELECTED });
    for (const sq of targets.keys()) {
      add(sq, { backgroundImage: chess?.get(sq as Square) ? RING : DOT, cursor: "pointer" });
    }
    return styles;
  }, [lastMove, checkSquare, marks, selected, targets, chess]);

  const boardArrows = useMemo(
    () =>
      arrows.map((a) => ({ startSquare: a.from, endSquare: a.to, color: ARROW_COLOR[a.kind] })),
    [arrows],
  );

  return (
    <div className="relative" aria-label={label} role="region">
      <Chessboard
        options={{
          id: label.replace(/\s+/g, "-").toLowerCase(),
          // An unreadable FEN (e.g. a bad puzzle) shows an empty board instead of crashing.
          position: chess ? fen : EMPTY_BOARD,
          boardOrientation: orientation,
          allowDragging: interactive,
          allowDrawingArrows: false,
          arrows: boardArrows,
          squareStyles,
          showNotation: true,
          animationDurationInMs: 180,
          lightSquareStyle: { backgroundColor: "var(--color-board-light)" },
          darkSquareStyle: { backgroundColor: "var(--color-board-dark)" },
          boardStyle: { borderRadius: "0.25rem", overflow: "hidden" },
          canDragPiece: ({ square }) => interactive && !!square && ownPiece(square),
          onPieceDrag: ({ square }) => setSelected(square),
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            if (!targetSquare || sourceSquare === targetSquare) return false;
            const isLegal = chess
              ?.moves({ square: sourceSquare as Square, verbose: true })
              .some((m) => m.to === targetSquare && !m.isPromotion());
            void attempt(sourceSquare, targetSquare);
            return !!isLegal; // optimistic; the server state follows
          },
          onSquareClick,
          onSquareRightClick,
        }}
      />
      {pending && (
        <PromotionPicker
          color={pending.color}
          onPick={(piece) => {
            const { from, to } = pending;
            setPending(null);
            setSelected(null);
            void onMove(from, to, piece);
          }}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
