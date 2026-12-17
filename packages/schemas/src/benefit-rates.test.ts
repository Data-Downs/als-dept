import { describe, expect, it } from "vitest";
import { ageOn, BENEFIT_RATES, taxYearOf } from "./benefit-rates";

describe("ageOn", () => {
  it("counts a birthday only once it has happened", () => {
    expect(ageOn("2007-01-15", new Date("2026-12-17"))).toBe(19);
    expect(ageOn("2007-01-15", new Date("2027-01-14"))).toBe(19);
    expect(ageOn("2007-01-15", new Date("2027-01-15"))).toBe(20);
  });
});

describe("taxYearOf", () => {
  it("changes on 6 April", () => {
    expect(taxYearOf(new Date("2026-04-05"))).toBe("2025-26");
    expect(taxYearOf(new Date("2026-04-06"))).toBe("2026-27");
  });
});

describe("benefit rates", () => {
  it("are held for the tax year we are in today", () => {
    expect(BENEFIT_RATES[taxYearOf(new Date())]).toBeDefined();
  });
});
