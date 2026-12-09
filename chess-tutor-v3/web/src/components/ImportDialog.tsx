import { useEffect, useRef, useState } from "react";

interface Props {
  open: boolean;
  onClose: () => void;
  onImport: (pgn: string) => Promise<boolean>;
}

/** Import a PGN from a file or pasted text (v2's I: file picker or clipboard). */
export default function ImportDialog({ open, onClose, onImport }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current!; // effects run after the dialog is attached
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Only reachable with text: the submit button is disabled while the box is empty.
  const submit = async (pgn: string) => {
    setBusy(true);
    const ok = await onImport(pgn);
    setBusy(false);
    if (ok) {
      setText("");
      onClose();
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="import-title"
      className="card m-auto w-[min(36rem,calc(100vw-2rem))] p-0 backdrop:bg-slate-900/40"
    >
      <form
        method="dialog"
        className="p-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(text);
        }}
      >
        <h2 id="import-title" className="text-lg font-bold">
          Import a game
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Every move of both players gets reviewed, with a game summary and the biggest turning
          points.
        </p>
        <label className="mt-4 block text-sm font-medium" htmlFor="pgn-file">
          PGN file
        </label>
        <input
          id="pgn-file"
          type="file"
          accept=".pgn,text/plain"
          className="mt-1 block w-full text-sm file:mr-3 file:rounded file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:font-medium hover:file:bg-slate-100"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) setText(await file.text());
          }}
        />
        <label className="mt-4 block text-sm font-medium" htmlFor="pgn-text">
          Or paste PGN
        </label>
        <textarea
          id="pgn-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          placeholder={'[Event "Casual game"]\n\n1. e4 e5 2. Nf3 Nc6 …'}
          className="mt-1 w-full rounded border border-slate-300 p-2 font-mono text-xs"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!text.trim() || busy}>
            {busy ? "Importing…" : "Review game"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
