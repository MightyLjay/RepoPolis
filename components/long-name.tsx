import { Fragment } from "react";

/**
 * A file or function name that may go on to a second line, but only where a reader would split it too:
 * after "/", "_", "-" and ".", and before a capital. "TestStore|Tests.|swift" instead of "TestStoreTests.s|wift".
 */
export function LongName({ text }: { text: string }) {
  const parts = text.split(/(?<=[/_.-])(?=[^/_.\s-])|(?<=[a-z0-9])(?=[A-Z])/);
  return parts.map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);
}
