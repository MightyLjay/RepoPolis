"use client";

import type { ReactNode } from "react";
import type { Answer } from "../lib/tour.ts";
import { DiagramView } from "./diagram.tsx";
import { LongName, Sentence } from "./long-name.tsx";
import { Panel } from "./place-panel.tsx";

interface Props {
  answer: Answer;
  /** What to call each file, by its path. */
  names: Map<string, string>;
  note: string;
  night: boolean;
  /** The stop being visited, or null when looking at all of them. */
  stop: number | null;
  onStop: (index: number) => void;
  onGo: (path: string) => void;
  onClose: () => void;
  /** Extra buttons, such as Share. */
  actions?: ReactNode;
  /** Shown when the visitor said no to AI for this folder. */
  onUseAi?: () => void;
}

export function AnswerPanel({ answer, names, note, night, stop, onStop, onGo, onClose, actions, onUseAi }: Props) {
  return (
    <Panel key={answer.question} title={answer.question} isQuestion focus onClose={onClose}>
      {note && <p className="note">{note}</p>}
      {answer.text.split(/\n+/).map((paragraph, i) => <p key={i} className="lead"><Sentence text={paragraph} /></p>)}
      {answer.stops.length > 0 && (
        <div className="panel-actions">
          {stop === null && <button type="button" className="primary" onClick={() => onStop(0)}>Start the tour</button>}
          {actions}
        </div>
      )}
      {answer.diagram && <DiagramView diagram={answer.diagram} night={night} onGo={onGo} />}
      {answer.stops.length > 0 && (
        <section>
          <h3>Stops on the tour</h3>
          <ol className="stops">
            {answer.stops.map((s, i) => (
              <li key={s.path}>
                <button type="button" aria-current={i === stop ? "step" : undefined} onClick={() => onStop(i)}>
                  <span className="stop-number">{i + 1}</span>
                  <span>
                    <strong><LongName text={s.title} /></strong>
                    {!s.title.endsWith(names.get(s.path)!) && <span className="path"><LongName text={names.get(s.path)!} /></span>}
                    <span className="stop-caption"><Sentence text={s.caption} /></span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
      <p className="muted small">
        {answer.by === "ai" ? "Written by AI from this project's files. It can be wrong, so check the code before relying on it." : "Made from file names, function names and roads on the map, without AI."}
      </p>
      {onUseAi && <button type="button" className="more" onClick={onUseAi}>Answer with AI instead</button>}
    </Panel>
  );
}

export function WaitingPanel({ question, onClose }: { question: string; onClose: () => void }) {
  return (
    <Panel title={question} isQuestion focus onClose={onClose}>
      <p className="lead" role="status">Reading the files this is about. It usually takes a few seconds.</p>
      <span className="dashes" aria-hidden />
    </Panel>
  );
}
