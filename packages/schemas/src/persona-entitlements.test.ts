import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  calculateBenefitAmount,
  statePensionAgeDate,
  withCurrentEntitlements,
} from "./persona-entitlements";

const today = new Date("2026-12-17");
const usersDir = join(__dirname, "../../../data/simulated/users");
const personas = readdirSync(usersDir)
  .filter((file) => file.endsWith(".json"))
  .map((file) => ({
    id: file.replace(".json", ""),
    data: JSON.parse(readFileSync(join(usersDir, file), "utf8")),
  }));

// Claims the calculator cannot yet price. Each needs a fact the persona does
// not hold.
const NOT_YET_CALCULATED = [
  "margaret-thompson: State Pension",
  "margaret-thompson: Council Tax Reduction",
];

describe("state pension age", () => {
  it("is 66, then rises by a month at a time to 67", () => {
    expect(statePensionAgeDate("1959-11-08")).toEqual(new Date("2025-11-08"));
    expect(statePensionAgeDate("1960-04-06")).toEqual(new Date("2026-05-06"));
    expect(statePensionAgeDate("1961-06-15")).toEqual(new Date("2028-06-15"));
  });
});

describe("benefit amounts", () => {
  it("pays Child Benefit for each child under 16", () => {
    const persona = {
      children: [{ dateOfBirth: "2017-09-12" }, { dateOfBirth: "2020-03-28" }],
    };
    expect(calculateBenefitAmount("Child Benefit", persona, today)).toEqual({
      amount: 179.8,
      frequency: "every 4 weeks",
    });
  });

  it("moves a single claimant to the higher Universal Credit rate at 25", () => {
    const persona = { date_of_birth: "2007-01-15", income: 0 };
    expect(
      calculateBenefitAmount("Universal Credit", persona, today)?.amount,
    ).toBe(338.58);
    expect(
      calculateBenefitAmount(
        "Universal Credit",
        persona,
        new Date("2032-01-15"),
      )?.amount,
    ).toBe(424.9);
  });

  it("does not pay State Pension before pension age", () => {
    const persona = { date_of_birth: "1961-06-15" };
    expect(calculateBenefitAmount("State Pension", persona, today)).toBeNull();
  });

  it("keeps the state pension record in step with the claim", () => {
    const persona = withCurrentEntitlements(
      {
        date_of_birth: "1959-11-08",
        age: 0,
        financials: { statePension: { weeklyAmount: 221.2, annualAmount: 1 } },
        benefits: {
          currentlyReceiving: [
            { type: "State Pension (New)", amount: 221.2, frequency: "weekly" },
          ],
        },
      },
      today,
    );
    expect(persona.age).toBe(67);
    expect(persona.benefits.currentlyReceiving[0].amount).toBe(241.3);
    expect(persona.financials.statePension).toEqual({
      weeklyAmount: 241.3,
      annualAmount: 12547.6,
    });
  });
});

describe("claims that end by themselves", () => {
  const persona = {
    date_of_birth: "1980-01-01",
    children: [{ dateOfBirth: "2012-01-01" }],
    benefits: {
      currentlyReceiving: [{ type: "Child Benefit", startDate: "2012-02-01" }],
      previousClaims: [],
    },
  };

  it("stay current while a child qualifies", () => {
    const current = withCurrentEntitlements(persona, today);
    expect(current.benefits.currentlyReceiving).toHaveLength(1);
    expect(current.benefits.previousClaims).toEqual([]);
  });

  it("move to previous claims when the youngest child turns 16", () => {
    const later = withCurrentEntitlements(persona, new Date("2028-02-01"));
    expect(later.benefits.currentlyReceiving).toEqual([]);
    expect(later.benefits.previousClaims).toEqual([
      {
        type: "Child Benefit",
        startDate: "2012-02-01",
        endDate: "2028-01-01",
        endReason: "The youngest child no longer qualifies",
      },
    ]);
  });

  it("end Universal Credit at State Pension age", () => {
    const claimant = {
      date_of_birth: "1962-03-01",
      benefits: { currentlyReceiving: [{ type: "Universal Credit" }] },
    };
    const later = withCurrentEntitlements(claimant, new Date("2029-03-02"));
    expect(later.benefits.currentlyReceiving).toEqual([]);
    expect(later.benefits.previousClaims[0].endDate).toBe("2029-03-01");
  });
});

describe("existing personas", () => {
  it("have every current claim calculated, or named as not yet calculated", () => {
    const uncalculated = personas.flatMap(({ id, data }) =>
      (data.benefits?.currentlyReceiving ?? [])
        .filter(
          (claim: { type: string }) =>
            !calculateBenefitAmount(claim.type, data, today),
        )
        .map((claim: { type: string }) => `${id}: ${claim.type}`),
    );
    expect(uncalculated.sort()).toEqual([...NOT_YET_CALCULATED].sort());
  });
});
