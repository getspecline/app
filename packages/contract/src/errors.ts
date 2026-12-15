import * as Schema from "effect/Schema";

/** The document, revision or member does not exist. */
export class NotFound extends Schema.TaggedError<NotFound>()(
  "NotFound",
  { what: Schema.String, id: Schema.String },
  { httpApiStatus: 404 },
) {
  override get message() {
    return `No ${this.what} with id or name "${this.id}".`;
  }
}

/** The actor may not do this (an agent approving, a non-reviewer deciding). */
export class NotAllowed extends Schema.TaggedError<NotAllowed>()(
  "NotAllowed",
  { reason: Schema.String },
  { httpApiStatus: 403 },
) {
  override get message() {
    return this.reason;
  }
}

/** The Markdown file could not be read as a spec. */
export class InvalidSpecFile extends Schema.TaggedError<InvalidSpecFile>()(
  "InvalidSpecFile",
  { reason: Schema.String },
  { httpApiStatus: 400 },
) {
  override get message() {
    return this.reason;
  }
}

/** The document is not in a status that allows this. */
export class WrongStatus extends Schema.TaggedError<WrongStatus>()(
  "WrongStatus",
  { status: Schema.String, reason: Schema.String },
  { httpApiStatus: 409 },
) {
  override get message() {
    return this.reason;
  }
}

/** The reviewer has already decided on this revision. */
export class AlreadyDecided extends Schema.TaggedError<AlreadyDecided>()(
  "AlreadyDecided",
  { decision: Schema.String },
  { httpApiStatus: 409 },
) {
  override get message() {
    return `You already decided on this revision (${this.decision}).`;
  }
}

/** A request that is well-formed but missing something it needs, such as a reason. */
export class InvalidInput extends Schema.TaggedError<InvalidInput>()(
  "InvalidInput",
  { reason: Schema.String },
  { httpApiStatus: 400 },
) {
  override get message() {
    return this.reason;
  }
}

/** Another agent connection is already writing this document. */
export class WritingConflict extends Schema.TaggedError<WritingConflict>()(
  "WritingConflict",
  { client: Schema.String, startedAt: Schema.String },
  { httpApiStatus: 409 },
) {
  override get message() {
    return `${this.client} has been writing this document since ${this.startedAt}. Wait for it to finish, or ask its owner to discard it.`;
  }
}

/** The object storage holding a file could not be reached or refused the request. Worth retrying. */
export class StorageUnavailable extends Schema.TaggedError<StorageUnavailable>()(
  "StorageUnavailable",
  { operation: Schema.String },
  { httpApiStatus: 503 },
) {
  override get message() {
    return `File storage is unavailable (${this.operation}). Try again.`;
  }
}

/** The thing was already done once and cannot be done again, such as a used upload link. */
export class Conflict extends Schema.TaggedError<Conflict>()(
  "Conflict",
  { reason: Schema.String },
  { httpApiStatus: 409 },
) {
  override get message() {
    return this.reason;
  }
}
