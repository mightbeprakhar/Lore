"use client";

import { useCallback, useState } from "react";
import { Form } from "./Form";
import { LoadProblem } from "./LoadProblem";
import { useLoaded } from "@/hooks/useLoaded";
import { usePerson } from "@/hooks/usePerson";
import { addDays, todayIn } from "@/lib/dates";
import { getLetter, type Letter, type OpenChoice } from "@/lib/letters";
import { getProfile, type Profile } from "@/lib/profile";

type Choice = OpenChoice["choice"];

const CHOICES: { value: Choice; label: string }[] = [
  { value: "week", label: "In a week" },
  { value: "month", label: "In a month" },
  { value: "birthday", label: "On my next birthday" },
  { value: "year_end", label: "On 31 December" },
  { value: "one_year", label: "In one year" },
  { value: "five_years", label: "In five years" },
  { value: "custom", label: "On a date I pick" },
  { value: "surprise", label: "Surprise me (1 to 24 months away)" },
];
if (process.env.NEXT_PUBLIC_TWO_MINUTE_LETTERS === "true") {
  CHOICES.push({ value: "two_minutes", label: "In 2 minutes (development only)" });
}

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, index, 1))),
);

interface LockFormProps {
  letterId: string;
  onLock: (open: OpenChoice, everyYear: boolean) => Promise<void>;
  onCancel: () => void;
}

export function LockForm({ letterId, ...actions }: LockFormProps) {
  const load = useCallback(async () => {
    const [letter, profile] = await Promise.all([getLetter(letterId), getProfile()]);
    return { letter, profile };
  }, [letterId]);
  const loaded = useLoaded(load);

  if (loaded.status === "loading") return <p>Loading…</p>;
  if (loaded.status === "failed") {
    return <LoadProblem problem={loaded.problem} onRetry={() => void loaded.reload()} />;
  }
  return <LockChoices {...loaded.value} {...actions} />;
}

interface LockChoicesProps extends Omit<LockFormProps, "letterId"> {
  letter: Letter | null;
  profile: Profile;
}

function LockChoices({ letter, profile, onLock, onCancel }: LockChoicesProps) {
  const { timeZone } = usePerson();
  const plannedOn = letter?.letter_contents?.planned_on;
  const [choice, setChoice] = useState<Choice | null>(plannedOn ? "custom" : null);

  async function submit(values: FormData) {
    const everyYear = values.get("every-year") === "on";
    if (choice === "custom") {
      await onLock({ choice, date: String(values.get("date")) }, everyYear);
    } else if (choice === "birthday") {
      await onLock({ choice, month: Number(values.get("month")), day: Number(values.get("day")) }, everyYear);
    } else if (choice) {
      await onLock({ choice }, everyYear);
    }
  }

  return (
    <section aria-label="Lock this letter">
      <Form submitLabel="Lock it" onSubmit={submit}>
        <fieldset>
          <legend>When should it open?</legend>
          {CHOICES.map(({ value, label }) => (
            <label key={value} className="option">
              <input
                type="radio"
                name="choice"
                value={value}
                required
                checked={choice === value}
                onChange={() => setChoice(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {choice === "custom" && (
          <label>
            Date
            <input
              name="date"
              type="date"
              required
              min={addDays(todayIn(timeZone), 1)}
              defaultValue={plannedOn ?? undefined}
            />
          </label>
        )}
        {choice === "birthday" && (
          <div className="row">
            <label>
              Birthday month
              <select name="month" required defaultValue={profile.birth_month ?? ""}>
                <option value="" disabled>
                  Month
                </option>
                {MONTHS.map((name, index) => (
                  <option key={name} value={index + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Birthday day
              <input
                name="day"
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                required
                defaultValue={profile.birth_day ?? undefined}
              />
            </label>
          </div>
        )}
        <label className="option">
          <input type="checkbox" name="every-year" defaultChecked={letter?.every_year} />
          Every year: when it opens, offer me a new draft for the year after
        </label>
        <p className="note">
          Once it is locked, nobody can read or change it until it opens, and the date can&apos;t be moved. It opens at
          8 am in your time zone ({timeZone}). You can still delete it.
        </p>
      </Form>
      <button type="button" className="plain" onClick={onCancel}>
        Keep writing
      </button>
    </section>
  );
}
