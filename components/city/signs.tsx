"use client";

import { useFrame } from "@react-three/fiber";
import { useRef, type MouseEvent, type RefObject } from "react";
import { Vector3, type Camera } from "three";
import { halfWidthOf, placeStops, POST_FROM_CORNER, SIGN_HEIGHT, touches, type Box, type Sign } from "../../lib/city/signs.ts";

interface MoverProps {
  signs: Sign[];
  layer: RefObject<HTMLDivElement | null>;
  /** Pixels on the right and at the bottom that a panel covers. */
  covered: number;
  coveredBelow: number;
  /** How far the left side of the camera buttons is from the right of the picture. They stand at the bottom. */
  cameraButtons: number;
}

/** How high the five camera buttons are together, with the room below them, in pixels. */
const CAMERA_BUTTONS_HIGH = 240;

/** Everything that can lie over the city. */
const OVER_CITY = ".panel, .legend, .tour-bar, .camera-buttons, .notice, .city-start button, .start-card, .start-caption";
/** Seconds between two looks at where those are, because measuring is slow. */
const LOOK_AGAIN = 0.2;

/** Moves the HTML signs along with the camera. Runs inside the canvas, the signs live outside it. */
export function SignMover({ signs, layer, covered, coveredBelow, cameraButtons }: MoverProps) {
  const at = useRef(new Vector3());
  const order = useRef<{ signs: Sign[]; sorted: number[]; widths: number[] }>({ signs: [], sorted: [], widths: [] });
  const onScreen = (sign: Sign, camera: Camera, size: { width: number; height: number }, top = 20) => {
    at.current.set(sign.x, sign.y, sign.z).project(camera);
    const x = ((at.current.x + 1) / 2) * size.width, y = ((1 - at.current.y) / 2) * size.height;
    return { x, y, seen: at.current.z < 1 && x > -40 && x < size.width + 40 && y > top && y < size.height + 20 };
  };

  /** The part of the screen that the building under a sign takes up. */
  const buildingOf = ({ x, z, on }: Sign, camera: Camera, size: { width: number; height: number }): Box | null => {
    if (!on) return null;
    const box = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
    for (const [sx, sz] of CORNERS) for (const y of [0, on.h]) {
      at.current.set(x + (sx * on.w) / 2, y, z + (sz * on.d) / 2).project(camera);
      if (at.current.z >= 1) return null; // behind the camera
      const left = ((at.current.x + 1) / 2) * size.width, top = ((1 - at.current.y) / 2) * size.height;
      Object.assign(box, { l: Math.min(box.l, left), r: Math.max(box.r, left), t: Math.min(box.t, top), b: Math.max(box.b, top) });
    }
    return box;
  };

  const over = useRef<{ boxes: Box[]; age: number }>({ boxes: [], age: Infinity });
  const lookOver = (seconds: number) => {
    over.current.age += seconds;
    if (over.current.age < LOOK_AGAIN) return over.current.boxes;
    const { left, top } = layer.current!.getBoundingClientRect();
    const boxes = [...document.querySelectorAll(OVER_CITY)].map((it) => it.getBoundingClientRect()).filter((box) => box.width);
    over.current = { boxes: boxes.map((box) => ({ l: box.left - left, r: box.right - left, t: box.top - top, b: box.bottom - top })), age: 0 };
    return over.current.boxes;
  };

  useFrame(({ camera, size }, seconds) => {
    const elements = layer.current?.children;
    if (!elements || elements.length !== signs.length) return;
    const covers = lookOver(seconds);
    if (order.current.signs !== signs) order.current = { signs, sorted: signs.map((_, i) => i).sort((a, b) => signs[b].priority - signs[a].priority), widths: [] };
    const taken: Box[] = [];
    let stopsDone = false;
    // Where the open building is on the screen. Signs of other places don't hang in front of its floors.
    const front = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
    const half = size.width < 600 ? 8.5 : 10; // half the height of a floor's tag
    let above = -Infinity; // the bottom of the tag on the floor above
    const buttons = cameraButtons ? { l: size.width - cameraButtons, r: size.width, t: size.height - CAMERA_BUTTONS_HIGH, b: size.height } : null;
    const lit = signs.flatMap((sign) => buildingOf(sign, camera, size) ?? []);
    for (const i of order.current.sorted) {
      const sign = signs[i];
      const element = elements[i] as HTMLElement;
      if (sign.beside) {
        // A floor's tag hangs at the corner that's furthest to the right on the screen.
        let x = -Infinity, y = 0, behind = false;
        for (const [sx, sz] of CORNERS) {
          at.current.set(sign.x + (sx * sign.beside.w) / 2, sign.y, sign.z + (sz * sign.beside.d) / 2).project(camera);
          if (at.current.z >= 1) behind = true;
          if (at.current.x > x) { x = at.current.x; y = at.current.y; }
          const left = ((at.current.x + 1) / 2) * size.width, top = ((1 - at.current.y) / 2) * size.height;
          Object.assign(front, { l: Math.min(front.l, left), r: Math.max(front.r, left), t: Math.min(front.t, top), b: Math.max(front.b, top) });
        }
        const width = (order.current.widths[i] ||= element.offsetWidth); // measured once, because measuring is slow
        // On a narrow screen it moves over the building rather than off the edge.
        x = Math.min(((x + 1) / 2) * size.width + 10, size.width - Math.max(0, covered) - width - 6);
        y = ((1 - y) / 2) * size.height;
        // Low floors are closer together than their tags are high, so a tag may move down a little.
        if (above - (y - half) < half) y = Math.max(y, above + half + 0.01); // a hair, so rounding can't make them overlap
        if (buttons && y + half > buttons.t) x = Math.min(x, buttons.l - width - 6);
        const box = { l: x, r: x + width, t: y - half, b: y + half };
        const show = !behind && x > -width && y > 14 && y < size.height - coveredBelow - 12 && !taken.some((o) => touches(box, o));
        if (show) {
          taken.push(box);
          above = box.b;
        }
        element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-50%)`;
        element.classList.toggle("gone", !show);
        continue;
      }
      if (sign.short) {
        // The stops of an answer are placed together, so that a long name doesn't hide the number of the next stop.
        if (stopsDone) continue;
        stopsDone = true;
        const from = Math.max(0, -covered), to = size.width - Math.max(0, covered);
        const stops = order.current.sorted.filter((k) => signs[k].short).map((k) => ({ k, ...onScreen(signs[k], camera, size, 0) }));
        // A roof behind the card of the tour gets no sign: that would only point at the card.
        const hidden = ({ x, y }: { x: number; y: number }) => covers.some((o) => x > o.l && x < o.r && y > o.t && y < o.b);
        const seen = stops.filter((s) => s.seen && s.x > from - 40 && s.x < to + 40 && !hidden(s));
        const places = placeStops(seen.map(({ k, x, y }) => ({ x, y, text: signs[k].text, short: signs[k].short! })), from, to, [...taken, front, ...covers], size.height);
        for (const { k } of stops) if (!seen.some((s) => s.k === k)) elements[k].classList.add("gone");
        seen.forEach(({ k, x, y }, n) => {
          const stop = elements[k] as HTMLElement, place = places[n];
          stop.classList.toggle("gone", !place);
          if (!place) return;
          const { box, whole, up } = place, middle = (box.l + box.r) / 2, reach = (box.r - box.l) / 2 - POST_FROM_CORNER;
          taken.push(box);
          stop.classList.toggle("short", !whole);
          stop.style.transform = `translate(${middle.toFixed(1)}px, ${(y - up).toFixed(1)}px) translate(-50%, -100%)`;
          stop.style.setProperty("--up", `${up.toFixed(1)}px`);
          stop.style.zIndex = up > 0 ? "-1" : ""; // its post goes behind the sign below it
          stop.style.setProperty("--post", `${Math.max(-reach, Math.min(reach, x - middle)).toFixed(1)}px`); // still on its roof
        });
        continue;
      }
      const { x, y, seen } = onScreen(sign, camera, size);
      let show = seen;
      if (show) {
        // Estimated from the text, because measuring the real size of 50 signs every frame is slow.
        const width = sign.kind === "district" ? Math.max(sign.text.length * 4.6, (sign.detail?.length ?? 0) * 3.4) + 14 : halfWidthOf(sign.text) + 3;
        const half = Math.min(size.width * 0.35, width);
        const box = { l: x - half, r: x + half, t: y - (sign.detail ? 58 : SIGN_HEIGHT), b: y };
        // What the visitor asked for goes first: a folder's sign in front of it would hide it. And half a name says nothing,
        // so the sign of a folder is there with all of its text, or not at all.
        const extra = sign.kind === "district" && sign.priority < 9000;
        const whole = !extra || (box.l > 0 && box.r < size.width && box.t > 0 && box.b < size.height && !covers.some((o) => touches(box, o)));
        show = whole && !(buttons && touches(box, buttons)) && ![...taken, front, ...(extra ? lit : [])].some((o) => touches(box, o));
        if (show) taken.push(box);
      }
      element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      element.classList.toggle("gone", !show);
    }
  });
  return null;
}

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

interface LayerProps {
  signs: Sign[];
  layer: RefObject<HTMLDivElement | null>;
  /** The sign that should stand out, because the mouse is on what it belongs to. */
  active?: string | null;
  onPick?: (sign: Sign) => void;
  onHover?: (sign: Sign | null) => void;
}

export function SignLayer({ signs, layer, active, onPick, onHover }: LayerProps) {
  // Dragging the city by a sign isn't a click on that sign.
  const from = useRef({ x: 0, y: 0 });
  const click = (e: MouseEvent, sign: Sign) => {
    if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) < 8 || e.detail === 0) onPick?.(sign);
  };
  return (
    <div className="signs" ref={layer} onPointerDown={(e) => { from.current = { x: e.clientX, y: e.clientY }; }}>
      {signs.map((sign) => (
        <div key={sign.key} className={`sign sign-${sign.kind} gone`} data-on={sign.key === active || undefined}>
          {/* Signs are extra click targets. Keyboard users get the same places from the list and search. */}
          <button type="button" tabIndex={-1} aria-label={sign.short && sign.text} onClick={(e) => click(e, sign)} onPointerEnter={() => onHover?.(sign)} onPointerLeave={() => onHover?.(null)}>
            {sign.beside && <span className="swatch" style={{ background: sign.beside.color }} aria-hidden />}
            <span className="sign-text">{sign.short ? <>{sign.short}<span className="sign-name">{sign.text.slice(sign.short.length)}</span></> : sign.text}</span>
            {sign.detail && <span className="sign-detail">{sign.detail}</span>}
          </button>
        </div>
      ))}
    </div>
  );
}
