import type { CohortGroup, CohortRule } from "@als/schemas";
import youngFamilies from "../../../data/cohorts/young-families.json";

export const COHORT_GROUPS = [youngFamilies] as CohortGroup[];

export interface CohortMember {
  id: string;
  name: string;
  family: string | null;
}

export interface CohortSummary {
  id: string;
  name: string;
  definition: string;
  group: string;
  rule: CohortRule;
  services: string[];
  members: CohortMember[];
}

export function ruleInWords(rule: CohortRule): string[] {
  const words: string[] = [];
  if (rule.expecting) words.push("is pregnant, with a due date still ahead");
  if (rule.parentRole) {
    words.push(rule.parentRole === "parent" ? "is a parent" : `is recorded as a ${rule.parentRole}`);
  }
  if (rule.age) {
    const { min, max } = rule.age;
    words.push(
      min !== undefined && max !== undefined
        ? `is aged ${min} to ${max}`
        : min !== undefined
          ? `is aged ${min} or over`
          : `is aged ${max} or under`,
    );
  }
  if (rule.dependentChild) words.push("has a child under 18");
  if (rule.youngestChildUnderMonths !== undefined) {
    words.push(`has a child under ${rule.youngestChildUnderMonths} months old`);
  }
  if (rule.childWithSpecialNeeds) {
    words.push("has a child with special needs on the child's own record");
  }
  if (rule.partnered === true) {
    words.push("lives with a partner (married, civil partnership or living together)");
  }
  if (rule.partnered === false) words.push("has no partner");
  if (rule.work === "working") words.push("is working");
  if (rule.work === "underemployed") words.push("is out of work or working part time");
  if (rule.partnerWorking) words.push("has a partner who is working");
  return words;
}

export const findCohort = (cohortId: string) =>
  COHORT_GROUPS.flatMap((group) => group.cohorts).find((cohort) => cohort.id === cohortId);

/** The description handed to the family generator to fill an empty cohort. */
export function briefFor(cohort: { definition: string; rule: CohortRule }): string {
  const role = cohort.rule.parentRole;
  return (
    `A family with one adult who ${ruleInWords(cohort.rule).join(", and ")}.` +
    (role && role !== "parent" ? ` Record them as ${role} on the parent link.` : "")
  );
}
