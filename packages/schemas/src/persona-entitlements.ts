import { ageOn, benefitRatesFor, type BenefitRates } from "./benefit-rates";
import {
  HOME_SIZES,
  councilTaxAnnual,
  localAreaOf,
  localCostTablesFor,
  localRent,
  type HomeSize,
} from "./local-costs";

type Json = Record<string, unknown>;

interface CalculatedAmount {
  amount: number;
  frequency: string;
}

const pounds = (value: number) => Math.round(value * 100) / 100;

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

export function statePensionAgeDate(dateOfBirth: string): Date {
  const born = new Date(dateOfBirth);
  if (born < new Date("1960-04-06")) return addMonths(born, 66 * 12);
  if (born >= new Date("1961-03-06")) return addMonths(born, 67 * 12);
  // Born 6 April 1960 to 5 March 1961: pension age rises a month at a time,
  // each step starting on the 6th.
  const monthsSinceApril1960 =
    (born.getUTCFullYear() - 1960) * 12 + born.getUTCMonth() - 3;
  const step = monthsSinceApril1960 + (born.getUTCDate() >= 6 ? 1 : 0);
  return addMonths(born, 66 * 12 + step);
}

function childrenOf(persona: Json): Json[] {
  const family = persona.family as Json | undefined;
  return [persona.children, family?.children]
    .flatMap((list) => (Array.isArray(list) ? list : []))
    .filter(
      (child): child is Json =>
        typeof child === "object" &&
        child !== null &&
        typeof (child as Json).dateOfBirth === "string",
    );
}

// Child Benefit and the Universal Credit child amount run to 16, and on to 20
// only while the young person stays in approved education. A school on the
// record is the only evidence of that a persona carries.
export function dependentChildren(persona: Json, today: Date): Json[] {
  return childrenOf(persona).filter((child) => {
    const age = ageOn(child.dateOfBirth as string, today);
    return age < 16 || (age < 20 && Boolean(child.school));
  });
}

export function partnerOf(persona: Json): Json | undefined {
  return (persona.partner ?? persona.spouse) as Json | undefined;
}

export function dateOfBirthOf(persona: Json): string | undefined {
  const contact = persona.primaryContact as Json | undefined;
  return (persona.date_of_birth ?? contact?.dateOfBirth) as string | undefined;
}

function monthlyRentOf(persona: Json): number {
  const housing = persona.housing as Json | undefined;
  return Number(housing?.monthlyRent ?? housing?.monthlyPayment ?? 0);
}

const rentsPrivately = (persona: Json) =>
  /private/i.test(String((persona.housing as Json | undefined)?.type ?? ""));

const WORDS = ["", "one", "two", "three", "four"];

// The size recorded for the home where there is one; otherwise the size
// housing support would allow this household.
function homeSizeOf(persona: Json, today: Date): HomeSize {
  const housing = persona.housing as Json | undefined;
  const described = String(housing?.propertyType ?? "");
  if (/shared|single room|room in/i.test(described)) return "shared room";
  const counted =
    Number(housing?.numberOfBedrooms) ||
    WORDS.findIndex(
      (word, count) =>
        count > 0 && new RegExp(`\\b(${word}|${count})[- ]bed`, "i").test(described),
    );
  if (counted > 0) return HOME_SIZES[Math.min(counted, 4)];

  const children = dependentChildren(persona, today).length;
  if (children > 0) return HOME_SIZES[Math.min(1 + Math.ceil(children / 2), 4)];
  const dateOfBirth = dateOfBirthOf(persona);
  const under35 = dateOfBirth !== undefined && ageOn(dateOfBirth, today) < 35;
  return under35 && !partnerOf(persona) ? "shared room" : "one-bedroom";
}

/**
 * What it costs to live where this person lives. Null when the postcode is
 * outside the areas held.
 */
export function localCostsOf(persona: Json, today: Date = new Date()) {
  const area = localAreaOf((persona.address as Json | undefined)?.postcode);
  if (!area) return null;
  const tables = localCostTablesFor(today);
  const place = {
    council: tables.councils[area.council]?.name,
    councilTaxBandD: tables.councils[area.council]?.bandD,
    rentalArea: area.rentalArea,
  };
  const dateOfBirth = dateOfBirthOf(persona);
  // A child does not rent a home of their own.
  if (dateOfBirth && ageOn(dateOfBirth, today) < 18) return place;
  const homeSize = homeSizeOf(persona, today);
  return { ...place, homeSize, ...localRent(area, homeSize, today) };
}

function allowanceFor(persona: Json, today: Date): number | undefined {
  const local = localCostsOf(persona, today);
  return local && "allowanceMonthly" in local ? local.allowanceMonthly : undefined;
}

/** Plain-English reasons this person's housing costs do not fit the area. */
export function checkLocalCosts(persona: Json, today: Date = new Date()): string[] {
  const local = localCostsOf(persona, today);
  const rent = monthlyRentOf(persona);
  if (!local || !("lowerMarketRentMonthly" in local)) return [];
  const typical = local.lowerMarketRentMonthly;
  if (!typical || !rentsPrivately(persona) || rent <= 0) return [];
  // Three in ten local lettings cost less than the lower market rent, so a
  // real rent can sit a little under it; far under, or several times over,
  // is not a rent found in that area.
  const where = `a ${local.homeSize} home around ${local.rentalArea}`;
  if (rent < typical * 0.7) {
    return [`Rent of £${rent} a month is too low for ${where}, where the lower end of the market is about £${Math.round(typical)}.`];
  }
  if (rent > typical * 2.5) {
    return [`Rent of £${rent} a month is too high for ${where}, where the lower end of the market is about £${Math.round(typical)}.`];
  }
  return [];
}

function withCouncilTax(financials: Json, persona: Json, today: Date): Json {
  const area = localAreaOf((persona.address as Json | undefined)?.postcode);
  if (!area) return financials;
  const result = { ...financials };
  const flat = councilTaxAnnual(area, financials.councilTaxBand, today);
  if (flat !== undefined) result.councilTaxAnnual = flat;
  const nested = financials.councilTax as Json | undefined;
  const annual = councilTaxAnnual(area, nested?.band, today);
  if (nested && annual !== undefined) {
    result.councilTax = {
      ...nested,
      annualAmount: annual,
      monthlyPayment: pounds(annual / 12),
    };
  }
  return result;
}

function childBenefit(persona: Json, rates: BenefitRates, today: Date) {
  const count = dependentChildren(persona, today).length;
  if (count === 0) return null;
  const weekly =
    rates.childBenefitWeekly.eldest +
    rates.childBenefitWeekly.additional * (count - 1);
  return { amount: pounds(weekly * 4), frequency: "every 4 weeks" };
}

function statePension(
  type: string,
  persona: Json,
  rates: BenefitRates,
  today: Date,
) {
  const dateOfBirth = dateOfBirthOf(persona);
  if (!dateOfBirth || today < statePensionAgeDate(dateOfBirth)) return null;

  const born = new Date(dateOfBirth);
  const isNew = /new/i.test(type) || born >= new Date("1953-04-06");
  const isBasic = /basic/i.test(type) || born < new Date("1951-04-06");
  // Between those dates a man is on the new pension and a woman on the basic
  // one, and personas do not record sex.
  if (!isNew && !isBasic) return null;

  const financials = persona.financials as Json | undefined;
  const record = financials?.statePension as Json | undefined;
  const years = record?.qualifyingYears as number | undefined;
  const share = isNew && years !== undefined ? Math.min(years, 35) / 35 : 1;
  const full = isNew
    ? rates.statePensionWeekly.newFull
    : rates.statePensionWeekly.basicFull;
  return { amount: pounds(full * share), frequency: "weekly" };
}

function personalIndependencePayment(type: string, rates: BenefitRates) {
  const level = (component: string) =>
    new RegExp(`(standard|enhanced)\\s+(rate\\s+)?${component}`, "i")
      .exec(type)?.[1]
      .toLowerCase() as "standard" | "enhanced" | undefined;
  const dailyLiving = level("daily living");
  const mobility = level("mobility");
  if (!dailyLiving && !mobility) return null;
  const weekly =
    (dailyLiving ? rates.pipWeekly.dailyLiving[dailyLiving] : 0) +
    (mobility ? rates.pipWeekly.mobility[mobility] : 0);
  return { amount: pounds(weekly), frequency: "weekly" };
}

function universalCredit(persona: Json, rates: BenefitRates, today: Date) {
  const dateOfBirth = dateOfBirthOf(persona);
  // Earnings reduce Universal Credit through a taper this does not model.
  if (!dateOfBirth || Number(persona.income ?? 0) > 0) return null;

  const uc = rates.universalCreditMonthly;
  const partner = partnerOf(persona);
  const claimant25OrOver = ageOn(dateOfBirth, today) >= 25;
  const partner25OrOver =
    typeof partner?.dateOfBirth === "string" &&
    ageOn(partner.dateOfBirth, today) >= 25;
  const standardAllowance = partner
    ? claimant25OrOver || partner25OrOver
      ? uc.coupleEither25OrOver
      : uc.coupleBothUnder25
    : claimant25OrOver
      ? uc.single25OrOver
      : uc.singleUnder25;

  const children = dependentChildren(persona, today);
  const hasChildBornBeforeApril2017 = children.some(
    (child) => new Date(child.dateOfBirth as string) < new Date("2017-04-06"),
  );
  const childAmount =
    children.length * uc.perChild +
    (hasChildBornBeforeApril2017 ? uc.firstChildBornBeforeApril2017Extra : 0);

  const housing = persona.housing as Json | undefined;
  const paid = /rent/i.test(String(housing?.type ?? ""))
    ? monthlyRentOf(persona)
    : 0;
  // Help with a private rent stops at the local allowance for the home size
  // the household is allowed.
  const allowance = rentsPrivately(persona)
    ? allowanceFor({ ...persona, housing: undefined }, today)
    : undefined;
  const rent = allowance === undefined ? paid : Math.min(paid, allowance);

  return {
    amount: pounds(standardAllowance + childAmount + rent),
    frequency: "monthly",
  };
}

function asylumSupport(persona: Json, rates: BenefitRates, today: Date) {
  const under18 = childrenOf(persona).filter(
    (child) => ageOn(child.dateOfBirth as string, today) < 18,
  ).length;
  const people = 1 + under18 + (partnerOf(persona) ? 1 : 0);
  return {
    amount: pounds(rates.asylumSupportWeekly.selfCatered * people),
    frequency: "weekly",
  };
}

/**
 * When a claim that was once valid stopped, because the person or their
 * children grew out of it. Null while it is still payable.
 */
export function claimEnding(
  claim: Json,
  persona: Json,
  today: Date = new Date(),
): { endDate: string; endReason: string } | null {
  const ending = endingByType(String(claim.type ?? ""), persona, today);
  // A claim that starts after it would have ended was never possible, which
  // is for the benefit rules to report.
  const startedAfterEnd =
    ending && typeof claim.startDate === "string" && claim.startDate >= ending.endDate;
  return startedAfterEnd ? null : ending;
}

function endingByType(
  type: string,
  persona: Json,
  today: Date,
): { endDate: string; endReason: string } | null {
  const isoDate = (date: Date) => date.toISOString().slice(0, 10);

  if (/child benefit/i.test(type)) {
    const children = childrenOf(persona);
    if (children.length === 0 || dependentChildren(persona, today).length > 0)
      return null;
    const agedOutOn = children.map((child) =>
      addMonths(
        new Date(child.dateOfBirth as string),
        (child.school ? 20 : 16) * 12,
      ),
    );
    return {
      endDate: isoDate(new Date(Math.max(...agedOutOn.map(Number)))),
      endReason: "The youngest child no longer qualifies",
    };
  }

  const stopsAtPensionAge =
    /universal credit|employment and support allowance|\bESA\b|\bJSA\b|jobseeker/i;
  const dateOfBirth = dateOfBirthOf(persona);
  if (!dateOfBirth || !stopsAtPensionAge.test(type)) return null;

  let pensionAge = statePensionAgeDate(dateOfBirth);
  const partner = partnerOf(persona);
  // A couple stays on Universal Credit until the younger partner reaches
  // pension age.
  if (/universal credit/i.test(type) && typeof partner?.dateOfBirth === "string") {
    const partnerPensionAge = statePensionAgeDate(partner.dateOfBirth);
    if (partnerPensionAge > pensionAge) pensionAge = partnerPensionAge;
  }
  return today >= pensionAge
    ? { endDate: isoDate(pensionAge), endReason: "Reached State Pension age" }
    : null;
}

/** Null means the amount cannot be worked out from what the persona records. */
export function calculateBenefitAmount(
  type: string,
  persona: Json,
  today: Date = new Date(),
): CalculatedAmount | null {
  const rates = benefitRatesFor(today);
  if (/child benefit/i.test(type)) return childBenefit(persona, rates, today);
  if (/state pension/i.test(type))
    return statePension(type, persona, rates, today);
  if (/\bPIP\b|personal independence/i.test(type))
    return personalIndependencePayment(type, rates);
  if (/universal credit/i.test(type))
    return universalCredit(persona, rates, today);
  if (/asylum support/i.test(type))
    return asylumSupport(persona, rates, today);
  if (/employment and support allowance|\bESA\b/i.test(type)) {
    return /support group/i.test(type)
      ? { amount: rates.esaWeekly.supportGroup, frequency: "weekly" }
      : null;
  }
  return null;
}

/** The persona as it stands today: age and benefit amounts recalculated. */
export function withCurrentEntitlements<T extends object>(
  persona: T,
  today: Date = new Date(),
): T {
  const source = persona as Json;
  const result: Json = { ...source };

  const died =
    typeof source.dateOfDeath === "string" &&
    source.dateOfDeath <= today.toISOString().slice(0, 10)
      ? source.dateOfDeath
      : undefined;
  const dateOfBirth = dateOfBirthOf(source);
  if (dateOfBirth && "age" in source)
    result.age = ageOn(dateOfBirth, died ? new Date(died) : today);

  if ("address" in source) result.localCosts = localCostsOf(source, today);
  if (source.financials) {
    result.financials = withCouncilTax(source.financials as Json, source, today);
  }

  const benefits = source.benefits as Json | undefined;
  const claims = benefits?.currentlyReceiving;
  if (!Array.isArray(claims)) return result as T;

  let statePensionWeekly: number | undefined;
  const stillPaid: Json[] = [];
  const ended: Json[] = [];
  for (const claim of claims as Json[]) {
    const type = String(claim.type ?? "");
    const ending = died
      ? { endDate: died, endReason: "Died" }
      : claimEnding(claim, source, today);
    if (ending) {
      ended.push({ ...claim, ...ending });
      continue;
    }
    const calculated = calculateBenefitAmount(type, source, today);
    if (calculated && /state pension/i.test(type))
      statePensionWeekly = calculated.amount;
    stillPaid.push(calculated ? { ...claim, ...calculated } : claim);
  }
  const previousClaims = Array.isArray(benefits?.previousClaims)
    ? benefits.previousClaims
    : [];
  result.benefits = {
    ...benefits,
    currentlyReceiving: stillPaid,
    previousClaims: [...previousClaims, ...ended],
  };

  const financials = result.financials as Json | undefined;
  if (statePensionWeekly !== undefined && financials?.statePension) {
    result.financials = {
      ...financials,
      statePension: {
        ...(financials.statePension as Json),
        weeklyAmount: statePensionWeekly,
        annualAmount: pounds(statePensionWeekly * 52),
      },
    };
  }
  return result as T;
}
