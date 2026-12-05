export class GenError extends Error {
  constructor(
    message: string,
    readonly nodeKind?: string,
  ) {
    super(message);
    this.name = 'GenError';
  }
}

export class LimitError extends GenError {
  constructor(
    message: string,
    readonly limit: string,
  ) {
    super(message);
    this.name = 'LimitError';
  }
}

export class UnknownNodeError extends GenError {
  constructor(kind: string) {
    super(`unknown node kind: ${kind}`, kind);
    this.name = 'UnknownNodeError';
  }
}
