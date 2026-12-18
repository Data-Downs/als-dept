import { ageOn } from "./benefit-rates";
import { dateOfBirthOf } from "./persona-entitlements";

type Json = Record<string, unknown>;

export type PartnershipType =
  | "married"
  | "civil-partnership"
  | "living-together"
  | "separated"
  | "divorced"
  | "widowed";
export type ParentRole = "mother" | "father" | "parent";
export type ParentType = "birth" | "adopted" | "step" | "foster" | "guardian";

export interface FamilyMember {
  personId: string;
  /** Row on the family page: 0 is the oldest generation. */
  generation: number;
  livesAtFamilyAddress: boolean;
}

export interface Partnership {
  between: [string, string];
  type: PartnershipType;
  since?: string;
  ended?: string;
}

export interface ParentLink {
  child: string;
  parent: string;
  role: ParentRole;
  type: ParentType;
}

export interface Family {
  id: string;
  name: string;
  address?: { line_1?: string; city?: string; postcode?: string };
  members: FamilyMember[];
  partnerships: Partnership[];
  parentLinks: ParentLink[];
}

export interface DerivedRelationship {
  to: string;
  label: string;
}

const parentLinksOf = (family: Family, child: string) =>
  family.parentLinks.filter((link) => link.child === child);

const childLinksOf = (family: Family, parent: string) =>
  family.parentLinks.filter((link) => link.parent === parent);

const isLegalParent = (link: ParentLink) =>
  link.type === "birth" || link.type === "adopted";

function siblingKind(family: Family, a: string, b: string): string | null {
  const legalParents = (id: string) =>
    parentLinksOf(family, id).filter(isLegalParent).map((link) => link.parent);
  const ofA = legalParents(a);
  const ofB = legalParents(b);
  const shared = ofA.filter((parent) => ofB.includes(parent));
  if (shared.length > 0) {
    return shared.length === Math.max(ofA.length, ofB.length)
      ? "sibling"
      : "half-sibling";
  }
  const anyParentOfB = parentLinksOf(family, b).map((link) => link.parent);
  const sharesAnyParent = parentLinksOf(family, a).some((link) =>
    anyParentOfB.includes(link.parent),
  );
  return sharesAnyParent ? "step-sibling" : null;
}

function siblingsOf(family: Family, id: string): string[] {
  return family.members
    .map((member) => member.personId)
    .filter((other) => other !== id && siblingKind(family, id, other));
}

/**
 * Relationships that follow from the recorded partner and parent links.
 * `nameOf` supplies the name used when a side cannot be called maternal or
 * paternal.
 */
export function derivedRelationships(
  family: Family,
  personId: string,
  nameOf: (id: string) => string = (id) => id,
): DerivedRelationship[] {
  const derived: DerivedRelationship[] = [];

  for (const toParent of parentLinksOf(family, personId)) {
    for (const toGrandparent of parentLinksOf(family, toParent.parent)) {
      const side =
        toParent.role === "mother"
          ? "maternal"
          : toParent.role === "father"
            ? "paternal"
            : `${nameOf(toParent.parent)}'s side`;
      const kind = [toParent.type, toGrandparent.type].includes("step")
        ? "step-grand"
        : [toParent.type, toGrandparent.type].includes("foster")
          ? "foster grand"
          : "grand";
      const noun =
        toGrandparent.role === "parent" ? "parent" : toGrandparent.role;
      const label =
        toParent.role === "parent"
          ? `${kind}${noun} (${side})`
          : `${side} ${kind}${noun}`;
      derived.push({ to: toGrandparent.parent, label });
    }
    for (const auntOrUncle of siblingsOf(family, toParent.parent)) {
      derived.push({ to: auntOrUncle, label: "aunt or uncle" });
      for (const cousin of childLinksOf(family, auntOrUncle)) {
        derived.push({ to: cousin.child, label: "cousin" });
      }
    }
  }

  for (const sibling of siblingsOf(family, personId)) {
    derived.push({
      to: sibling,
      label: siblingKind(family, personId, sibling) as string,
    });
  }

  for (const partnership of family.partnerships) {
    if (!partnership.between.includes(personId)) continue;
    if (!["married", "civil-partnership"].includes(partnership.type)) continue;
    const partner = partnership.between.find((id) => id !== personId) as string;
    for (const link of parentLinksOf(family, partner)) {
      derived.push({ to: link.parent, label: `${link.role}-in-law` });
    }
  }

  return derived;
}

function hasCycle(family: Family): boolean {
  const reaches = (from: string, target: string, seen: Set<string>): boolean =>
    parentLinksOf(family, from).some(
      ({ parent }) =>
        parent === target ||
        (!seen.has(parent) && reaches(parent, target, new Set(seen).add(parent))),
    );
  return family.members.some(({ personId }) =>
    reaches(personId, personId, new Set()),
  );
}

/** Plain-English reasons this family could not really exist as recorded. */
export function checkFamilyRules(
  family: Family,
  people: Record<string, Json>,
  today: Date = new Date(),
): string[] {
  const problems: string[] = [];
  const memberIds = family.members.map((member) => member.personId);
  const nameOf = (id: string) => String(people[id]?.name ?? id);
  const dobOf = (id: string) =>
    people[id] ? dateOfBirthOf(people[id]) : undefined;
  const ageOf = (id: string) => {
    const dateOfBirth = dobOf(id);
    return dateOfBirth ? ageOn(dateOfBirth, today) : undefined;
  };
  const generationOf = (id: string) =>
    family.members.find((member) => member.personId === id)?.generation;

  const linked = [
    ...family.partnerships.flatMap((partnership) => partnership.between),
    ...family.parentLinks.flatMap((link) => [link.child, link.parent]),
  ];
  for (const id of new Set(linked)) {
    if (!memberIds.includes(id)) {
      problems.push(`${nameOf(id)} has a relationship here but is not in the family.`);
    }
  }
  if (hasCycle(family)) {
    problems.push("Someone is recorded as their own ancestor.");
  }

  for (const link of family.parentLinks) {
    const child = nameOf(link.child);
    const parent = nameOf(link.parent);
    const parentRow = generationOf(link.parent);
    const childRow = generationOf(link.child);
    if (parentRow !== undefined && childRow !== undefined && parentRow >= childRow) {
      problems.push(`${parent} is ${child}'s ${link.role} but is not in an earlier generation.`);
    }
    const parentBorn = dobOf(link.parent);
    const childBorn = dobOf(link.child);
    if (!parentBorn || !childBorn) continue;
    const ageAtBirth = ageOn(parentBorn, new Date(childBorn));
    if (link.type === "birth" && (ageAtBirth < 14 || ageAtBirth > 60)) {
      problems.push(`${parent} would have been ${ageAtBirth} when ${child} was born.`);
    }
    if (link.type !== "birth" && ageAtBirth < 0) {
      problems.push(`${parent} is younger than ${child}, so cannot be their ${link.role}.`);
    }
    if (link.type === "adopted" && (ageOf(link.parent) ?? 21) < 21) {
      problems.push(`${parent} is under 21, the minimum age to adopt.`);
    }
  }

  for (const id of memberIds) {
    const birthParents = parentLinksOf(family, id).filter(
      (link) => link.type === "birth",
    );
    const mothers = birthParents.filter((link) => link.role === "mother");
    const fathers = birthParents.filter((link) => link.role === "father");
    if (birthParents.length > 2 || mothers.length > 1 || fathers.length > 1) {
      problems.push(`${nameOf(id)} has more birth parents recorded than is possible.`);
    }

    const current = family.partnerships.filter(
      (partnership) =>
        partnership.between.includes(id) &&
        ["married", "civil-partnership"].includes(partnership.type),
    );
    if (current.length > 1) {
      problems.push(`${nameOf(id)} is in more than one marriage or civil partnership.`);
    }
  }

  for (const partnership of family.partnerships) {
    const [first, second] = partnership.between;
    // 16 is the lowest marriage age anywhere in the UK; England and Wales
    // raised theirs to 18 in 2023.
    for (const id of partnership.between) {
      if ((ageOf(id) ?? 16) < 16) {
        problems.push(`${nameOf(id)} is under 16 and cannot be in a partnership.`);
      }
    }
    const related = parentLinksOf(family, first).some((link) => link.parent === second) ||
      parentLinksOf(family, second).some((link) => link.parent === first) ||
      ["sibling", "half-sibling"].includes(siblingKind(family, first, second) ?? "");
    if (related) {
      problems.push(`${nameOf(first)} and ${nameOf(second)} are close relatives and cannot be partners.`);
    }
  }

  const atHome = family.members
    .filter((member) => member.livesAtFamilyAddress)
    .map((member) => member.personId);
  const hasAdultAtHome = atHome.some((id) => (ageOf(id) ?? 18) >= 18);
  for (const id of atHome) {
    const postcode = (people[id]?.address as Json | undefined)?.postcode;
    if (postcode && family.address?.postcode && postcode !== family.address.postcode) {
      problems.push(`${nameOf(id)} is recorded as living with the family but has a different address.`);
    }
    if ((ageOf(id) ?? 18) < 16 && !hasAdultAtHome) {
      problems.push(`${nameOf(id)} is under 16 with no adult living at the family address.`);
    }
  }

  const childBenefitClaimants = atHome.filter((id) => {
    const benefits = people[id]?.benefits as Json | undefined;
    const claims = benefits?.currentlyReceiving;
    return (
      Array.isArray(claims) &&
      claims.some((claim: Json) => /child benefit/i.test(String(claim.type ?? "")))
    );
  });
  if (childBenefitClaimants.length > 1) {
    problems.push(
      `${childBenefitClaimants.map(nameOf).join(" and ")} both claim Child Benefit; only one person in a household can claim for the same children.`,
    );
  }

  return problems;
}

const PARTNER_PHRASE: Record<PartnershipType, string> = {
  married: "married to",
  "civil-partnership": "civil partner of",
  "living-together": "partner of",
  separated: "separated from",
  divorced: "divorced from",
  widowed: "widowed partner of",
};

const listed = (names: string[]) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** The relationships recorded for a person, as short phrases for a card. */
export function recordedRelationships(
  family: Family,
  personId: string,
  nameOf: (id: string) => string,
): string[] {
  const phrases = family.partnerships
    .filter((partnership) => partnership.between.includes(personId))
    .map((partnership) => {
      const other = partnership.between.find((id) => id !== personId) as string;
      return `${PARTNER_PHRASE[partnership.type]} ${nameOf(other)}`;
    });
  for (const role of ["mother", "father", "parent"] as const) {
    const children = childLinksOf(family, personId)
      .filter((link) => link.role === role)
      .map((link) => nameOf(link.child));
    if (children.length > 0) phrases.push(`${role} of ${listed(children)}`);
  }
  const parents = parentLinksOf(family, personId).map((link) => nameOf(link.parent));
  if (parents.length > 0) phrases.push(`child of ${listed(parents)}`);
  return phrases;
}
