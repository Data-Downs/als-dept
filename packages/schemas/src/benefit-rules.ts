import { ageOn } from "./benefit-rates";
import {
  dateOfBirthOf,
  dependentChildren,
  partnerOf,
  statePensionAgeDate,
  withCurrentEntitlements,
} from "./persona-entitlements";

type Json = Record<string, unknown>;

type BenefitKind =
  | "statePension"
  | "pensionCredit"
  | "attendanceAllowance"
  | "pip"
  | "dla"
  | "childBenefit"
  | "universalCredit"
  | "esa"
  | "jsa"
  | "incomeSupport"
  | "housingBenefit"
  | "taxCredit"
  | "carersAllowance"
  | "maternityAllowance"
  | "bereavementSupport"
  | "asylumSupport";

const KINDS: Array<[BenefitKind, RegExp]> = [
  ["statePension", /state pension/i],
  ["pensionCredit", /pension credit/i],
  ["attendanceAllowance", /attendance allowance/i],
  ["pip", /\bPIP\b|personal independence/i],
  ["dla", /\bDLA\b|disability living allowance/i],
  ["childBenefit", /child benefit/i],
  ["universalCredit", /universal credit/i],
  ["esa", /\bESA\b|employment and support allowance/i],
  ["jsa", /\bJSA\b|jobseeker/i],
  ["incomeSupport", /income support/i],
  ["housingBenefit", /housing benefit/i],
  ["taxCredit", /tax credit/i],
  ["carersAllowance", /carer'?s allowance/i],
  ["maternityAllowance", /maternity allowance/i],
  ["bereavementSupport", /bereavement support/i],
  ["asylumSupport", /asylum support/i],
];

const NAMES: Record<BenefitKind, string> = {
  statePension: "State Pension",
  pensionCredit: "Pension Credit",
  attendanceAllowance: "Attendance Allowance",
  pip: "Personal Independence Payment",
  dla: "Disability Living Allowance",
  childBenefit: "Child Benefit",
  universalCredit: "Universal Credit",
  esa: "Employment and Support Allowance",
  jsa: "Jobseeker's Allowance",
  incomeSupport: "Income Support",
  housingBenefit: "Housing Benefit",
  taxCredit: "tax credits",
  carersAllowance: "Carer's Allowance",
  maternityAllowance: "Maternity Allowance",
  bereavementSupport: "Bereavement Support Payment",
  asylumSupport: "asylum support",
};

// Each pair cannot be paid to the same person at the same time.
const CANNOT_COMBINE: Array<[BenefitKind, BenefitKind, string]> = [
  ["universalCredit", "pensionCredit", "a claimant gets one or the other"],
  ["universalCredit", "incomeSupport", "Universal Credit replaced it"],
  ["universalCredit", "taxCredit", "Universal Credit replaced them"],
  ["pip", "attendanceAllowance", "only one disability benefit is paid"],
  ["pip", "dla", "only one disability benefit is paid"],
  ["dla", "attendanceAllowance", "only one disability benefit is paid"],
  ["esa", "jsa", "one is for people who cannot work, the other for people looking for work"],
  ["carersAllowance", "statePension", "they overlap, so only the higher is paid"],
  ["carersAllowance", "maternityAllowance", "they overlap, so only the higher is paid"],
];

function kindOf(type: string): BenefitKind | undefined {
  return KINDS.find(([, pattern]) => pattern.test(type))?.[0];
}

function claimsIn(persona: Json, list: "currentlyReceiving" | "previousClaims") {
  const benefits = persona.benefits as Json | undefined;
  const claims = benefits?.[list];
  return (Array.isArray(claims) ? claims : [])
    .filter((claim): claim is Json => typeof claim === "object" && claim !== null)
    .map((claim) => ({ claim, kind: kindOf(String(claim.type ?? "")) }));
}

function inSupportedAccommodation(persona: Json): boolean {
  const housing = persona.housing as Json | undefined;
  return /supported|temporary|hostel|refuge/i.test(
    `${housing?.type ?? ""} ${housing?.landlord ?? ""} ${housing?.notes ?? ""}`,
  );
}

/** Plain-English reasons this person could not really hold these claims. */
export function checkBenefitRules(
  stored: Json,
  today: Date = new Date(),
): string[] {
  // Claims that have ended by themselves are not problems.
  const persona = withCurrentEntitlements(stored, today);
  const problems: string[] = [];
  const dateOfBirth = dateOfBirthOf(persona);
  if (!dateOfBirth) return problems;

  const age = ageOn(dateOfBirth, today);
  const pensionAgeDate = statePensionAgeDate(dateOfBirth);
  const atPensionAge = today >= pensionAgeDate;
  const partner = partnerOf(persona);
  const partnerUnderPensionAge =
    typeof partner?.dateOfBirth === "string" &&
    today < statePensionAgeDate(partner.dateOfBirth);

  const current = claimsIn(persona, "currentlyReceiving");
  const kinds = new Set(current.map(({ kind }) => kind));
  const has = (kind: BenefitKind) => kinds.has(kind);

  for (const kind of ["statePension", "pensionCredit", "attendanceAllowance"] as const) {
    if (has(kind) && !atPensionAge) {
      problems.push(
        `${NAMES[kind]} starts at State Pension age, which this person reaches on ${pensionAgeDate.toISOString().slice(0, 10)}.`,
      );
    }
  }
  for (const kind of ["esa", "jsa"] as const) {
    if (has(kind) && atPensionAge) {
      problems.push(`${NAMES[kind]} stops at State Pension age.`);
    }
  }
  if (has("universalCredit") && atPensionAge && !partnerUnderPensionAge) {
    problems.push(
      "Universal Credit stops at State Pension age unless a partner is still below it.",
    );
  }
  if (has("universalCredit") && age < 18) {
    problems.push("Universal Credit is for people aged 18 or over, with few exceptions.");
  }
  if (has("jsa") && age < 18) {
    problems.push("Jobseeker's Allowance is for people aged 18 or over.");
  }
  for (const kind of ["pip", "esa", "carersAllowance"] as const) {
    if (has(kind) && age < 16) {
      problems.push(`${NAMES[kind]} is for people aged 16 or over.`);
    }
  }
  for (const { claim, kind } of current) {
    if (
      kind === "pip" &&
      typeof claim.startDate === "string" &&
      new Date(claim.startDate) >= pensionAgeDate
    ) {
      problems.push(
        "A new Personal Independence Payment claim cannot start after State Pension age; Attendance Allowance applies instead.",
      );
    }
  }
  if (has("childBenefit") && dependentChildren(persona, today).length === 0) {
    problems.push(
      "Child Benefit needs a child under 16, or under 20 and still in school or college.",
    );
  }
  if (has("taxCredit")) {
    problems.push("Tax credits ended in April 2025.");
  }
  if (has("housingBenefit") && !atPensionAge && !inSupportedAccommodation(persona)) {
    problems.push(
      "Housing Benefit is only for people over State Pension age or in supported or temporary accommodation; others get help with rent through Universal Credit.",
    );
  }
  if (has("universalCredit") && has("housingBenefit") && !inSupportedAccommodation(persona)) {
    problems.push(
      "Universal Credit and Housing Benefit are only paid together in supported or temporary accommodation.",
    );
  }
  if (has("asylumSupport") && kinds.size > 1) {
    problems.push(
      "Someone on asylum support cannot claim mainstream benefits until they are granted leave to remain.",
    );
  }
  for (const [first, second, reason] of CANNOT_COMBINE) {
    if (has(first) && has(second)) {
      problems.push(
        `${NAMES[first]} and ${NAMES[second]} cannot be claimed together: ${reason}.`,
      );
    }
  }

  for (const { claim, kind } of claimsIn(persona, "previousClaims")) {
    if (
      kind === "bereavementSupport" &&
      typeof claim.startDate === "string" &&
      new Date(claim.startDate) >= pensionAgeDate
    ) {
      problems.push(
        "Bereavement Support Payment is only for people under State Pension age when their partner died.",
      );
    }
  }

  return problems;
}

/** Problems that only show when the people in one household are read together. */
export function checkHouseholdBenefitRules(personas: Json[]): string[] {
  const claimantsByHousehold = new Map<string, string[]>();
  for (const persona of personas) {
    const householdId = persona.householdId;
    if (typeof householdId !== "string") continue;
    const claimsChildBenefit = claimsIn(persona, "currentlyReceiving").some(
      ({ kind }) => kind === "childBenefit",
    );
    if (!claimsChildBenefit) continue;
    claimantsByHousehold.set(householdId, [
      ...(claimantsByHousehold.get(householdId) ?? []),
      String(persona.name ?? persona.id),
    ]);
  }
  return [...claimantsByHousehold.values()]
    .filter((claimants) => claimants.length > 1)
    .map(
      (claimants) =>
        `${claimants.join(" and ")} both claim Child Benefit for the same children; only one person in a household can.`,
    );
}
