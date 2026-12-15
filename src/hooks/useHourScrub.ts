import { useEffect, useRef, useState } from 'react';
import type React from 'react';

/**
 * Reading one bar of a 24-hour strip by finger or pointer: a drag shows the
 * hour under it, a touch release pins it, a second tap on the pinned bar (or
 * a tap anywhere else) lets go. Lifted out of RenewableMixCard on 15.12.2026,
 * unchanged, for the outage strip in OutagesCard — which the owner then asked
 * to open as a whole on a tap instead, so today the OZE strip is its only user.
 *
 * Spread `handlers` on the strip element and give it `ref={stripRef}` and
 * `touch-pan-y`, so a vertical drag still scrolls the page.
 */
export function useHourScrub(slots = 24) {
  // The hour under the pointer/finger while a gesture is actively in
  // progress (mouse hover anywhere on the strip, or a touch/pen currently
  // down), or null when nothing is being touched right now. Index into
  // `slots` directly (hour === slots[hour].hour by construction) rather than
  // searching — cheap and always in range because hourFromClientX below
  // clamps to 0-23.
  const [scrubHour, setScrubHour] = useState<number | null>(null);
  // Touch/pen only: the hour a tap or drag left pinned after release, showing
  // until it's explicitly cleared (see the three release paths below). Mouse
  // never sets this — a mouse can always re-hover, so there is nothing for it
  // to hold onto.
  const [latchedHour, setLatchedHour] = useState<number | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  /**
   * Unlatch path (b): a tap anywhere outside the strip. Scoped to only run
   * while something is actually latched — with nothing latched there is
   * nothing to listen for, and the listener attaches/detaches itself as
   * latchedHour changes rather than living for the component's whole life.
   * Capture phase, so an ancestor's stopPropagation elsewhere on the page
   * can't hide the tap from us.
   */
  useEffect(() => {
    if (latchedHour === null) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const strip = stripRef.current;
      if (strip && !strip.contains(event.target as Node)) {
        setLatchedHour(null);
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
  }, [latchedHour]);

  /**
   * Bar index from a pointer's clientX, computed against the strip
   * container's own box rather than per-bar hit-testing: once a touch drag
   * has called setPointerCapture (below), every subsequent pointermove keeps
   * targeting the captured element even as the finger crosses bar
   * boundaries, so per-bar handlers would stop firing mid-drag. Measuring
   * position against the container is what keeps the drag continuous.
   */
  const hourFromClientX = (clientX: number): number | null => {
    const rect = stripRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return null;
    const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 0.999999);
    return Math.floor(ratio * slots);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const hour = hourFromClientX(event.clientX);
    if (hour !== null) setScrubHour(hour);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    // Capture so a touch drag keeps reporting to this element even once the
    // finger strays outside the strip's bounds. Feature-detected: real
    // pointers all support it, but jsdom's PointerEvent (used in tests)
    // does not implement capture at all.
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    handlePointerMove(event);
  };

  const isTouchLike = (pointerType: string) => pointerType === 'touch' || pointerType === 'pen';

  /**
   * Release. A mouse can always come back and re-hover, so it just snaps back
   * to now (unchanged from before this feedback round). Touch/pen is
   * different: on a phone the reading would flash and vanish before it could
   * be read (the reported bug), and the finger itself is sitting over the bar
   * it just picked, blocking the view — so a tap or a drag-then-release
   * instead PINS the reading on the hour it landed on. Tapping that same
   * pinned hour again is the natural "undo" gesture, so it releases the pin;
   * tapping or dragging-to elsewhere just moves the pin there directly,
   * without requiring an unlatch step first.
   */
  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isTouchLike(event.pointerType)) {
      setScrubHour(null);
      return;
    }
    if (scrubHour !== null) {
      setLatchedHour((prev) => (scrubHour === prev ? null : scrubHour));
    }
    setScrubHour(null);
  };

  // Sliding off the strip: mouse-hover semantics only. A captured touch does
  // not fire this mid-gesture (capture keeps it targeted at the strip until
  // release/cancel), so this path is effectively mouse-only in practice —
  // it deliberately never touches latchedHour.
  const endHover = () => setScrubHour(null);

  // Unlatch path (c): the page's own scroll stealing the touch (touch-action:
  // pan-y below) fires this instead of pointerup — a full revert, the same
  // as if nothing had ever been touched, so any existing latch goes too.
  const handlePointerCancel = () => {
    setScrubHour(null);
    setLatchedHour(null);
  };


  return {
    stripRef,
    /** A gesture in progress — not a pin. */
    scrubHour,
    latchedHour,
    activeHour: scrubHour ?? latchedHour,
    handlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onPointerLeave: endHover,
    },
  };
}
