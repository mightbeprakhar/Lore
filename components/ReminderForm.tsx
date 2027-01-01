"use client";

import { useState } from "react";
import { Form } from "./Form";
import { LoadProblem } from "./LoadProblem";
import { useLoaded } from "@/hooks/useLoaded";
import { usePerson } from "@/hooks/usePerson";
import { getReminder, type Reminder, saveReminder } from "@/lib/notifications";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function ReminderForm() {
  const reminder = useLoaded(getReminder);
  return (
    <section aria-label="Writing reminders">
      <h2>Writing reminders</h2>
      {reminder.status === "loading" && <p>Loading…</p>}
      {reminder.status === "failed" && (
        <LoadProblem problem={reminder.problem} onRetry={() => void reminder.reload()} />
      )}
      {reminder.status === "ready" && <ReminderChoices saved={reminder.value} />}
    </section>
  );
}

function ReminderChoices({ saved }: { saved: Reminder | null }) {
  const person = usePerson();
  const [frequency, setFrequency] = useState<Reminder["frequency"] | "off">(saved?.frequency ?? "off");
  const [isSaved, setSaved] = useState(false);

  async function save(values: FormData) {
    const numberFrom = (name: string) => (values.has(name) ? Number(values.get(name)) : null);
    await saveReminder(
      person.id,
      frequency === "off"
        ? null
        : {
            frequency,
            at_time: String(values.get("time")),
            weekday: numberFrom("weekday"),
            day_of_month: numberFrom("day"),
          },
    );
    setSaved(true);
  }

  return (
    <div onChange={() => setSaved(false)}>
      <p>
        These are off unless you turn them on. They come as a notification if you have those on, or by email if you
        don&apos;t.
      </p>
      <Form submitLabel="Save reminders" onSubmit={save}>
        <label>
          How often
          <select value={frequency} onChange={(event) => setFrequency(event.target.value as typeof frequency)}>
            <option value="off">Off</option>
            <option value="daily">Every day</option>
            <option value="weekly">Every week</option>
            <option value="monthly">Every month</option>
          </select>
        </label>
        {frequency === "weekly" && (
          <label>
            Day of the week
            <select name="weekday" defaultValue={saved?.weekday ?? 0}>
              {WEEKDAYS.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {frequency === "monthly" && (
          <label>
            Day of the month
            <input
              name="day"
              type="number"
              inputMode="numeric"
              min={1}
              max={31}
              required
              defaultValue={saved?.day_of_month ?? 1}
            />
          </label>
        )}
        {frequency !== "off" && (
          <label>
            Time ({person.timeZone})
            <input name="time" type="time" required defaultValue={saved?.at_time ?? "20:00"} />
          </label>
        )}
        {isSaved && <p role="status">Reminders saved.</p>}
      </Form>
    </div>
  );
}
