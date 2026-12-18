import { BENEFIT_RATES } from "./benefit-rate-tables";

export function ageOn(dateOfBirth: string, today: Date = new Date()): number {
  const born = new Date(dateOfBirth);
  const hadBirthdayThisYear =
    today.getMonth() > born.getMonth() ||
    (today.getMonth() === born.getMonth() && today.getDate() >= born.getDate());
  return today.getFullYear() - born.getFullYear() - (hadBirthdayThisYear ? 0 : 1);
}

/** The UK tax year runs from 6 April, e.g. "2026-27". */
export function taxYearOf(today: Date = new Date()): string {
  const beforeSixthOfApril =
    today.getMonth() < 3 || (today.getMonth() === 3 && today.getDate() < 6);
  const startYear = today.getFullYear() - (beforeSixthOfApril ? 1 : 0);
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

export interface BenefitRates {
  source: string;
  readOn: string;
  childBenefitWeekly: { eldest: number; additional: number };
  universalCreditMonthly: {
    singleUnder25: number;
    single25OrOver: number;
    coupleBothUnder25: number;
    coupleEither25OrOver: number;
    perChild: number;
    firstChildBornBeforeApril2017Extra: number;
  };
  statePensionWeekly: { newFull: number; basicFull: number };
  pensionCreditWeeklyGuarantee: { single: number; couple: number };
  pipWeekly: {
    dailyLiving: { standard: number; enhanced: number };
    mobility: { standard: number; enhanced: number };
  };
  attendanceAllowanceWeekly: { lower: number; higher: number };
  esaWeekly: { under25: number; aged25OrOver: number; supportGroup: number };
  asylumSupportWeekly: { selfCatered: number; catered: number };
}

export { BENEFIT_RATES };

// Falls back to the latest year held so that a late refresh serves last
// year's amounts instead of failing; the test suite is what flags the lag.
export function benefitRatesFor(today: Date = new Date()): BenefitRates {
  const heldYears = Object.keys(BENEFIT_RATES).sort();
  const taxYear = taxYearOf(today);
  const year =
    heldYears.filter((held) => held <= taxYear).pop() ?? heldYears[0];
  return BENEFIT_RATES[year];
}
