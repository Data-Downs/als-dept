import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkBenefitRules, checkHouseholdBenefitRules } from "./benefit-rules";

const today = new Date("2026-12-17");
const usersDir = join(__dirname, "../../../data/simulated/users");
const personas = readdirSync(usersDir)
  .filter((file) => file.endsWith(".json"))
  .map((file) => JSON.parse(readFileSync(join(usersDir, file), "utf8")));

const claiming = (dateOfBirth: string, ...types: string[]) => ({
  date_of_birth: dateOfBirth,
  benefits: { currentlyReceiving: types.map((type) => ({ type })) },
});

describe("benefit rules", () => {
  it("accept claims a person can hold together", () => {
    const persona = {
      ...claiming("1983-08-14", "ESA (Support Group)", "PIP — Standard Daily Living", "Child Benefit"),
      children: [{ dateOfBirth: "2017-12-03" }],
    };
    expect(checkBenefitRules(persona, today)).toEqual([]);
  });

  it("reject a State Pension before pension age", () => {
    expect(checkBenefitRules(claiming("1961-06-15", "State Pension"), today)).toEqual([
      "State Pension starts at State Pension age, which this person reaches on 2028-06-15.",
    ]);
  });

  it("reject pairs that cannot be claimed together", () => {
    expect(
      checkBenefitRules(
        {
          date_of_birth: "1950-01-01",
          benefits: {
            currentlyReceiving: [
              { type: "Pension Credit" },
              { type: "Universal Credit", startDate: "2024-01-01" },
            ],
          },
        },
        today,
      ),
    ).toHaveLength(2);
    expect(
      checkBenefitRules(claiming("1990-01-01", "PIP", "Disability Living Allowance"), today),
    ).toHaveLength(1);
    expect(
      checkBenefitRules(claiming("1990-01-01", "Asylum Support (Section 95)", "Universal Credit"), today),
    ).toHaveLength(1);
  });

  it("reject Child Benefit for someone with no children", () => {
    expect(checkBenefitRules(claiming("1980-01-01", "Child Benefit"), today)).toHaveLength(1);
  });

  it("do not object to a claim that has ended by itself", () => {
    const persona = {
      ...claiming("1980-01-01", "Child Benefit"),
      children: [{ dateOfBirth: "2012-01-01" }],
    };
    expect(checkBenefitRules(persona, new Date("2028-02-01"))).toEqual([]);
  });
});

describe("existing personas", () => {
  it("hold only claims a real person could", () => {
    const found = [
      ...personas.flatMap((persona) =>
        checkBenefitRules(persona, today).map((problem) => `${persona.name}: ${problem}`),
      ),
      ...checkHouseholdBenefitRules(personas),
    ];
    expect(found).toEqual([]);
  });
});
