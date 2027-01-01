import { app } from "@/config/app";

export function PrivacyNote() {
  return (
    <p className="note">
      {app.name} isn&apos;t end-to-end encrypted yet. Your writing is private to your account and is encrypted
      while it travels, but whoever runs this copy of {app.name} could technically read it in the database.
    </p>
  );
}
