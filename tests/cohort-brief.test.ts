import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { CohortGroup } from "../packages/schemas/src/cohorts";

vi.mock("../apps/legibility-studio/lib/adapter-init", () => ({ getAnthropicAdapter: vi.fn() }));

import { buildFamily, cohortProblem } from "../apps/legibility-studio/lib/family-generator";
import { briefFor } from "../apps/legibility-studio/lib/cohort-store";

const today = new Date("2026-12-18");
const group: CohortGroup = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "data", "cohorts", "young-families.json"), "utf-8"),
);
const cohort = (id: string) => group.cohorts.find((c) => c.id === id)!;

const reply = (people: Array<Record<string, unknown>>, links: unknown[], partnerships: unknown[] = []) => ({
  name: "Example family",
  address: { line_1: "1 Sample Street", city: "Placeholder Town", postcode: "AB1 2CD" },
  people,
  partnerships,
  parentLinks: links,
});
const adult = (key: string, name: string, born: string, extra = {}) => ({
  key, name, dateOfBirth: born, generation: 0, livesAtFamilyAddress: true, ...extra,
});
const child = (key: string, name: string, born: string, extra = {}) => ({
  key, name, dateOfBirth: born, generation: 1, livesAtFamilyAddress: true, ...extra,
});
const link = (c: string, p: string, role = "mother") => ({ child: c, parent: p, role, type: "birth" });

describe("A family generated for a cohort", () => {
  it("is accepted for each Young families cohort when it meets the rule", () => {
    const cases: Array<[string, ReturnType<typeof reply>]> = [
      ["yf1-expectant-mother", reply([adult("a", "Sam Example", "1996-01-01", { pregnancyDueDate: "2027-04-01" })], [])],
      ["yf2-mother-with-new-baby", reply([adult("a", "Sam Example", "1996-01-01"), child("b", "Kit Example", "2026-08-01")], [link("b", "a")])],
      ["yf3-young-mother", reply([adult("a", "Sam Example", "2005-01-01"), child("b", "Kit Example", "2024-08-01")], [link("b", "a")])],
      ["yf4-striving-single-mother", reply([adult("a", "Sam Example", "1990-01-01", { employmentStatus: "part-time employed" }), child("b", "Kit Example", "2017-08-01", { specialNeeds: "Placeholder need" })], [link("b", "a")])],
      ["yf5-working-parent", reply(
        [adult("a", "Sam Example", "1990-01-01", { employmentStatus: "employed" }), adult("c", "Jo Example", "1991-01-01", { employmentStatus: "self-employed" }), child("b", "Kit Example", "2017-08-01")],
        [link("b", "a"), link("b", "c", "father")],
        [{ between: ["a", "c"], type: "married" }],
      )],
    ];
    for (const [id, family] of cases) {
      expect(cohortProblem(buildFamily(family, new Set(), today), cohort(id), today), id).toBeNull();
    }
  });

  it("is refused, with the conditions named, when nobody in it is in the cohort", () => {
    const built = buildFamily(
      reply([adult("a", "Sam Example", "1996-01-01"), child("b", "Kit Example", "2026-08-01")], [link("b", "a", "parent")]),
      new Set(),
      today,
    );
    expect(cohortProblem(built, cohort("yf2-mother-with-new-baby"), today)).toContain("is recorded as a mother");
  });

  it("gets a brief that states every condition of the rule", () => {
    expect(briefFor(cohort("yf2-mother-with-new-baby"))).toBe(
      "A family with one adult who is recorded as a mother, and has a child under 12 months old. Record them as mother on the parent link.",
    );
  });
});
