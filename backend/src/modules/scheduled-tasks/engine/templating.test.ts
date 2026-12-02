import { describe, expect, test } from "bun:test";
import { humanSeconds, render, renderCommand, timeVars } from "./templating";

describe("render", () => {
  test("replaces known variables", () => {
    expect(render("Hi {player}, {online}/{maxPlayers}", {
      player: "Steve",
      online: "3",
      maxPlayers: "20",
    })).toBe("Hi Steve, 3/20");
  });

  test("unknown variables stay as written", () => {
    expect(render("{player} and {ghost}", { player: "Alex" })).toBe("Alex and {ghost}");
  });

  test("the old double brace form still works", () => {
    expect(render("backup-{{date}}", { date: "2026-12-02" })).toBe("backup-2026-12-02");
    expect(render("{{ date }}", { date: "x" })).toBe("x");
  });

  test("values are not parsed again", () => {
    expect(render("{a}", { a: "{b}", b: "nope" })).toBe("{b}");
  });

  test("a variable right before a closing brace keeps the brace", () => {
    expect(render('{"n": {online}}', { online: "3" })).toBe('{"n": 3}');
  });

  test("inherited object keys are not variables", () => {
    expect(render("{toString}", {})).toBe("{toString}");
  });
});

describe("renderCommand", () => {
  test("a variable can't add a second command", () => {
    expect(renderCommand("say {message}", { message: "hi\nop Steve\r\nx" })).toBe(
      "say hi op Steve x",
    );
  });

  test("line breaks in the template itself are kept", () => {
    expect(renderCommand("say {a}\nsay b", { a: "1" })).toBe("say 1\nsay b");
  });
});

describe("timeVars", () => {
  test("formats in the task timezone", () => {
    const now = Date.parse("2026-12-02T23:30:05Z");
    expect(timeVars(now, "UTC")).toEqual({
      date: "2026-12-02",
      time: "23:30",
      datetime: "2026-12-02 23:30",
      stamp: "2026-12-02_23-30-05",
    });
    expect(timeVars(now, "Asia/Tokyo").date).toBe("2026-12-03");
  });
});

describe("humanSeconds", () => {
  test("minutes and seconds", () => {
    expect(humanSeconds(300)).toBe("5 min");
    expect(humanSeconds(90)).toBe("1 min 30 s");
    expect(humanSeconds(45)).toBe("45 s");
  });
});
