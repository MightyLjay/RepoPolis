// Whether this browser can draw the 3D city.

/** The little of a canvas that the check needs. */
interface Canvas {
  getContext(kind: "webgl2"): { getExtension(name: "WEBGL_lose_context"): { loseContext(): void } | null } | null;
}

/**
 * Asking costs a drawing context. A page may hold about 16 of them, and the browser drops the oldest when there
 * are more, which can be the city's own. So the context is given back straight away, and the answer is kept.
 */
export function webglCheck(newCanvas: () => Canvas): () => boolean {
  let known: boolean | undefined;
  return () => {
    if (known === undefined) {
      let gl: ReturnType<Canvas["getContext"]> = null;
      try {
        gl = newCanvas().getContext("webgl2");
      } catch {
        // Some browsers throw instead of saying no.
      }
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      known = !!gl;
    }
    return known;
  };
}

export const canShow3D = webglCheck(() => document.createElement("canvas") as unknown as Canvas);
