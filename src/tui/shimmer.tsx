/** @jsxImportSource @opentui/solid */
import { parseColor, RGBA } from "@opentui/core";
import type { JSX } from "@opentui/solid";
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";

const FRAME_MS = 90;
/** Columns the highlight is wide on either side of its head. */
const HALF_WIDTH = 3;

function mixColor(from: RGBA, to: RGBA, amount: number): RGBA {
  const [r1, g1, b1, a1] = from.toInts();
  const [r2, g2, b2, a2] = to.toInts();
  const mix = (start: number, end: number) => Math.round(start + (end - start) * amount);
  return RGBA.fromInts(mix(r1, r2), mix(g1, g2), mix(b1, b2), mix(a1, a2));
}

/**
 * A short label with a moving highlight, used while its panel is loading or refreshing.
 * The text stays the same width and position; only each character's color moves.
 */
export function ShimmerText(props: {
  text: string;
  active: boolean;
  color: RGBA;
  dim: RGBA;
  bold?: boolean;
  onClick?: () => void;
}): JSX.Element {
  const [frame, setFrame] = createSignal(0);
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = undefined;
  };
  createEffect(() => {
    stop();
    if (!props.active) {
      setFrame(0);
      return;
    }
    timer = setInterval(() => setFrame((value) => value + 1), FRAME_MS);
  });
  onCleanup(stop);

  const base = createMemo(() => parseColor(props.color));
  const dim = createMemo(() => parseColor(props.dim));
  const characters = () => [...props.text];
  const sweep = () => characters().length + HALF_WIDTH * 2;
  const colorAt = (index: number) => {
    if (!props.active) return props.color;
    const head = (frame() % sweep()) - HALF_WIDTH;
    const strength = Math.max(0, 1 - Math.abs(index - head) / HALF_WIDTH);
    return mixColor(dim(), base(), strength);
  };

  return (
    <text
      wrapMode="none"
      selectable={false}
      onMouseUp={(event) => {
        if (event.button === 0) props.onClick?.();
      }}
    >
      {characters().map((character, index) => (
        <span style={{ fg: colorAt(index), bold: props.bold }}>{character}</span>
      ))}
    </text>
  );
}
