import { Fragment } from "react";
import { piecesOf, piecesOfText } from "../lib/long-names.ts";

/** A name that may go on to a second line, but only where a reader would split it too: "TestStore|Tests.|swift" instead of "TestStoreTests.s|wift". */
export function LongName({ text }: { text: string }) {
  return <Pieces of={piecesOf(text)} />;
}

/** A sentence that may have such a name in it. */
export function Sentence({ text }: { text: string }) {
  return <Pieces of={piecesOfText(text)} />;
}

function Pieces({ of: pieces }: { of: string[] }) {
  return pieces.map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);
}
