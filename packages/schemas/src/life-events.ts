import {
  checkFamilyRules,
  type Family,
  type ParentRole,
  type Partnership,
  type PartnershipType,
} from "./family";
import { dateOfBirthOf } from "./persona-entitlements";

type Json = Record<string, unknown>;

export type LifeEvent =
  | {
      type: "partnership";
      date: string;
      between: [string, string];
      becomes: Exclude<PartnershipType, "widowed">;
    }
  | { type: "death"; date: string; person: string }
  | {
      type: "birth";
      date: string;
      child: { id: string; name: string };
      parents: { id: string; role: ParentRole }[];
    };

export interface FamilyState {
  family: Family;
  people: Record<string, Json>;
}

/** When `problems` is not empty the event was refused and nothing changed. */
export interface LifeEventResult extends FamilyState {
  problems: string[];
}

const FORMING = ["married", "civil-partnership", "living-together"];
const ENDS_FROM: Record<string, string[]> = {
  separated: FORMING,
  divorced: ["married", "civil-partnership", "separated"],
};

const namesOf = (person: Json) => {
  const contact = person.primaryContact as Json | undefined;
  const [first, ...rest] = String(person.name ?? "").split(/\s+/);
  return {
    firstName: String(contact?.firstName ?? first),
    lastName: String(contact?.lastName ?? rest.join(" ")),
  };
};

const diedBy = (person: Json | undefined, date: string) =>
  typeof person?.dateOfDeath === "string" && person.dateOfDeath <= date;

const involves = (partnership: Partnership, a: string, b?: string) =>
  partnership.between.includes(a) &&
  (b === undefined || partnership.between.includes(b));

// The benefit calculator reads the partner and children recorded inside each
// person, so those have to move with the family.
function recordPartner(person: Json, other: Json, type: string) {
  const key = type === "living-together" ? "partner" : "spouse";
  const known = (person.partner ?? person.spouse) as Json | undefined;
  const sameOne = known?.dateOfBirth === dateOfBirthOf(other);
  delete person.partner;
  delete person.spouse;
  person[key] = {
    ...(sameOne ? known : {}),
    ...namesOf(other),
    dateOfBirth: dateOfBirthOf(other),
  };
}

function archivePartner(person: Json, other: Json, date: string, reason: string) {
  for (const key of ["partner", "spouse"]) {
    const block = person[key] as Json | undefined;
    if (!block || block.dateOfBirth !== dateOfBirthOf(other)) continue;
    const previous = Array.isArray(person.previousPartners)
      ? person.previousPartners
      : [];
    person.previousPartners = [...previous, { ...block, ended: date, reason }];
    delete person[key];
  }
}

function join({ family, people }: FamilyState, id: string, generation: number) {
  if (family.members.some((member) => member.personId === id)) return;
  const postcode = (people[id].address as Json | undefined)?.postcode;
  family.members.push({
    personId: id,
    generation,
    livesAtFamilyAddress:
      !family.address?.postcode || postcode === family.address.postcode,
  });
  people[id].familyId ??= family.id;
}

const generationOf = (family: Family, id: string) =>
  family.members.find((member) => member.personId === id)?.generation;

function change(state: FamilyState, event: LifeEvent): string[] {
  const { family, people } = state;
  const nameOf = (id: string) => String(people[id]?.name ?? id);

  const named =
    event.type === "partnership"
      ? event.between
      : event.type === "death"
        ? [event.person]
        : event.parents.map((parent) => parent.id);
  const unknown = named.filter((id) => !people[id]);
  if (unknown.length > 0) {
    return unknown.map((id) => `There is no person "${id}".`);
  }

  if (event.type === "partnership") {
    const [first, second] = event.between;
    const dead = event.between.filter((id) => diedBy(people[id], event.date));
    if (dead.length > 0) {
      return dead.map((id) => `${nameOf(id)} died on ${people[id].dateOfDeath}.`);
    }
    const open = family.partnerships.find(
      (partnership) =>
        involves(partnership, first, second) &&
        [...FORMING, "separated"].includes(partnership.type),
    );

    if (FORMING.includes(event.becomes)) {
      if (open) {
        open.type = event.becomes;
        open.since = event.date;
        delete open.ended;
      } else {
        family.partnerships.push({
          between: event.between,
          type: event.becomes,
          since: event.date,
        });
      }
      const row = generationOf(family, first) ?? generationOf(family, second) ?? 0;
      join(state, first, row);
      join(state, second, row);
      recordPartner(people[first], people[second], event.becomes);
      recordPartner(people[second], people[first], event.becomes);
      return [];
    }

    if (!open || !ENDS_FROM[event.becomes].includes(open.type)) {
      return [
        `${nameOf(first)} and ${nameOf(second)} have no partnership that can become ${event.becomes}.`,
      ];
    }
    open.type = event.becomes;
    open.ended = event.date;
    archivePartner(people[first], people[second], event.date, event.becomes);
    archivePartner(people[second], people[first], event.date, event.becomes);
    return [];
  }

  if (event.type === "death") {
    const person = people[event.person];
    if (diedBy(person, event.date)) {
      return [`${nameOf(event.person)} died on ${person.dateOfDeath}.`];
    }
    person.dateOfDeath = event.date;
    const member = family.members.find(
      (candidate) => candidate.personId === event.person,
    );
    if (member) member.livesAtFamilyAddress = false;
    for (const partnership of family.partnerships) {
      if (!involves(partnership, event.person)) continue;
      if (![...FORMING, "separated"].includes(partnership.type)) continue;
      partnership.type = "widowed";
      partnership.ended = event.date;
      const survivor = partnership.between.find((id) => id !== event.person);
      if (survivor && people[survivor]) {
        archivePartner(people[survivor], person, event.date, "died");
      }
    }
    return [];
  }

  if (people[event.child.id]) {
    return [`There is already a person "${event.child.id}".`];
  }
  if (event.parents.length === 0) {
    return [`${event.child.name} needs at least one parent.`];
  }
  const parentRows = event.parents.map(
    (parent) => generationOf(family, parent.id) ?? 0,
  );
  for (const parent of event.parents) join(state, parent.id, Math.min(...parentRows));
  const [firstName, ...rest] = event.child.name.trim().split(/\s+/);
  people[event.child.id] = {
    id: event.child.id,
    name: event.child.name,
    personaName: event.child.name,
    description: "",
    date_of_birth: event.date,
    age: 0,
    national_insurance_number: null,
    address: family.address ?? people[event.parents[0].id].address,
    jurisdiction: people[event.parents[0].id].jurisdiction ?? "England",
    credentials: [],
    primaryContact: {
      firstName,
      lastName: rest.join(" "),
      dateOfBirth: event.date,
    },
    familyId: family.id,
  };
  family.members.push({
    personId: event.child.id,
    generation: Math.max(...parentRows) + 1,
    livesAtFamilyAddress: true,
  });
  for (const parent of event.parents) {
    family.parentLinks.push({
      child: event.child.id,
      parent: parent.id,
      role: parent.role,
      type: "birth",
    });
    const record = people[parent.id];
    const children = Array.isArray(record.children) ? record.children : [];
    record.children = [
      ...children,
      { firstName, lastName: rest.join(" "), dateOfBirth: event.date },
    ];
  }
  return [];
}

/**
 * The family and its people after one life event. The input is left
 * untouched, so a prototype can keep the starting state and play events
 * forward on its own copy.
 */
export function applyLifeEvent(
  state: FamilyState,
  event: LifeEvent,
): LifeEventResult {
  const next: FamilyState = structuredClone({
    family: state.family,
    people: state.people,
  });
  const on = new Date(event.date);
  let problems = change(next, event);
  // A death is never refused for what it leaves behind, such as a child
  // with no adult at home.
  if (problems.length === 0 && event.type !== "death") {
    const before = checkFamilyRules(state.family, state.people, on);
    problems = checkFamilyRules(next.family, next.people, on).filter(
      (problem) => !before.includes(problem),
    );
  }
  return problems.length > 0
    ? { family: state.family, people: state.people, problems }
    : { ...next, problems: [] };
}

/**
 * A storyline played in date order, stopping at `asOf` when given and at the
 * first event that is refused.
 */
export function applyLifeEvents(
  state: FamilyState,
  events: LifeEvent[],
  asOf?: Date,
): LifeEventResult {
  const cutOff = asOf?.toISOString().slice(0, 10);
  const due = events
    .filter((event) => !cutOff || event.date <= cutOff)
    .sort((a, b) => a.date.localeCompare(b.date));
  let current: FamilyState = state;
  for (const event of due) {
    const result = applyLifeEvent(current, event);
    if (result.problems.length > 0) return result;
    current = result;
  }
  return { family: current.family, people: current.people, problems: [] };
}
