/** Unlock sheet close rule from the prototype: a drag or a flick can dismiss it. */
export function sheetShouldClose(position: number, velocity: number) {
  return position + velocity * 0.15 > 0.35;
}
