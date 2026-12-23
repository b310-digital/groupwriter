/*
  Everything that reaches the console passes through this module. It also covers
  Hocuspocus, which logs raw errors and document names on its own.
*/
const CONSOLE_METHODS = [
  "debug",
  "dir",
  "error",
  "info",
  "log",
  "table",
  "trace",
  "warn",
] as const;

const MAX_TEXT_LENGTH = 2000;
const MAX_CAUSE_DEPTH = 3;

// The messages of these errors can quote query arguments, database rows or the
// input that failed to parse.
const ERRORS_WITH_UNSAFE_MESSAGE =
  /^(PrismaClient\w*|DriverAdapterError|SyntaxError)$/;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]*/g;
const URL_CREDENTIALS = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/]+@/gi;

export const redactText = (text: string): string => {
  const redacted = text
    .replace(URL_CREDENTIALS, "$1[redacted]@")
    .replace(JWT, "[redacted-token]")
    .replace(UUID, "[redacted-id]");
  return redacted.length > MAX_TEXT_LENGTH
    ? `${redacted.slice(0, MAX_TEXT_LENGTH)}... [truncated]`
    : redacted;
};

/*
  Reduces an error to its name, code, message and stack frames. Other properties
  are dropped, because libraries attach requests, object keys and credentials.
*/
const describeError = (error: Error, depth = 0): string => {
  const { code } = error as NodeJS.ErrnoException;
  const hasCode = typeof code === "string" || typeof code === "number";
  const message = ERRORS_WITH_UNSAFE_MESSAGE.test(error.name)
    ? "[message redacted]"
    : error.message;
  // error.stack starts with the original message, so only the frames are kept
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at .+(:\d+:\d+\)?|\))$/.test(line));

  const lines = [
    redactText(`${error.name}${hasCode ? ` (${code})` : ""}: ${message}`),
    ...frames.map(redactText),
  ];
  if (error.cause instanceof Error && depth < MAX_CAUSE_DEPTH) {
    lines.push(`Caused by: ${describeError(error.cause, depth + 1)}`);
  }
  return lines.join("\n");
};

export const redactLogArgument = (value: unknown): unknown => {
  if (typeof value === "string") return redactText(value);
  if (value instanceof Error) return describeError(value);
  if (typeof value === "function") return "[function omitted]";
  if (typeof value === "object" && value !== null) return "[object omitted]";
  return value;
};

/*
  Call this before creating the server: the Hocuspocus logger keeps a reference
  to the console method it finds at construction.
*/
export const installLogRedaction = (target: Console = console): void => {
  for (const method of CONSOLE_METHODS) {
    const original = target[method].bind(target) as (
      ...args: unknown[]
    ) => void;
    target[method] = (...args: unknown[]) => {
      original(...args.map(redactLogArgument));
    };
  }
};
