import type { DocView } from "@/lib/docSession";

const LABELS: Record<DocView["saveState"], string> = {
  idle: "",
  saving: "Saving…",
  saved: "Saved",
  "on-device": "Saved on this device. It will sync when you're connected.",
  failed: "Safe on this device, but not saved to your account yet.",
};

export function SaveStatus({ view }: { view: DocView }) {
  return (
    <p role="status" className="quiet">
      {LABELS[view.saveState]} {view.problem}
    </p>
  );
}
