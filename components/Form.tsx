"use client";

import { useState, type ReactNode } from "react";
import { messageFor } from "@/lib/errors";

interface FormProps {
  submitLabel: string;
  onSubmit: (values: FormData) => Promise<void>;
  children: ReactNode;
}

/** A form that disables its button while working and shows one clear error. */
export function Form({ submitLabel, onSubmit, children }: FormProps) {
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(values: FormData) {
    setBusy(true);
    setProblem(null);
    try {
      await onSubmit(values);
    } catch (error) {
      setProblem(messageFor(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit(new FormData(event.currentTarget));
      }}
    >
      {children}
      {problem && <p role="alert">{problem}</p>}
      <button type="submit" disabled={isBusy}>
        {isBusy ? "Please wait…" : submitLabel}
      </button>
    </form>
  );
}
