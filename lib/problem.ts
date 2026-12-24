// A problem we can explain to the visitor. Every other error is a bug or a surprise: the visitor gets a general
// message, and the server's log gets the details.
const MARK = Symbol.for("repopolis.problem");

export class Problem extends Error {
  /** On the class, not on each error, so it doesn't show up in the server's log. */
  get [MARK](): true {
    return true;
  }
  /** `message` is written for the visitor. `status` is what a server route answers with. */
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Also true for a Problem from another copy of this file: Next.js can give each route its own. */
export const isProblem = (err: unknown): err is Problem => !!err && typeof err === "object" && (err as { [MARK]?: boolean })[MARK] === true;
