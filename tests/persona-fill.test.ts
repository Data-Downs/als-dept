import { describe, expect, it, vi } from "vitest";

vi.mock("../apps/legibility-studio/lib/adapter-init", () => ({ getAnthropicAdapter: vi.fn() }));

import {
  fillBrief,
  fillGaps,
  isAdult,
  passagesAbout,
  withFactsHeldByFamily,
  withoutOtherPeople,
} from "../apps/legibility-studio/lib/persona-fill";
import type { Family } from "../packages/schemas/src/family";

const today = new Date("2026-12-18");

describe("Filling in a thin person", () => {
  it("keeps every recorded fact and only fills gaps", () => {
    const existing = {
      id: "sam-example",
      name: "Sam Example",
      date_of_birth: "1996-01-01",
      national_insurance_number: null,
      credentials: [],
      address: { line_1: "1 Sample Street", city: "Placeholder Town" },
      primaryContact: { firstName: "Sam", email: "" },
      familyId: "example-family",
    };
    const generated = {
      id: "someone-else",
      name: "Samantha Example",
      date_of_birth: "1990-05-05",
      national_insurance_number: "AB123456C",
      credentials: [{ type: "passport" }],
      address: { line_1: "9 Other Road", county: "Sampleshire" },
      primaryContact: { firstName: "Samantha", email: "sam@example.test" },
      income: 21000,
    };
    expect(fillGaps(existing, generated)).toEqual({
      id: "sam-example",
      name: "Sam Example",
      date_of_birth: "1996-01-01",
      national_insurance_number: "AB123456C",
      credentials: [{ type: "passport" }],
      address: { line_1: "1 Sample Street", city: "Placeholder Town", county: "Sampleshire" },
      primaryContact: { firstName: "Sam", email: "sam@example.test" },
      familyId: "example-family",
      income: 21000,
    });
  });

  it("leaves children alone", () => {
    expect(isAdult({ date_of_birth: "2026-08-01" }, today)).toBe(false);
    expect(isAdult({ date_of_birth: "1996-01-01" }, today)).toBe(true);
  });

  it("briefs the generator with the person's facts and their family", () => {
    const people = {
      "sam-example": { id: "sam-example", name: "Sam Example", date_of_birth: "1996-01-01", employment_status: "employed" },
      "jo-example": {
        id: "jo-example",
        name: "Jo Example",
        date_of_birth: "1995-02-02",
        benefits: { currentlyReceiving: [{ type: "Child Benefit" }] },
      },
      "kit-example": { id: "kit-example", name: "Kit Example", date_of_birth: "2026-08-01" },
    };
    const family: Family = {
      id: "example-family",
      name: "Example family",
      members: Object.keys(people).map((personId) => ({ personId, generation: 0, livesAtFamilyAddress: true })),
      partnerships: [{ between: ["sam-example", "jo-example"], type: "married" }],
      parentLinks: [{ child: "kit-example", parent: "sam-example", role: "mother", type: "birth" }],
    };
    const brief = fillBrief(people["sam-example"], family, people, today);
    expect(brief).toContain("- Date of birth: 1996-01-01");
    expect(brief).toContain("- Employment status: employed");
    expect(brief).toContain("- mother of Kit Example");
    expect(brief).toContain("- Kit Example, born 2026-08-01 (aged 0)");
    expect(brief).toContain("Already claims: Child Benefit");
  });

  it("takes a partner's job from the couple's record, and drops what a profile says about others", () => {
    const family: Family = {
      id: "example-family",
      name: "Example family",
      members: ["sam-example", "jo-example"].map((personId) => ({ personId, generation: 0, livesAtFamilyAddress: true })),
      partnerships: [{ between: ["sam-example", "jo-example"], type: "living-together" }],
      parentLinks: [],
    };
    const people = {
      "sam-example": { id: "sam-example", name: "Sam Example", employment: { jobTitle: "Driver" } },
      "jo-example": {
        id: "jo-example",
        name: "Jo Example",
        employment: { jo: { status: "Employed" }, sam: { status: "Employed", employer: "Sample Couriers", annualIncome: 24500 } },
      },
    };
    expect(withFactsHeldByFamily(people["sam-example"], family, people)).toEqual({
      id: "sam-example",
      name: "Sam Example",
      employment: { jobTitle: "Driver", sam: { status: "Employed", employer: "Sample Couriers", annualIncome: 24500 } },
      employment_status: "employed",
      income: 24500,
    });
    expect(
      withoutOtherPeople(
        { partner: { firstName: "Jo" }, employment: { sam: { employer: "A" }, jo: { employer: "B" } }, income: 1 },
        ["jo"],
      ),
    ).toEqual({ employment: { sam: { employer: "A" } }, income: 1 });
  });

  it("hands over what relatives' records already say about the person", () => {
    const family: Family = {
      id: "example-family",
      name: "Example family",
      members: [
        { personId: "pat-example", generation: -1, livesAtFamilyAddress: false },
        { personId: "sam-example", generation: 0, livesAtFamilyAddress: true },
        { personId: "kit-example", generation: 1, livesAtFamilyAddress: true },
      ],
      partnerships: [{ between: ["sam-example", "jo-example"], type: "living-together" }],
      parentLinks: [
        { child: "sam-example", parent: "pat-example", role: "mother", type: "birth" },
        { child: "kit-example", parent: "sam-example", role: "parent", type: "birth" },
      ],
    };
    const pat = {
      id: "pat-example",
      name: "Pat Example",
      date_of_birth: "1950-02-03",
      primaryContact: { firstName: "Pat", lastName: "Example" },
    };
    const people = {
      "pat-example": pat,
      "sam-example": {
        id: "sam-example",
        name: "Sam Example",
        description: "Lecturer supporting a recently bereaved mother",
        family: {
          notes: "Kit starts secondary school next year.",
          caringResponsibilities: { mother: { location: "Placeholder Town", widowedOn: "2025-12-18" } },
          dependents: [{ firstName: "Pat", dateOfBirth: "1950-02-03", careNeeds: "Help with shopping" }],
        },
        _fieldSources: { note: "Pat" },
      },
      "jo-example": { id: "jo-example", name: "Jo Example" },
      "kit-example": {
        id: "kit-example",
        name: "Kit Example",
        family: { notes: "Sam's mother collects Kit from school on Fridays.", pets: "A mother cat" },
      },
    };
    expect(passagesAbout(pat, family, people)).toEqual([
      {
        from: "Sam Example",
        passages: [
          "description: Lecturer supporting a recently bereaved mother",
          'family.caringResponsibilities.mother: {"location":"Placeholder Town","widowedOn":"2025-12-18"}',
          'family.dependents.0: {"firstName":"Pat","dateOfBirth":"1950-02-03","careNeeds":"Help with shopping"}',
        ],
      },
      { from: "Kit Example", passages: ["family.notes: Sam's mother collects Kit from school on Fridays."] },
    ]);
    const brief = fillBrief(pat, family, people, today);
    expect(brief).toContain("What their relatives' records already say about them");
    expect(brief).toContain("2025-12-18");
    expect(brief).not.toContain("secondary school");
    expect(brief).toContain("Sam Example and Jo Example live together as partners and are not married");
  });
});
