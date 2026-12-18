import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { BENEFIT_RATES, taxYearOf } from "../packages/schemas/src/benefit-rates";
import { LOCAL_COST_TABLES } from "../packages/schemas/src/local-cost-tables";
import {
  asylumSupportFrom,
  benefitRateProblems,
  benefitRatesFromDwp,
  childBenefitFrom,
  councilsFrom,
  localCostProblems,
  rateRows,
  rentalAreasFrom,
  sheetsOfOds,
  sheetsOfXlsx,
} from "../scripts/rates-sources";

const table = (group: string, rows: Array<[string, string, string]>) =>
  `<table><tr><th>${group}</th><th>Rates 2025/26</th><th>Rates 2026/27</th></tr>${rows
    .map(([label, was, now]) => `<tr><td>${label}</td><td>${was}</td><td>${now}</td></tr>`)
    .join("")}</table>`;

const DWP = [
  "<h2>Attendance Allowance</h2>",
  table("", [["Higher rate", "110.40", "114.60"], ["Lower rate", "73.90", "76.70"]]),
  "<h2>Employment and Support Allowance</h2><h3>Contributory and New Style ESA - Personal Allowances</h3>",
  table("Single", [["Under 25", "72.90", "75.65"], ["25 or over", "92.05", "95.55"]]),
  table("Components", [["Work-related activity", "36.55", "37.95"], ["Support", "48.50", "50.35"]]),
  "<h3>Income Related ESA - Personal Allowances</h3>",
  table("Single", [["Under 25", "72.90", "77.52"], ["25 or over", "92.05", "97.75"]]),
  "<h2>Pension Credit</h2>",
  table("Standard minimum guarantee", [["Single", "227.10", "238.00"], ["Couple", "346.60", "363.25"]]),
  table("Additional amount for severe disability", [["Single", "82.90", "86.05"]]),
  "<h2>Personal Independence Payment</h2>",
  table("Daily living component", [["Enhanced", "110.40", "114.60"], ["Standard", "73.90", "76.70"]]),
  table("Mobility component", [["Enhanced", "77.05", "80.00"], ["Standard", "29.20", "30.30"]]),
  "<h2>State Pension</h2>",
  table("New State Pension", [["Full rate", "230.25", "241.30"]]),
  table("Old State Pension", [["Category A or B basic pension", "176.45", "184.90"]]),
  "<h2>Universal Credit (UC) (monthly rates)</h2><h3>UC Amounts - Standard allowance</h3>",
  table("Single", [["Single under 25", "316.98", "338.58"], ["Single 25 or over", "400.14", "424.90"]]),
  table("Couple", [
    ["Joint claimants both under 25", "497.55", "528.34"],
    ["Joint claimants, one or both 25&nbsp;or&nbsp;over", "628.10", "666.97"],
  ]),
  table("Child amounts", [
    ["First child (born prior to 6 April 2017)", "339.00", "351.88"],
    ["First child (born on or after 6 April 2017 / second child)", "292.81", "303.94"],
  ]),
].join("");

describe("Reading the DWP rates document", () => {
  it("takes each figure from the column for the year asked about", () => {
    const rates = benefitRatesFromDwp(DWP, "2026-27");
    expect(rates.universalCreditMonthly).toEqual({
      singleUnder25: 338.58,
      single25OrOver: 424.9,
      coupleBothUnder25: 528.34,
      coupleEither25OrOver: 666.97,
      perChild: 303.94,
      firstChildBornBeforeApril2017Extra: 47.94,
    });
    expect(rates.pipWeekly.mobility).toEqual({ standard: 30.3, enhanced: 80 });
    expect(rates.pensionCreditWeeklyGuarantee).toEqual({ single: 238, couple: 363.25 });
    expect(rates.esaWeekly).toEqual({ under25: 75.65, aged25OrOver: 95.55, supportGroup: 145.9 });
    expect(benefitRatesFromDwp(DWP, "2025-26").statePensionWeekly.newFull).toBe(230.25);
  });

  it("stops, naming the figure, when the year or a row is missing", () => {
    expect(rateRows(DWP, "2027-28")).toEqual([]);
    expect(() => benefitRatesFromDwp(DWP, "2027-28")).toThrow(/No 2027-28 figure for/);
    expect(() => benefitRatesFromDwp(DWP.replace("Full rate", "Whole rate"), "2026-27")).toThrow(
      /"Full rate" under "State Pension"/,
    );
  });
});

describe("Reading the guide pages", () => {
  it("finds the Child Benefit and asylum support rates", () => {
    expect(
      childBenefitFrom(
        "<table><tr><td>Eldest or only child</td>\n<td>£27.05</td></tr><tr><td>Additional children</td><td>£17.90 per child</td></tr></table>",
      ),
    ).toEqual({ eldest: 27.05, additional: 17.9 });
    expect(
      asylumSupportFrom(
        "<p>You’ll usually get £49.18 for each person in your household.</p><p>You’ll get £9.95 for each person in your household instead.</p>",
      ),
    ).toEqual({ selfCatered: 49.18, catered: 9.95 });
  });

  it("stops when the wording has changed", () => {
    expect(() => childBenefitFrom("<p>Rates have moved</p>")).toThrow(/Child Benefit/);
  });
});

describe("Reading the spreadsheets", () => {
  const sheet = (rows: string[][]) =>
    `<worksheet><sheetData>${rows
      .map(
        (cells, r) =>
          `<row r="${r + 1}">${cells
            .map((value, c) =>
              Number.isNaN(Number(value))
                ? `<c r="${"ABCDEF"[c]}${r + 1}" t="inlineStr"><is><t>${value}</t></is></c>`
                : `<c r="${"ABCDEF"[c]}${r + 1}"><v>${value}</v></c>`,
            )
            .join("")}</row>`,
      )
      .join("")}</sheetData></worksheet>`;
  const xlsx = zipSync({
    "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Table 2"/><sheet name="Table 4"/></sheets></workbook>'),
    "xl/worksheets/sheet1.xml": strToU8(sheet([["Area", "Shared"], ["Sampleton", "100.004", "150", "200", "250", "300"]])),
    "xl/worksheets/sheet2.xml": strToU8(sheet([["Area", "Shared"], ["Sampleton", "90", "140.5", "190", "240", "290"]])),
  });

  it("pairs each rental area's allowance with its lower market rent", () => {
    expect(rentalAreasFrom(sheetsOfXlsx(xlsx))).toEqual({
      Sampleton: {
        allowanceWeekly: [90, 140.5, 190, 240, 290],
        lowerMarketRentWeekly: [100, 150, 200, 250, 300],
      },
    });
  });

  const cell = (value: string, repeat = 1) =>
    `<table:table-cell${repeat > 1 ? ` table:number-columns-repeated="${repeat}"` : ""}${
      Number.isNaN(Number(value)) || value === "" ? "" : ` office:value="${value}"`
    }><text:p>${value}</text:p></table:table-cell>`;
  const ods = zipSync({
    "content.xml": strToU8(
      `<office:document-content><office:body><office:spreadsheet><table:table table:name="Data_Billing">` +
        `<table:table-row>${cell("")}${cell("ONS Code")}${cell("Authority")}${cell("16. Something else")}${cell("17. Average (Band D 2 adult equivalent) council tax for area (£)")}</table:table-row>` +
        `<table:table-row>${cell("")}${cell("E06000099")}${cell("Sample Council")}${cell("1")}${cell("2168.834")}</table:table-row>` +
        `<table:table-row>${cell("")}${cell("ENGLAND")}${cell("Total")}${cell("1")}${cell("2000")}</table:table-row>` +
        `</table:table></office:spreadsheet></office:body></office:document-content>`,
    ),
  });

  it("reads each council's average Band D bill by its ONS code", () => {
    expect(councilsFrom(sheetsOfOds(ods))).toEqual({
      E06000099: { name: "Sample Council", bandD: 2168.83 },
    });
  });
});

describe("Checks before new figures are written", () => {
  const held = { a: { weekly: 100 }, b: 50 };

  it("accepts an ordinary yearly rise and refuses a fall, a jump or a blank", () => {
    expect(benefitRateProblems({ a: { weekly: 104 }, b: 50 }, held)).toEqual([]);
    expect(benefitRateProblems({ a: { weekly: 10.4 }, b: 50 }, held)).toEqual(["a.weekly moved from 100 to 10.4"]);
    expect(benefitRateProblems({ a: { weekly: 130 }, b: 50 }, held)).toEqual(["a.weekly moved from 100 to 130"]);
    expect(benefitRateProblems({ a: { weekly: NaN }, b: 0 }, held)).toEqual(["a.weekly is NaN", "b is 0"]);
  });

  it("refuses local tables that have lost areas", () => {
    const area = { allowanceWeekly: [1, 1, 1, 1, 1], lowerMarketRentWeekly: [1, 1, 1, 1, 1] } as never;
    const before = {
      rentalAreas: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`Area ${i}`, area])),
      councils: { E06000099: { name: "Sample Council", bandD: 2000 } },
    };
    expect(localCostProblems(before, before)).toEqual([]);
    expect(
      localCostProblems({ ...before, rentalAreas: { "Area 1": area } }, before),
    ).toEqual(["rentalAreas has 1 entries, was 100"]);
  });
});

describe("The figures held", () => {
  const MAX_DAYS_SINCE_READ = 45;
  const taxYear = taxYearOf(new Date());

  it.each([
    ["benefit rates", BENEFIT_RATES],
    ["local costs", LOCAL_COST_TABLES],
  ])("%s for this tax year were read from GOV.UK in the last 45 days", (_name, tables) => {
    const held = (tables as Record<string, { readOn: string }>)[taxYear];
    expect(held, `nothing held for ${taxYear}`).toBeDefined();
    const days = (Date.now() - new Date(held.readOn).getTime()) / 86_400_000;
    expect(days).toBeLessThan(MAX_DAYS_SINCE_READ);
  });
});
