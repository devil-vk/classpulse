export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const badRequest = (message) => new HttpError(400, message);

/** Trimmed string from untrusted input, or '' for null/undefined. */
export function text(value) {
  return value == null ? '' : String(value).trim();
}
