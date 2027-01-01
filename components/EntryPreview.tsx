import Link from "next/link";
import { memo } from "react";
import { formatTime } from "@/lib/dates";

const PREVIEW_LENGTH = 280;

interface EntryPreviewProps {
  id: string;
  body: string;
  writtenAt: string;
  timeZone: string;
}

export const EntryPreview = memo(function EntryPreview({ id, body, writtenAt, timeZone }: EntryPreviewProps) {
  const preview = body.length > PREVIEW_LENGTH ? `${body.slice(0, PREVIEW_LENGTH).trimEnd()}…` : body;
  return (
    <Link className="entry" href={`/write?id=${id}`} prefetch={false}>
      <span className="quiet">Written at {formatTime(writtenAt, timeZone)}</span>
      <span className="entry-text">{preview.trim() || "No words"}</span>
    </Link>
  );
});
