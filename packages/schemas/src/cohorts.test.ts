import { describe, expect, it } from "vitest";
import { cohortCoverage, cohortsOf, matchesCohortRule, type Cohort } from "./cohorts";
import type { Family } from "./family";

const today = new Date("2026-12-18");

const person = (id: string, dateOfBirth: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" "),
  date_of_birth: dateOfBirth,
  ...extra,
});

const people = {
  "sam-example": person("sam-example", "1990-03-01", { employment_status: "employed" }),
  "jo-example": person("jo-example", "1991-07-10", {
    employment: { jo: { status: "Employed" }, sam: { status: "Employed" } },
  }),
  "kit-example": person("kit-example", "2018-05-05"),
  "ash-example": person("ash-example", "2004-02-02", { employment_status: "unemployed" }),
  "bea-example": person("bea-example", "2026-09-01", { specialNeeds: { condition: "placeholder" } }),
  "lee-example": person("lee-example", "1995-01-01", { pregnancy: { dueDate: "2027-03-01" } }),
  "pat-example": person("pat-example", "1995-01-01", { pregnancy: { dueDate: "2026-08-12" } }),
};

const couple: Family = {
  id: "example-family",
  name: "Example family",
  members: [],
  partnerships: [{ between: ["sam-example", "jo-example"], type: "living-together" }],
  parentLinks: [
    { child: "kit-example", parent: "sam-example", role: "parent", type: "birth" },
    { child: "kit-example", parent: "jo-example", role: "parent", type: "adopted" },
  ],
};

const lone: Family = {
  id: "ash-family",
  name: "Ash family",
  members: [
    { personId: "ash-example", generation: 0, livesAtFamilyAddress: true },
    { personId: "bea-example", generation: 1, livesAtFamilyAddress: true },
  ],
  partnerships: [],
  parentLinks: [{ child: "bea-example", parent: "ash-example", role: "mother", type: "birth" }],
};

describe("matchesCohortRule", () => {
  it("counts someone as expecting only while the due date is ahead", () => {
    expect(matchesCohortRule({ expecting: true }, "lee-example", undefined, people, today)).toBe(true);
    expect(matchesCohortRule({ expecting: true }, "pat-example", undefined, people, today)).toBe(false);
  });

  it("finds a mother with a baby under 12 months, and stops once the baby is one", () => {
    const rule = { parentRole: "mother", youngestChildUnderMonths: 12 } as const;
    expect(matchesCohortRule(rule, "ash-example", lone, people, today)).toBe(true);
    expect(matchesCohortRule(rule, "ash-example", lone, people, new Date("2027-09-01"))).toBe(false);
    expect(matchesCohortRule(rule, "sam-example", couple, people, today)).toBe(false);
  });

  it("applies the age band on the date asked about", () => {
    const rule = { parentRole: "mother", age: { min: 16, max: 24 }, dependentChild: true } as const;
    expect(matchesCohortRule(rule, "ash-example", lone, people, today)).toBe(true);
    expect(matchesCohortRule(rule, "ash-example", lone, people, new Date("2029-02-02"))).toBe(false);
  });

  it("reads special needs from the child's own record", () => {
    const rule = {
      partnered: false,
      dependentChild: true,
      childWithSpecialNeeds: true,
      work: "underemployed",
    } as const;
    expect(matchesCohortRule(rule, "ash-example", lone, people, today)).toBe(true);
    expect(matchesCohortRule(rule, "sam-example", couple, people, today)).toBe(false);
  });

  it("reads a partner's job from the couple's record when their own has none", () => {
    const rule = { partnered: true, dependentChild: true, work: "working", partnerWorking: true } as const;
    expect(matchesCohortRule(rule, "sam-example", couple, people, today)).toBe(true);
    expect(matchesCohortRule(rule, "jo-example", couple, people, today)).toBe(true);
  });

  it("drops a working parent once the youngest child is 18, or the couple has parted", () => {
    const rule = { partnered: true, dependentChild: true, work: "working", partnerWorking: true } as const;
    expect(matchesCohortRule(rule, "sam-example", couple, people, new Date("2036-05-05"))).toBe(false);
    const parted: Family = {
      ...couple,
      partnerships: [{ between: ["sam-example", "jo-example"], type: "separated" }],
    };
    expect(matchesCohortRule(rule, "sam-example", parted, people, today)).toBe(false);
  });

  it("never places someone who has died", () => {
    const withDeath = { ...people, "lee-example": { ...people["lee-example"], dateOfDeath: "2026-11-01" } };
    expect(matchesCohortRule({ expecting: true }, "lee-example", undefined, withDeath, today)).toBe(false);
  });
});

describe("cohortsOf and cohortCoverage", () => {
  const cohorts: Cohort[] = [
    { id: "expecting", name: "Expecting", definition: "", rule: { expecting: true }, services: [] },
    {
      id: "new-baby",
      name: "New baby",
      definition: "",
      rule: { parentRole: "mother", youngestChildUnderMonths: 12 },
      services: [],
    },
    { id: "over-ninety", name: "Over ninety", definition: "", rule: { age: { min: 90 } }, services: [] },
  ];

  it("lists every cohort a person is in", () => {
    expect(cohortsOf("ash-example", lone, people, cohorts, today).map((c) => c.id)).toEqual(["new-baby"]);
  });

  it("lists members per cohort and leaves an unrepresented cohort empty", () => {
    expect(cohortCoverage(cohorts, [couple, lone], people, today)).toEqual({
      expecting: ["lee-example"],
      "new-baby": ["ash-example"],
      "over-ninety": [],
    });
  });
});
