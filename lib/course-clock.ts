/**
 * How long a learner has really spent on a course (Ammara, 31 Dec 2026).
 *
 * The players used to take the time between two saves, so a course left open
 * in a background tab, or on a laptop that was asleep, counted all of it: one
 * 22-minute course reached 152 hours. This counts only while the course is on
 * screen, and only up to IDLE_MS after the learner last touched the page. On a
 * page with a video, that is IDLE_MS and the length of the video: nobody
 * touches the page while they watch.
 *
 * Every method takes the time now, so it can be tested without waiting.
 */

/** Five minutes without a touch, a key, a scroll or a mouse move, and it pauses. */
export const IDLE_MS = 5 * 60 * 1000;

export class CourseClock {
  private counted = 0;
  private from: number;
  private lastTouch: number;
  private onScreen = true;
  /** The videos on this page, by what they are, and how long each runs in ms. */
  private videos = new Map<unknown, number>();

  constructor(now: number) {
    this.from = now;
    this.lastTouch = now;
  }

  /** How long it runs without a touch on this page. */
  private allowed(): number {
    let ms = IDLE_MS;
    for (const length of this.videos.values()) ms += length;
    return ms;
  }

  /** This page has a video this many seconds long. Telling it twice is fine. */
  addVideo(video: unknown, seconds: number, now: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    this.settle(now);
    this.videos.set(video, seconds * 1000);
  }

  /** Another page of the course: the last one's videos no longer count. */
  newPage(now: number): void {
    this.settle(now);
    this.videos.clear();
    this.lastTouch = now;
  }

  /** Adds what has passed since the last look, as far as it counts. */
  private settle(now: number): void {
    if (this.onScreen) {
      const until = Math.min(now, this.lastTouch + this.allowed());
      if (until > this.from) this.counted += until - this.from;
    }
    this.from = now;
  }

  /** The learner did something: it runs, or runs again after a pause. */
  touch(now: number): void {
    this.settle(now);
    this.lastTouch = now;
  }

  /** The tab was hidden, the window minimised or the phone locked. */
  hide(now: number): void {
    this.settle(now);
    this.onScreen = false;
  }

  /** Back on screen, which counts as a touch. */
  show(now: number): void {
    this.settle(now);
    this.onScreen = true;
    this.lastTouch = now;
  }

  /** Whole seconds not yet taken. */
  seconds(now: number): number {
    this.settle(now);
    return Math.floor(this.counted / 1000);
  }

  /** The seconds to save, starting again from nought; the part-second carries over. */
  take(now: number): number {
    const s = this.seconds(now);
    this.counted -= s * 1000;
    return s;
  }
}

/**
 * The most one save can add: a page saves as it's finished, so this leaves
 * room for the longest video we'd use. A tab still open from before the clock was fixed would
 * otherwise send every hour since.
 */
export const MAX_SAVE_SECONDS = 60 * 60;

/** What the server adds for a save: never negative, never more than the most. */
export function creditedSeconds(sent: number): number {
  return Number.isFinite(sent) ? Math.min(MAX_SAVE_SECONDS, Math.max(0, Math.round(sent))) : 0;
}
