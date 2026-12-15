"use client";

import { useFrame } from "@react-three/fiber";
import { useRef, type RefObject } from "react";
import { Vector3 } from "three";
import type { Sign } from "../../lib/city/signs.ts";

/** Moves the HTML signs along with the camera. Runs inside the canvas, the signs live outside it. */
export function SignMover({ signs, layer, hidden }: { signs: Sign[]; layer: RefObject<HTMLDivElement | null>; hidden: RefObject<number> }) {
  const at = useRef(new Vector3());
  const order = useRef<{ signs: Sign[]; sorted: number[] }>({ signs: [], sorted: [] });

  useFrame(({ camera, size }) => {
    const elements = layer.current?.children;
    if (!elements || elements.length !== signs.length) return;
    if (order.current.signs !== signs) order.current = { signs, sorted: signs.map((_, i) => i).sort((a, b) => signs[b].priority - signs[a].priority) };
    const taken: { l: number; r: number; t: number; b: number }[] = [];
    for (const i of order.current.sorted) {
      const sign = signs[i];
      const element = elements[i] as HTMLElement;
      at.current.set(sign.x, sign.y, sign.z).project(camera);
      const x = ((at.current.x + 1) / 2) * size.width;
      const y = ((1 - at.current.y) / 2) * size.height;
      let show = at.current.z < 1 && x > -40 && x < size.width + 40 && y > 20 && y < size.height + 20 && hidden.current! < 0.5;
      if (show) {
        // Estimated from the text, because measuring the real size of 50 signs every frame is slow.
        const half = Math.max(sign.text.length * 4.6, (sign.detail?.length ?? 0) * 3.4) + 14;
        const box = { l: x - half, r: x + half, t: y - (sign.detail ? 58 : 38), b: y };
        show = !taken.some((o) => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t);
        if (show) taken.push(box);
      }
      element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      element.classList.toggle("gone", !show);
    }
  });
  return null;
}

export function SignLayer({ signs, layer, onPick }: { signs: Sign[]; layer: RefObject<HTMLDivElement | null>; onPick?: (sign: Sign) => void }) {
  return (
    <div className="signs" ref={layer}>
      {signs.map((sign) => (
        <div key={sign.key} className={`sign sign-${sign.kind} gone`}>
          {/* Signs are extra click targets. Keyboard users get the same places from the list and search. */}
          <button type="button" tabIndex={-1} onClick={() => onPick?.(sign)}>
            <span className="sign-text">{sign.text}</span>
            {sign.detail && <span className="sign-detail">{sign.detail}</span>}
          </button>
        </div>
      ))}
    </div>
  );
}
