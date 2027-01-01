"use client";

import { useCallback, useState } from "react";
import { LoadProblem } from "./LoadProblem";
import { app } from "@/config/app";
import { useLoaded } from "@/hooks/useLoaded";
import { messageFor } from "@/lib/errors";
import { getPushSupport, isPushOn, turnOffPush, turnOnPush } from "@/lib/notifications";

export function PushSettings() {
  const load = useCallback(async () => {
    const support = getPushSupport();
    return { support, isOn: support === "ready" && (await isPushOn()) };
  }, []);
  const push = useLoaded(load);
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      setProblem(messageFor(error));
    }
    await push.reload();
    setBusy(false);
  }

  return (
    <section aria-label="Notifications">
      <h2>Notifications</h2>
      <p>
        When a letter opens, you get an email. You can get a notification on this device too. Both only say that a
        letter is ready.
      </p>
      {push.status === "failed" && <LoadProblem problem={push.problem} onRetry={() => void push.reload()} />}
      {push.status === "ready" && push.value.support === "needs-home-screen" && (
        <p className="note">
          On iPhone and iPad, notifications only work once {app.name} is on your Home Screen. In Safari, tap Share,
          then Add to Home Screen. Open {app.name} from there, log in, and come back to this page.
        </p>
      )}
      {push.status === "ready" && push.value.support === "blocked" && (
        <p className="note">
          Notifications are blocked for {app.name}. Allow them in your browser&apos;s settings, then reload this page.
        </p>
      )}
      {push.status === "ready" && push.value.support === "unsupported" && (
        <p className="note">This browser can&apos;t show notifications. Emails still work.</p>
      )}
      {push.status === "ready" && push.value.support === "ready" && (
        <button type="button" disabled={isBusy} onClick={() => void run(push.value.isOn ? turnOffPush : turnOnPush)}>
          {push.value.isOn ? "Turn off notifications on this device" : "Turn on notifications on this device"}
        </button>
      )}
      {problem && <p role="alert">{problem}</p>}
      <p className="quiet">iPhone and iPad need {app.name} added to the Home Screen before they can show notifications.</p>
    </section>
  );
}
