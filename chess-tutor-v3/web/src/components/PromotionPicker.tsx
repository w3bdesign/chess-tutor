import { useEffect, useRef } from "react";

import type { ColorName, Promotion } from "../api/types";
import { pieceGlyph } from "../lib/pieces";

const CHOICES: { piece: Promotion; name: string }[] = [
  { piece: "q", name: "Queen" },
  { piece: "r", name: "Rook" },
  { piece: "b", name: "Bishop" },
  { piece: "n", name: "Knight" },
];

interface Props {
  color: ColorName;
  onPick: (piece: Promotion) => void;
  onCancel: () => void;
}

/** Promotion choice over the board (v2 always queened; this is its deferred picker). */
export default function PromotionPicker({ color, onPick, onCancel }: Props) {
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div
      className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/40"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-label="Promote pawn to"
        className="card flex flex-col items-center gap-3 p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="font-semibold">Promote to</p>
        <div className="flex gap-2">
          {CHOICES.map(({ piece, name }, i) => (
            <button
              key={piece}
              ref={i === 0 ? first : undefined}
              type="button"
              aria-label={name}
              title={name}
              onClick={() => onPick(piece)}
              className="flex size-14 items-center justify-center rounded border border-slate-300 bg-board-light text-4xl leading-none hover:bg-board-dark"
            >
              {pieceGlyph(piece, color)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
