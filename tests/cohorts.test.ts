import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cohortCoverage, type CohortGroup } from "../packages/schemas/src/cohorts";
import type { Family } from "../packages/schemas/src/family";

type Json = Record<string, unknown>;

const DATA = path.join(__dirname, "..", "data");
const readAll = <T>(dir: string): T[] =>
  fs
    .readdirSync(path.join(DATA, dir))
    .filter((file) => file.endsWith(".json"))
    .map((file) => JSON.parse(fs.readFileSync(path.join(DATA, dir, file), "utf-8")));

const people = Object.fromEntries(readAll<Json>("simulated/users").map((p) => [p.id as string, p]));
const families = readAll<Family>("simulated/families");
const groups = readAll<CohortGroup>("cohorts");

describe("Data integrity — cohorts", () => {
  it("every cohort has an id of its own, a definition and at least one service", () => {
    const cohorts = groups.flatMap((group) => group.cohorts);
    expect(new Set(cohorts.map((cohort) => cohort.id)).size).toBe(cohorts.length);
    for (const cohort of cohorts) {
      expect(cohort.definition, cohort.id).not.toBe("");
      expect(cohort.services.length, cohort.id).toBeGreaterThan(0);
    }
  });

  it("every cohort has at least one person in it today", () => {
    const empty = groups.flatMap((group) =>
      Object.entries(cohortCoverage(group.cohorts, families, people))
        .filter(([, members]) => members.length === 0)
        .map(([cohortId]) => cohortId),
    );
    expect(empty).toEqual([]);
  });
});
