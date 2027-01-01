"use client";

import { useRef, useState } from "react";
import { messageFor } from "@/lib/errors";

interface ConfirmButtonProps {
  label: string;
  question: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

/** Asks before doing something that can't be undone. */
export function ConfirmButton({ label, question, confirmLabel, onConfirm }: ConfirmButtonProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      await onConfirm();
      dialog.current?.close();
    } catch (error) {
      setProblem(messageFor(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="plain" onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      <dialog ref={dialog}>
        <p>{question}</p>
        {problem && <p role="alert">{problem}</p>}
        <div className="row">
          <button type="button" className="danger" disabled={isBusy} onClick={() => void confirm()}>
            {isBusy ? "Please wait…" : confirmLabel}
          </button>
          <button type="button" className="plain" disabled={isBusy} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </dialog>
    </>
  );
}
