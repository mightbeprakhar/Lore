// Turns failures into plain sentences. Never include anything a person typed.

export class AppError extends Error {
  constructor(
    readonly code: string,
    /** True when trying again later could work, for example after a lost connection. */
    readonly canRetry = false,
  ) {
    super(MESSAGES[code] ?? MESSAGES.unknown);
  }
}

const MESSAGES: Record<string, string> = {
  offline: "Can't reach the server. Check your connection and try again.",
  signed_out: "You've been logged out. Log in again to carry on.",
  future_date: "That day hasn't happened yet. Pick today or a past day.",
  too_long: "This is too long to save in one piece. Split it into two.",
  device_full: "This device is out of storage space. Free some up and try again.",
  missing_value: "Something is missing. Check the form and try again.",
  unknown_time_zone: "That time zone isn't recognised. Pick one from the list.",
  invalid_credentials: "That email and password don't match.",
  email_not_confirmed: "Confirm your email first. Check your inbox for the link.",
  user_already_exists: "There is already an account with that email. Log in instead.",
  weak_password: "Use a password with at least 8 characters.",
  same_password: "That is already your password. Pick a different one.",
  over_email_send_rate_limit: "Too many emails were sent just now. Wait a few minutes and try again.",
  over_request_rate_limit: "Too many tries just now. Wait a few minutes and try again.",
  email_address_invalid: "That email address doesn't look right.",
  validation_failed: "Check the email address and password.",
  already_locked: "This letter is already locked.",
  letter_changed: "This letter was changed somewhere else. Reload the page to see the latest version, then lock it.",
  letter_not_found: "This letter isn't here any more.",
  date_not_future: "Pick a date after today.",
  date_too_far: "Pick a date within the next 100 years.",
  invalid_birthday: "That isn't a day in the calendar. Check the month and day.",
  not_open_yet: "This letter is still locked.",
  not_saved_yet: "The latest text hasn't reached your account yet. Check your connection, then try again.",
  unknown_choice: "Pick when the letter should open.",
  push_blocked: "Notifications are blocked for this app. Allow them in your browser's settings, then try again.",
  push_failed: "This browser couldn't turn on notifications. Check your connection and try again.",
  photo_unreadable: "This photo couldn't be opened. Try saving it as a JPEG or PNG first.",
  too_many_photos: "There is room for 4 photos here. Remove one to add another.",
  delete_unfinished: "Your account couldn't be fully deleted. Try again to finish it.",
  unknown: "Something went wrong. Please try again.",
};

interface SupabaseFailure {
  message: string;
  code?: string;
  status?: number;
}

/** Converts an error from supabase-js. Pass the response status when there is one. */
export function toAppError(error: SupabaseFailure, status = error.status ?? 0): AppError {
  if (status === 0) return new AppError("offline", true);
  if (status === 401 || error.code === "PGRST301") return new AppError("signed_out", true);
  if (status === 429 || status >= 500) return new AppError(error.code ?? "unknown", true);
  // Our own database functions put the code in the message, Auth puts it in code.
  if (error.message in MESSAGES) return new AppError(error.message);
  return new AppError(error.code ?? "unknown");
}

export function messageFor(error: unknown): string {
  return error instanceof AppError ? error.message : MESSAGES.unknown;
}
