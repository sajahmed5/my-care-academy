"use client";

import { useEffect, useMemo, useState } from "react";
import { CourseClock } from "@/lib/course-clock";

// Isolated so the impure clock read stays out of the component/hook bodies.
const nowMs = () => Date.now();

/** What counts as touching the page. */
const TOUCHES = ["pointerdown", "pointermove", "touchstart", "touchmove", "keydown", "wheel", "scroll", "input"] as const;

/**
 * The course clock (lib/course-clock) wired to the page: the tab's
 * visibility pauses it, and any touch keeps it going. `watch` adds another
 * document, for course pages inside an iframe, whose events never reach ours.
 */
export function useCourseClock() {
  const [clock] = useState(() => new CourseClock(nowMs()));

  const api = useMemo(() => {
    const touch = () => clock.touch(nowMs());
    // A video or a recording, once the browser knows how long it runs. Told by
    // its duration, not its class: one in an iframe has the iframe's classes.
    const addMedia = (el: unknown) => {
      const seconds = (el as { duration?: unknown } | null)?.duration;
      if (typeof seconds === "number") clock.addVideo(el, seconds, nowMs());
    };
    const onMedia = (e: Event) => addMedia(e.target);
    return {
      seconds: () => clock.seconds(nowMs()),
      take: () => clock.take(nowMs()),
      /** Moved to another page of the course. */
      newPage: () => clock.newPage(nowMs()),
      /** Safe to call again with the same document: the browser keeps one listener. */
      watch: (doc: Document) => {
        for (const type of TOUCHES) doc.addEventListener(type, touch, { capture: true, passive: true });
        doc.addEventListener("loadedmetadata", onMedia, true);
        doc.querySelectorAll("video, audio").forEach(addMedia);
      },
      unwatch: (doc: Document) => {
        for (const type of TOUCHES) doc.removeEventListener(type, touch, { capture: true });
        doc.removeEventListener("loadedmetadata", onMedia, true);
      },
    };
  }, [clock]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") clock.hide(nowMs());
      else clock.show(nowMs());
    };
    if (document.visibilityState === "hidden") clock.hide(nowMs());
    document.addEventListener("visibilitychange", onVisibility);
    api.watch(document);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      api.unwatch(document);
    };
  }, [api, clock]);

  return api;
}
