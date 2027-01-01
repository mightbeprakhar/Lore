"use client";

import { useMemo, useState } from "react";
import { Form } from "./Form";
import { useLogin, usePerson } from "@/hooks/usePerson";
import { allTimeZones, deviceTimeZone } from "@/lib/dates";
import { saveTimeZone } from "@/lib/profile";

export function TimeZoneForm() {
  const person = usePerson();
  const { refresh } = useLogin();
  const [zone, setZone] = useState(person.timeZone);
  const [isSaved, setSaved] = useState(false);
  const zones = useMemo(
    () => [...new Set([person.timeZone, deviceTimeZone(), ...allTimeZones()])].sort(),
    [person.timeZone],
  );

  return (
    <section>
      <h2>Time zone</h2>
      <Form
        submitLabel="Save time zone"
        onSubmit={async () => {
          await saveTimeZone(person.id, zone);
          await refresh();
          setSaved(true);
        }}
      >
        <label>
          Your time zone
          <select
            value={zone}
            onChange={(event) => {
              setZone(event.target.value);
              setSaved(false);
            }}
          >
            {zones.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        {deviceTimeZone() !== zone && <p className="quiet">This device is set to {deviceTimeZone()}.</p>}
        {isSaved && <p role="status">Time zone saved.</p>}
      </Form>
    </section>
  );
}
