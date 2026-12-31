import { Fragment } from "react";
import { piecesOf } from "../lib/long-names.ts";

/** A name that may go on to a second line, but only where a reader would split it too: "TestStore|Tests.|swift" instead of "TestStoreTests.s|wift". */
export function LongName({ text }: { text: string }) {
  return piecesOf(text).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);
}
