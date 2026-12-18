/**
 * Fills in a thin person record (one made by splitting a couple or by the
 * family generator) with a full profile, keeping every fact already recorded.
 */
import {
  ageOn,
  checkBenefitRules,
  checkFamilyRules,
  recordedRelationships,
  type Family,
} from "@als/schemas";
import type { GenerationUsage } from "./generation-cost";
import { generatePersona } from "./persona-generator";

type Json = Record<string, unknown>;

const ADULT_FROM = 18;

const isGap = (value: unknown) =>
  value === null ||
  value === undefined ||
  value === "" ||
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === "object" && !Array.isArray(value) && Object.keys(value as Json).length === 0);

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What is already recorded always wins; the generated profile only fills gaps. */
export function fillGaps(existing: Json, generated: Json): Json {
  const result: Json = { ...existing };
  for (const [key, value] of Object.entries(generated)) {
    const held = existing[key];
    if (isRecord(held) && isRecord(value)) result[key] = fillGaps(held, value);
    else if (isGap(held) && !isGap(value)) result[key] = value;
  }
  return result;
}

export function isAdult(person: Json, today: Date = new Date()): boolean {
  const born = person.date_of_birth as string | undefined;
  return born ? ageOn(born, today) >= ADULT_FROM : true;
}

const WORDS_FOR_ROLE: Record<string, string[]> = {
  mother: ["mother", "mum"],
  father: ["father", "dad"],
  parent: ["mother", "mum", "father", "dad", "parent"],
  partner: ["partner", "husband", "wife", "spouse"],
};
const PASSAGE_LIMIT = 900;
const ALL_PASSAGES_LIMIT = 8000;

const mentions = (text: string, phrase: string) =>
  new RegExp(`(^|[^a-z])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`, "i").test(text);

/**
 * What the other family members' records already say about this person.
 * A relative added later (a grandmother first described in her daughter's
 * record) must agree with what was written about her before she had a record.
 */
export function passagesAbout(
  person: Json,
  family: Family | undefined,
  people: Record<string, Json>,
): { from: string; passages: string[] }[] {
  if (!family) return [];
  const id = person.id as string;
  const others = family.members
    .map(({ personId }) => people[personId])
    .filter((other) => other && other.id !== id);
  const firstName = firstNameOf(person);
  const contact = (person.primaryContact ?? {}) as Json;
  const fullName = String(person.name ?? "");
  const nameWithMiddle = [contact.firstName, contact.middleName, contact.lastName].filter(Boolean).join(" ");
  // A first name shared with someone else in the family cannot tell them apart.
  const firstNameIsTheirsAlone = !others.some((other) => firstNameOf(other) === firstName);
  const always = [
    fullName,
    nameWithMiddle,
    ...(firstNameIsTheirsAlone && firstName ? [firstName] : []),
    ...(typeof person.date_of_birth === "string" ? [person.date_of_birth] : []),
  ].filter((phrase) => phrase.length > 1);

  const wordsBetween = (other: Json): string[] => {
    const asParent = family.parentLinks.find((link) => link.parent === id && link.child === other.id);
    if (asParent) return WORDS_FOR_ROLE[asParent.role];
    const together = family.partnerships.some(
      (partnership) => partnership.between.includes(id) && partnership.between.includes(other.id as string),
    );
    return together ? WORDS_FOR_ROLE.partner : [];
  };
  // "Mary's mother" in anyone's record means this person; a bare "mother" only does in Mary's own.
  const possessives = others.flatMap((other) =>
    wordsBetween(other).map((word) => `${firstNameOf(other)}'s ${word}`),
  );

  let room = ALL_PASSAGES_LIMIT;
  const found: { from: string; passages: string[] }[] = [];
  for (const other of others) {
    const phrases = [...always, ...possessives, ...wordsBetween(other)];
    const passages = new Set<string>();
    const keep = (label: string, value: unknown, fallback?: string) => {
      const whole = `${label}: ${typeof value === "string" ? value : JSON.stringify(value)}`;
      const passage = whole.length <= PASSAGE_LIMIT ? whole : fallback;
      if (passage && passage.length <= room && !passages.has(passage)) {
        passages.add(passage);
        room -= passage.length;
      }
    };
    // `entry` is the list item being read (a dependant, a power of attorney): a match inside one brings all of it.
    const walk = (value: unknown, path: string, entry: { path: string; value: Json } | null) => {
      if (typeof value === "string") {
        if (!phrases.some((phrase) => mentions(value, phrase))) return;
        const line = `${path}: ${value}`.slice(0, PASSAGE_LIMIT);
        if (entry) keep(entry.path, entry.value, line);
        else keep(path, value, line);
      } else if (Array.isArray(value)) {
        value.forEach((item, index) => {
          const itemPath = `${path}.${index}`;
          walk(item, itemPath, isRecord(item) ? { path: itemPath, value: item } : null);
        });
      } else if (isRecord(value)) {
        for (const [key, item] of Object.entries(value)) {
          const itemPath = path ? `${path}.${key}` : key;
          const namedForThem = path !== "" && wordsBetween(other).some((word) => mentions(key, word));
          if (namedForThem) keep(itemPath, item);
          if (!namedForThem || !isRecord(item)) walk(item, itemPath, entry);
        }
      }
    };
    const { _fieldSources: _sources, _generation: _stamp, ...facts } = other;
    walk(facts, "", null);
    if (passages.size > 0) found.push({ from: String(other.name ?? other.id), passages: [...passages] });
  }
  return found;
}

/** The facts a generated profile must agree with, as a scenario for the persona generator. */
export function fillBrief(
  person: Json,
  family: Family | undefined,
  people: Record<string, Json>,
  today: Date = new Date(),
): string {
  const fact = (label: string, value: unknown) =>
    isGap(value) ? [] : [`- ${label}: ${isRecord(value) ? JSON.stringify(value) : value}`];
  const contact = person.primaryContact as Json | undefined;
  const lines = [
    "Write the full profile of a person who already exists in a family record. Keep every fact below exactly as given and invent only what is missing.",
    "",
    "## This person",
    ...fact("Name", person.name),
    ...fact("Date of birth", person.date_of_birth),
    ...fact("Address", person.address),
    ...fact("About them", person.description),
    ...fact("National Insurance number", person.national_insurance_number),
    ...fact("Employment status", person.employment_status),
    ...fact("Occupation", contact?.occupation),
    ...fact("Employment", person.employment),
    ...fact("Pregnancy", person.pregnancy),
  ];
  if (family) {
    const nameOf = (id: string) => String(people[id]?.name ?? id);
    lines.push(
      "",
      `## Their family (${family.name})`,
      ...recordedRelationships(family, person.id as string, nameOf).map((phrase) => `- ${phrase}`),
      "",
      "## The other people in the family",
    );
    for (const { personId } of family.members) {
      const other = people[personId];
      if (!other || personId === person.id) continue;
      const born = other.date_of_birth as string | undefined;
      const claims = ((other.benefits as Json | undefined)?.currentlyReceiving ?? []) as Json[];
      lines.push(
        `- ${other.name}${born ? `, born ${born} (aged ${ageOn(born, today)})` : ""}` +
          (isGap(other.employment_status) ? "" : `, ${other.employment_status}`) +
          (isGap(other.income) ? "" : `, income £${other.income} a year`) +
          (isGap(other.specialNeeds) ? "" : `, special needs: ${JSON.stringify(other.specialNeeds)}`) +
          (claims.length > 0
            ? `. Already claims: ${claims.map((claim) => claim.type).join(", ")}. Do not claim these again for the same household or children`
            : ""),
      );
      if (!isGap(other.housing)) lines.push(`  Household housing, which must match: ${JSON.stringify(other.housing)}`);
    }
    const PARTNERSHIP_IN_WORDS: Record<string, string> = {
      married: "are married",
      "civil-partnership": "are civil partners",
      "living-together": "live together as partners and are not married, so neither is the other's husband, wife or spouse",
      separated: "are separated",
      divorced: "are divorced",
      widowed: "were partners until one of them died",
    };
    for (const { between, type } of family.partnerships) {
      if (between.includes(person.id as string)) continue;
      lines.push(`- ${nameOf(between[0])} and ${nameOf(between[1])} ${PARTNERSHIP_IN_WORDS[type]}.`);
    }
    const written = passagesAbout(person, family, people);
    if (written.length > 0) {
      lines.push(
        "",
        "## What their relatives' records already say about them",
        "These passages were written from each relative's point of view before this person had a record of their own. Every fact in them about this person is fixed: names, dates, places, health, care, money, contact details and legal arrangements must come out the same, and people must be described as related in the same way.",
      );
      for (const { from, passages } of written) {
        lines.push(`From ${from}'s record:`, ...passages.map((passage) => `- ${passage}`));
      }
    }
    lines.push(
      "",
      "Refer to family members only by these names and dates of birth. Do not invent other partners or children, and do not give anyone else a job, income, contact details or National Insurance number: describe only this person.",
    );
  }
  return lines.join("\n");
}

const firstNameOf = (person: Json) =>
  String((person.primaryContact as Json | undefined)?.firstName ?? person.name ?? "")
    .split(" ")[0]
    .toLowerCase();

/**
 * A couple's original record often holds the partner's job under their first
 * name. Those facts belong to this person and must win over anything generated.
 */
export function withFactsHeldByFamily(
  person: Json,
  family: Family | undefined,
  people: Record<string, Json>,
): Json {
  const firstName = firstNameOf(person);
  const held = (family?.members ?? [])
    .map(({ personId }) => people[personId])
    .filter((other) => other && other.id !== person.id)
    .map(
      (other) =>
        ((other.employment as Json | undefined)?.[firstName] ??
          ((family?.partnerships ?? []).some(
            (partnership) =>
              partnership.between.includes(person.id as string) &&
              partnership.between.includes(other.id as string),
          )
            ? other.spouseEmployment
            : undefined)) as Json | undefined,
    )
    .find(isRecord);
  if (!held) return person;
  const employment = (person.employment ?? {}) as Json;
  return {
    ...person,
    employment: { ...employment, [firstName]: fillGaps((employment[firstName] ?? {}) as Json, held) },
    ...(isGap(person.employment_status) && held.status
      ? { employment_status: String(held.status).toLowerCase() }
      : {}),
    ...(isGap(person.income) && typeof held.annualIncome === "number"
      ? { income: held.annualIncome }
      : {}),
  };
}

/** A profile describes one person; what it says about the others lives in their own records. */
export function withoutOtherPeople(generated: Json, otherFirstNames: string[]): Json {
  const { partner: _partner, spouse: _spouse, spouseEmployment: _spouseEmployment, ...own } = generated;
  if (!isRecord(own.employment)) return own;
  return {
    ...own,
    employment: Object.fromEntries(
      Object.entries(own.employment).filter(([key]) => !otherFirstNames.includes(key.toLowerCase())),
    ),
  };
}

export async function fillPerson(
  thin: Json,
  family: Family | undefined,
  people: Record<string, Json>,
  today: Date = new Date(),
  usage?: GenerationUsage,
): Promise<Json> {
  const person = withFactsHeldByFamily(thin, family, people);
  const others = (family?.members ?? [])
    .map(({ personId }) => people[personId])
    .filter((other) => other && other.id !== person.id);
  const generated = await generatePersona(fillBrief(person, family, people, today), {
    suggestedName: person.name as string,
    usage,
  });
  const filled = fillGaps(person, withoutOtherPeople(generated, others.map(firstNameOf)));
  const problems = [
    ...checkBenefitRules(filled),
    ...(family
      ? checkFamilyRules(family, { ...people, [person.id as string]: filled }, today)
      : []),
  ];
  if (problems.length > 0) {
    throw new Error(`The filled-in profile could not really exist: ${problems.join(" ")} Please try again.`);
  }
  return filled;
}
