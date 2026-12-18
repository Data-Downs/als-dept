import { taxYearOf } from "./benefit-rates";
import { LOCAL_COST_TABLES, type LocalCostTables } from "./local-cost-tables";

export const HOME_SIZES = [
  "shared room",
  "one-bedroom",
  "two-bedroom",
  "three-bedroom",
  "four-bedroom",
] as const;
export type HomeSize = (typeof HOME_SIZES)[number];

export interface LocalArea {
  /** The council's ONS code. */
  council: string;
  rentalArea: string;
  /**
   * False until the rental area has been confirmed on the Valuation Office
   * postcode lookup; a council can span more than one rental area.
   */
  rentalAreaConfirmed: boolean;
}

// Keyed by the first half of the postcode. A postcode area that straddles
// two councils is given to the one the personas there live in.
export const LOCAL_AREAS: Record<string, LocalArea> = {
  B5: { council: "E08000025", rentalArea: "Birmingham", rentalAreaConfirmed: true },
  BD1: { council: "E08000032", rentalArea: "Bradford & South Dales", rentalAreaConfirmed: true },
  BS1: { council: "E06000023", rentalArea: "Bristol", rentalAreaConfirmed: true },
  BS8: { council: "E06000023", rentalArea: "Bristol", rentalAreaConfirmed: true },
  CB4: { council: "E07000008", rentalArea: "Cambridge", rentalAreaConfirmed: true },
  CM1: { council: "E07000070", rentalArea: "Chelmsford", rentalAreaConfirmed: true },
  HD1: { council: "E08000034", rentalArea: "Kirklees", rentalAreaConfirmed: true },
  HG2: { council: "E06000065", rentalArea: "Harrogate", rentalAreaConfirmed: true },
  LU2: { council: "E06000032", rentalArea: "Luton", rentalAreaConfirmed: true },
  M1: { council: "E08000003", rentalArea: "Central Greater Manchester", rentalAreaConfirmed: true },
  N1: { council: "E09000019", rentalArea: "Inner North London", rentalAreaConfirmed: true },
  NG5: { council: "E06000018", rentalArea: "Nottingham", rentalAreaConfirmed: true },
  NG7: { council: "E06000018", rentalArea: "Nottingham", rentalAreaConfirmed: true },
  S65: { council: "E08000018", rentalArea: "Rotherham", rentalAreaConfirmed: true },
  SE1: { council: "E09000022", rentalArea: "Inner South West London", rentalAreaConfirmed: false },
  SE24: { council: "E09000022", rentalArea: "Inner South West London", rentalAreaConfirmed: false },
  SK9: { council: "E06000049", rentalArea: "Southern Greater Manchester", rentalAreaConfirmed: false },
  SL1: { council: "E06000039", rentalArea: "East Thames Valley", rentalAreaConfirmed: false },
};

// Falls back to the latest year held, as the benefit rates do.
export function localCostTablesFor(today: Date = new Date()): LocalCostTables {
  const heldYears = Object.keys(LOCAL_COST_TABLES).sort();
  const taxYear = taxYearOf(today);
  const year =
    heldYears.filter((held) => held <= taxYear).pop() ?? heldYears[0];
  return LOCAL_COST_TABLES[year];
}

export function localAreaOf(postcode: unknown): LocalArea | undefined {
  if (typeof postcode !== "string") return undefined;
  const compact = postcode.replace(/\s+/g, "").toUpperCase();
  return LOCAL_AREAS[compact.slice(0, -3)];
}

// Each band is a fixed fraction of Band D, set in law.
const NINTHS_OF_BAND_D: Record<string, number> = {
  A: 6, B: 7, C: 8, D: 9, E: 11, F: 13, G: 15, H: 18,
};

/** The full yearly charge for a band, before any discount or reduction. */
export function councilTaxAnnual(
  area: LocalArea,
  band: unknown,
  today: Date = new Date(),
): number | undefined {
  const ninths = NINTHS_OF_BAND_D[String(band).toUpperCase()];
  const council = localCostTablesFor(today).councils[area.council];
  if (!ninths || !council) return undefined;
  return Math.round(((council.bandD * ninths) / 9) * 100) / 100;
}

const monthly = (weekly: number) => Math.round(((weekly * 52) / 12) * 100) / 100;

export interface LocalRent {
  /** The most housing support will pay towards a private rent. */
  allowanceMonthly: number;
  /** Three in ten local lettings of this size cost less than this. */
  lowerMarketRentMonthly: number;
}

export function localRent(
  area: LocalArea,
  homeSize: HomeSize,
  today: Date = new Date(),
): LocalRent | undefined {
  const figures = localCostTablesFor(today).rentalAreas[area.rentalArea];
  if (!figures) return undefined;
  const index = HOME_SIZES.indexOf(homeSize);
  return {
    allowanceMonthly: monthly(figures.allowanceWeekly[index]),
    lowerMarketRentMonthly: monthly(figures.lowerMarketRentWeekly[index]),
  };
}
