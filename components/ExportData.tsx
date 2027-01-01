"use client";

import { useState } from "react";
import { app } from "@/config/app";
import { usePerson } from "@/hooks/usePerson";
import { todayIn } from "@/lib/dates";
import { messageFor } from "@/lib/errors";
import { exportData, type ExportResult } from "@/lib/exportData";
import { listPending } from "@/lib/pendingPhotos";
import { syncAll } from "@/lib/syncAll";

export function ExportData() {
  const person = usePerson();
  const [progress, setProgress] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<(ExportResult & { isIncomplete: boolean }) | null>(null);

  async function run() {
    setProblem(null);
    setResult(null);
    setProgress("Sending anything still on this device…");
    try {
      const unsent = (await syncAll(person.id)) + (await listPending(person.id)).length;
      const exported = await exportData(person.email, setProgress);
      download(exported.blob, `${app.name.toLowerCase()}-export-${todayIn(person.timeZone)}.zip`);
      setResult({ ...exported, isIncomplete: unsent > 0 || exported.missingPhotoCount > 0 });
    } catch (error) {
      setProblem(messageFor(error));
    } finally {
      setProgress(null);
    }
  }

  return (
    <section aria-label="Export">
      <h2>Export</h2>
      <p>
        Get one zip file with everything in it: your entries as text files, your photos, and all of it again as one
        JSON file for computers to read.
      </p>
      <p className="note">
        Letters that are still locked are listed, but without their text. Surprise letters are listed without their
        date. You can export them again after they open.
      </p>
      <button type="button" disabled={progress !== null} onClick={() => void run()}>
        {progress ?? "Export everything"}
      </button>
      {problem && <p role="alert">{problem}</p>}
      {result && (
        <p role="status">
          Your export is ready: {count(result.entryCount, "entry", "entries")},{" "}
          {count(result.photoCount, "photo", "photos")} and {count(result.letterCount, "letter", "letters")}
          {result.sealedCount > 0 && `, ${result.sealedCount} of them still locked and listed without text`}.
        </p>
      )}
      {result?.isIncomplete && (
        <p role="alert">
          Something you added hasn&apos;t reached your account yet, so it isn&apos;t in this file. Open {app.name} on
          the device you added it on, wait until it says Saved, and export again.
        </p>
      )}
    </section>
  );
}

const count = (number: number, one: string, many: string) => `${number} ${number === 1 ? one : many}`;

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
