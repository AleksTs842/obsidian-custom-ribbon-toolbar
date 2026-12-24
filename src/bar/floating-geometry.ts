import type { FloatingPlacement } from '../types';

export interface RectLike {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface FloatingPosition {
  left: number;
  top: number;
  side: 'above' | 'below';
}

export const FLOATING_GAP = 8;
export const FLOATING_EDGE = 8;

export function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

export function intersects(a: RectLike, b: RectLike): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/** Pick the first and last visible selection lines for above/below placement. */
export function selectAnchorRects(
  rects: RectLike[],
  host: RectLike,
): { above: RectLike; below: RectLike } | null {
  const visible = rects.filter(rect => (
    rect.width > 0
    && rect.height > 0
    && intersects(rect, host)
  ));
  if (!visible.length) return null;

  let above = visible[0];
  let below = visible[0];
  for (const rect of visible) {
    if (rect.top < above.top) above = rect;
    if (rect.bottom > below.bottom) below = rect;
  }
  return { above, below };
}

export function placeFloatingBar(input: {
  above: RectLike;
  below: RectLike;
  panel: { width: number; height: number };
  host: RectLike;
  placement: FloatingPlacement;
}): FloatingPosition | null {
  const { above, below, panel, host, placement } = input;
  if (panel.width <= 0 || panel.height <= 0) return null;

  const availableWidth = host.right - host.left - FLOATING_EDGE * 2;
  if (availableWidth <= 0 || panel.width > availableWidth) return null;

  const canAbove = above.top - panel.height - FLOATING_GAP >= host.top + FLOATING_EDGE;
  const canBelow = below.bottom + FLOATING_GAP + panel.height <= host.bottom - FLOATING_EDGE;

  let side: 'above' | 'below' | null;
  if (placement === 'below') {
    side = canBelow ? 'below' : canAbove ? 'above' : null;
  } else {
    side = canAbove ? 'above' : canBelow ? 'below' : null;
  }
  if (!side) return null;

  const anchor = side === 'above' ? above : below;
  const centerX = anchor.left + anchor.width / 2;
  const left = clamp(
    centerX - panel.width / 2,
    host.left + FLOATING_EDGE,
    host.right - panel.width - FLOATING_EDGE,
  );
  const top = side === 'above'
    ? anchor.top - panel.height - FLOATING_GAP
    : anchor.bottom + FLOATING_GAP;

  return {
    left: left - host.left,
    top: top - host.top,
    side,
  };
}
