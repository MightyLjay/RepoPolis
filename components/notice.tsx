"use client";

import { useLayoutEffect, useRef } from "react";

interface Props {
  text: string;
  onClose: () => void;
  /** Told how many pixels of the city it covers, from the top, and 0 when it's gone. */
  onCover?: (pixels: number) => void;
}

/** Something to know about this city, until someone presses OK. */
export function Notice({ text, onClose, onCover }: Props) {
  const box = useRef<HTMLDivElement>(null);
  // It's higher on a phone, where the text takes more lines, so it's measured.
  useLayoutEffect(() => {
    const it = box.current!, stage = it.closest(".stage");
    if (!onCover || !stage) return;
    const measure = () => onCover(Math.round(it.getBoundingClientRect().bottom - stage.getBoundingClientRect().top));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(it);
    return () => {
      watch.disconnect();
      onCover(0);
    };
  }, [onCover]);
  return (
    <div className="notice" role="status" ref={box}>
      <p>{text}</p>
      <button type="button" onClick={onClose}>OK</button>
    </div>
  );
}
