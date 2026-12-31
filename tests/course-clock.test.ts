import { describe, expect, it } from "vitest";
import { CourseClock, IDLE_MS, MAX_SAVE_SECONDS, creditedSeconds } from "../lib/course-clock";

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;

describe("the course clock", () => {
  it("counts time on screen", () => {
    const c = new CourseClock(0);
    c.touch(2 * MIN);
    expect(c.seconds(3 * MIN)).toBe(180);
  });

  it("pauses five minutes after the last touch, and runs again at the next", () => {
    expect(IDLE_MS).toBe(5 * MIN);
    const c = new CourseClock(0);
    c.touch(1 * MIN);
    expect(c.seconds(3 * HOUR)).toBe(6 * 60);
    c.touch(3 * HOUR);
    expect(c.seconds(3 * HOUR + 2 * MIN)).toBe(8 * 60);
  });

  it("counts nothing while hidden, however long", () => {
    const c = new CourseClock(0);
    c.hide(1 * MIN);
    c.show(150 * HOUR);
    expect(c.seconds(150 * HOUR)).toBe(60);
    expect(c.seconds(150 * HOUR + 30 * SEC)).toBe(90);
  });

  it("counts at most five minutes when a laptop sleeps with the course on screen", () => {
    const c = new CourseClock(0);
    c.hide(60 * HOUR);
    c.show(61 * HOUR);
    expect(c.seconds(61 * HOUR)).toBe(5 * 60);
  });

  it("allows the length of a video on top of the five minutes, on its own page only", () => {
    const c = new CourseClock(0);
    const video = {};
    c.addVideo(video, 12 * 60, 0);
    c.addVideo(video, 12 * 60, 0);
    expect(c.seconds(3 * HOUR)).toBe(17 * 60);
    c.newPage(3 * HOUR);
    expect(c.take(6 * HOUR)).toBe(22 * 60);
    c.addVideo(video, Number.NaN, 6 * HOUR);
    c.addVideo(video, Number.POSITIVE_INFINITY, 6 * HOUR);
    c.touch(6 * HOUR);
    expect(c.take(9 * HOUR)).toBe(5 * 60);
  });

  it("does not depend on whether the save or the pause hears the tab hide first", () => {
    const c = new CourseClock(0);
    expect(c.take(90 * SEC)).toBe(90);
    c.hide(90 * SEC);
    c.show(HOUR);
    expect(c.take(HOUR)).toBe(0);
  });

  it("starts again after a save, keeping the part-second", () => {
    const c = new CourseClock(0);
    expect(c.take(1500)).toBe(1);
    expect(c.take(2000)).toBe(1);
    expect(c.take(2000)).toBe(0);
  });
});

describe("what the server adds", () => {
  it("caps a save, so a tab still running the old page can't add days", () => {
    expect(creditedSeconds(125)).toBe(125);
    expect(creditedSeconds(548_963)).toBe(MAX_SAVE_SECONDS);
    expect(creditedSeconds(-5)).toBe(0);
    expect(creditedSeconds(Number.NaN)).toBe(0);
  });
});
