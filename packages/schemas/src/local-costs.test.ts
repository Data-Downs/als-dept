import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCAL_COST_TABLES } from "./local-cost-tables";
import { LOCAL_AREAS, councilTaxAnnual, localAreaOf, localRent } from "./local-costs";
import {
  calculateBenefitAmount,
  checkLocalCosts,
  localCostsOf,
  withCurrentEntitlements,
} from "./persona-entitlements";

const today = new Date("2026-12-18");
const usersDir = join(__dirname, "../../../data/simulated/users");
const personas = readdirSync(usersDir)
  .filter((file) => file.endsWith(".json"))
  .map((file) => JSON.parse(readFileSync(join(usersDir, file), "utf8")));

// Adult children split out of a parent's record, whose own address nobody
// has written yet.
const NO_ADDRESS_YET = ["Not recorded"];

describe("local cost tables", () => {
  const tables = LOCAL_COST_TABLES["2026-27"];

  it("hold every English rental area and council", () => {
    expect(Object.keys(tables.rentalAreas)).toHaveLength(152);
    expect(Object.keys(tables.councils)).toHaveLength(296);
  });

  it("match figures read from the published tables", () => {
    expect(tables.rentalAreas.Luton.allowanceWeekly).toEqual([100.38, 161.1, 201.37, 253.15, 310.68]);
    expect(tables.councils.E06000023).toEqual({ name: "Bristol", bandD: 2713.68 });
  });

  it("point every held postcode area at a council and rental area that exist", () => {
    for (const [outcode, area] of Object.entries(LOCAL_AREAS)) {
      expect(tables.councils[area.council], outcode).toBeDefined();
      expect(tables.rentalAreas[area.rentalArea], outcode).toBeDefined();
    }
  });

  it("have every rental area confirmed on the Valuation Office postcode lookup", () => {
    const unconfirmed = Object.entries(LOCAL_AREAS)
      .filter(([, area]) => !area.rentalAreaConfirmed)
      .map(([outcode]) => outcode);
    expect(unconfirmed).toEqual([]);
  });
});

describe("local costs", () => {
  it("make the same band cost different amounts in different places", () => {
    const islington = councilTaxAnnual(localAreaOf("N1 1JL")!, "D", today);
    const nottingham = councilTaxAnnual(localAreaOf("NG7 2QT")!, "D", today);
    expect(islington).toBe(2108.15);
    expect(nottingham).toBe(2755.39);
    expect(councilTaxAnnual(localAreaOf("N1 1JL")!, "A", today)).toBe(1405.43);
    expect(councilTaxAnnual(localAreaOf("N1 1JL")!, "H", today)).toBe(4216.3);
  });

  it("make London rent cost more than rent in Bradford", () => {
    const london = localRent(localAreaOf("N1 1JL")!, "two-bedroom", today)!;
    const bradford = localRent(localAreaOf("BD1 3EA")!, "two-bedroom", today)!;
    expect(london.lowerMarketRentMonthly).toBeGreaterThan(bradford.lowerMarketRentMonthly * 2);
    expect(london.allowanceMonthly).toBe(1789.06);
  });

  it("know nothing about a postcode outside the areas held", () => {
    expect(localAreaOf("ZZ1 1ZZ")).toBeUndefined();
    expect(localCostsOf({ address: { postcode: "ZZ1 1ZZ" } }, today)).toBeNull();
  });

  it("refuse a private rent the area could not have", () => {
    const renter = (monthlyRent: number) => ({
      date_of_birth: "1990-01-01",
      address: { postcode: "N1 1JL" },
      housing: { type: "Private rental", propertyType: "Two-bedroom flat", monthlyRent },
    });
    expect(checkLocalCosts(renter(2300), today)).toEqual([]);
    expect(checkLocalCosts(renter(600), today)).toEqual([
      "Rent of £600 a month is too low for a two-bedroom home around Inner North London, where the lower end of the market is about £2044.",
    ]);
  });

  it("cap Universal Credit help with a private rent at the local allowance", () => {
    const claimant = (monthlyRent: number) => ({
      date_of_birth: "1990-01-01",
      income: 0,
      address: { postcode: "BD1 3EA" },
      housing: { type: "Private rental", monthlyRent },
    });
    const cheap = calculateBenefitAmount("Universal Credit", claimant(300), today)!.amount;
    const dear = calculateBenefitAmount("Universal Credit", claimant(900), today)!.amount;
    const dearer = calculateBenefitAmount("Universal Credit", claimant(1500), today)!.amount;
    expect(dear).toBeGreaterThan(cheap);
    expect(dearer).toBe(dear);
  });
});

describe("personas", () => {
  it("all live somewhere whose costs are held", () => {
    for (const persona of personas) {
      const postcode = persona.address?.postcode;
      if (!postcode || NO_ADDRESS_YET.includes(postcode)) continue;
      expect(localAreaOf(postcode), `${persona.id} ${postcode}`).toBeDefined();
    }
  });

  it("pay a rent their area could have", () => {
    for (const persona of personas) {
      expect(checkLocalCosts(persona, today), persona.id).toEqual([]);
    }
  });

  it("are served council tax worked out from their council and band", () => {
    const fatima = personas.find((persona) => persona.id === "fatima-nowak");
    const served = withCurrentEntitlements(fatima, today);
    expect(served.financials.councilTax).toMatchObject({ band: "C", annualAmount: 2168.83, monthlyPayment: 180.74 });
    expect(served.localCosts).toMatchObject({ council: "Luton", rentalArea: "Luton" });
  });
});
