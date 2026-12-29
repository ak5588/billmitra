export class HttpError extends Error {
  status: number;
  code: string;
  fieldErrors?: Record<string, string>;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    message: string,
    code?: string,
    fieldErrors?: Record<string, string>,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code || defaultCodeForStatus(status);
    if (fieldErrors) {
      this.fieldErrors = fieldErrors;
    }
    if (details) {
      this.details = details;
    }
  }
}

function defaultCodeForStatus(status: number): string {
  switch (status) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 413:
      return 'PAYLOAD_TOO_LARGE';
    case 429:
      return 'RATE_LIMITED';
    case 503:
      return 'SERVICE_UNAVAILABLE';
    default:
      return 'INTERNAL_ERROR';
  }
}
