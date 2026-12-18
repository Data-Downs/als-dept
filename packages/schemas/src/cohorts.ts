import { ageOn } from "./benefit-rates";
import type { Family, ParentRole } from "./family";
import { dateOfBirthOf } from "./persona-entitlements";

type Json = Record<string, unknown>;

/** Every condition present must hold. A cohort is data; nothing here names one. */
export interface CohortRule {
  expecting?: true;
  parentRole?: ParentRole;
  age?: { min?: number; max?: number };
  dependentChild?: true;
  youngestChildUnderMonths?: number;
  childWithSpecialNeeds?: true;
  partnered?: boolean;
  work?: "working" | "underemployed";
  partnerWorking?: true;
}

export interface Cohort {
  id: string;
  name: string;
  definition: string;
  rule: CohortRule;
  services: string[];
}

export interface CohortGroup {
  id: string;
  name: string;
  definition: string;
  cohorts: Cohort[];
}

const DEPENDENT_UNDER = 18;
const FULL_TIME_HOURS = 30;
const LIVING_AS_A_COUPLE = ["married", "civil-partnership", "living-together"];

const firstNameOf = (person: Json): string =>
  String((person.primaryContact as Json | undefined)?.firstName ?? person.name ?? "")
    .split(" ")[0]
    .toLowerCase();

function monthsOld(dateOfBirth: string, today: Date): number {
  const born = new Date(dateOfBirth);
  const months = (today.getFullYear() - born.getFullYear()) * 12 + today.getMonth() - born.getMonth();
  return today.getDate() < born.getDate() ? months - 1 : months;
}

function partnerOf(personId: string, family: Family | undefined): string | undefined {
  const partnership = family?.partnerships.find(
    (p) => p.between.includes(personId) && !p.ended && LIVING_AS_A_COUPLE.includes(p.type),
  );
  return partnership?.between.find((id) => id !== personId);
}

/**
 * A partner split out of a couple's record often has no job details of their
 * own; the couple's original record still holds them under the first name.
 */
function employmentOf(
  personId: string,
  family: Family | undefined,
  people: Record<string, Json>,
): Json | undefined {
  const person = people[personId];
  const firstName = firstNameOf(person);
  const own = person.employment as Json | undefined;
  const ownBlock = (own?.[firstName] as Json | undefined) ?? (own?.status ? own : undefined);
  if (ownBlock || person.employment_status) {
    return { ...ownBlock, status: ownBlock?.status ?? person.employment_status };
  }
  const partnerId = partnerOf(personId, family);
  const partner = partnerId ? people[partnerId] : undefined;
  return (
    ((partner?.employment as Json | undefined)?.[firstName] as Json | undefined) ??
    (partner?.spouseEmployment as Json | undefined)
  );
}

function workOf(employment: Json | undefined): "working" | "part-time" | "not-working" | "unknown" {
  const status = String(employment?.status ?? "").toLowerCase();
  if (!status) return "unknown";
  if (!status.includes("employed") || status.includes("unemployed")) return "not-working";
  const hours = employment?.hoursPerWeek as number | undefined;
  const partTime =
    status.includes("part-time") ||
    String(employment?.workingPattern ?? "").toLowerCase().startsWith("part-time") ||
    (hours !== undefined && hours < FULL_TIME_HOURS);
  return partTime ? "part-time" : "working";
}

export function matchesCohortRule(
  rule: CohortRule,
  personId: string,
  family: Family | undefined,
  people: Record<string, Json>,
  today: Date = new Date(),
): boolean {
  const person = people[personId];
  if (!person || person.dateOfDeath) return false;

  const links = (family?.parentLinks ?? []).filter((link) => link.parent === personId);
  const children = links
    .map((link) => people[link.child])
    .filter((child) => child && !child.dateOfDeath && dateOfBirthOf(child));
  const dependants = children.filter(
    (child) => ageOn(dateOfBirthOf(child)!, today) < DEPENDENT_UNDER,
  );
  const partnerId = partnerOf(personId, family);
  const work = workOf(employmentOf(personId, family, people));

  if (rule.expecting) {
    const dueDate = (person.pregnancy as Json | undefined)?.dueDate as string | undefined;
    if (!dueDate || new Date(dueDate) < today) return false;
  }
  if (rule.parentRole && !links.some((link) => link.role === rule.parentRole)) return false;
  if (rule.age) {
    const born = dateOfBirthOf(person);
    if (!born) return false;
    const age = ageOn(born, today);
    if (rule.age.min !== undefined && age < rule.age.min) return false;
    if (rule.age.max !== undefined && age > rule.age.max) return false;
  }
  if (rule.dependentChild && dependants.length === 0) return false;
  if (
    rule.youngestChildUnderMonths !== undefined &&
    !children.some((child) => monthsOld(dateOfBirthOf(child)!, today) < rule.youngestChildUnderMonths!)
  ) {
    return false;
  }
  if (rule.childWithSpecialNeeds && !dependants.some((child) => child.specialNeeds)) return false;
  if (rule.partnered !== undefined && rule.partnered !== Boolean(partnerId)) return false;
  if (rule.work === "working" && work !== "working" && work !== "part-time") return false;
  if (rule.work === "underemployed" && work !== "not-working" && work !== "part-time") return false;
  if (rule.partnerWorking) {
    const partnerWork = partnerId ? workOf(employmentOf(partnerId, family, people)) : "unknown";
    if (partnerWork !== "working" && partnerWork !== "part-time") return false;
  }
  return true;
}

export function cohortsOf(
  personId: string,
  family: Family | undefined,
  people: Record<string, Json>,
  cohorts: Cohort[],
  today: Date = new Date(),
): Cohort[] {
  return cohorts.filter((cohort) => matchesCohortRule(cohort.rule, personId, family, people, today));
}

/** Who is in each cohort today. An empty list is a cohort nobody can be tested against. */
export function cohortCoverage(
  cohorts: Cohort[],
  families: Family[],
  people: Record<string, Json>,
  today: Date = new Date(),
): Record<string, string[]> {
  const familyOf = (personId: string) =>
    families.find((family) => family.members.some((member) => member.personId === personId));
  return Object.fromEntries(
    cohorts.map((cohort) => [
      cohort.id,
      Object.keys(people).filter((personId) =>
        matchesCohortRule(cohort.rule, personId, familyOf(personId), people, today),
      ),
    ]),
  );
}
