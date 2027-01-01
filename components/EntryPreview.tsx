import Link from "next/link";
import { memo } from "react";
import { formatTime } from "@/lib/dates";

const PREVIEW_LENGTH = 280;

interface EntryPreviewProps {
  href: string;
  body: string;
  writtenAt: string;
  timeZone: string;
  photoCount?: number;
}

export const EntryPreview = memo(function EntryPreview({ href, body, writtenAt, timeZone, photoCount = 0 }: EntryPreviewProps) {
  const preview = body.length > PREVIEW_LENGTH ? `${body.slice(0, PREVIEW_LENGTH).trimEnd()}…` : body;
  return (
    <Link className="entry" href={href} prefetch={false}>
      <span className="quiet">Written at {formatTime(writtenAt, timeZone)}</span>
      {preview.trim() && <span className="entry-text">{preview}</span>}
      {photoCount > 0 && <span className="quiet">{photoCount === 1 ? "1 photo" : `${photoCount} photos`}</span>}
      {!preview.trim() && photoCount === 0 && <span className="quiet">Nothing written yet</span>}
    </Link>
  );
});
