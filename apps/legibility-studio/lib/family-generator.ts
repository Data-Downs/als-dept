/**
 * Family generator — asks the model for a whole family (people, partnerships
 * and parent links) from a plain-English description, and only accepts one
 * that passes the family rules.
 */
import { GENERATION_MODEL, recordUsage, type GenerationUsage } from "./generation-cost";
import {
  ageOn,
  checkFamilyRules,
  matchesCohortRule,
  type Cohort,
  type Family,
} from "@als/schemas";
import type { AnthropicChatOutput } from "@als/adapters";
import { getAnthropicAdapter } from "./adapter-init";
import { ruleInWords } from "./cohort-store";
import { nameToId, parsePersonaJson } from "./persona-generator";

type Json = Record<string, unknown>;

export interface GeneratedFamily {
  family: Family;
  people: Json[];
}

const SYSTEM_PROMPT = `You design realistic, fictional UK families for testing government services. Reply with one JSON object in a \`\`\`json block and nothing else.

Shape:
{
  "name": "Surname family",
  "address": { "line_1": "...", "city": "...", "postcode": "..." },
  "people": [
    { "key": "p1", "name": "First Last", "dateOfBirth": "YYYY-MM-DD", "generation": 0, "livesAtFamilyAddress": true, "description": "One sentence about this person", "employmentStatus": "employed", "pregnancyDueDate": null, "specialNeeds": null }
  ],
  "partnerships": [ { "between": ["p1", "p2"], "type": "married" } ],
  "parentLinks": [ { "child": "p3", "parent": "p1", "role": "mother", "type": "birth" } ]
}

Rules:
- generation: 0 for the couple or adult the family centres on, -1 for their parents, 1 for their children, 2 for grandchildren.
- Partnership type is one of: married, civil-partnership, living-together, separated, divorced, widowed.
- Parent role is one of: mother, father, parent. Parent type is one of: birth, adopted, step, foster, guardian.
- Give every child a link to each of their parents, so that grandparents are linked to the parent who is their child.
- A birth parent was aged 14 to 60 when the child was born. No one has more than two birth parents.
- A child under 16 lives with at least one adult. Use a real UK town and a plausible postcode for it.
- employmentStatus is one of: employed, part-time employed, self-employed, unemployed, retired, or null for a child.
- pregnancyDueDate is a YYYY-MM-DD date after today for someone who is pregnant, otherwise null.
- specialNeeds is a short name of a special educational need or disability for a child who has one, otherwise null.
- Everyone is fictional. Do not use the names of real, well-known people.`;

async function generateOnce(
  description: string,
  today: Date,
  problemsToAvoid: string[],
  usage?: GenerationUsage,
): Promise<Json> {
  const userPrompt =
    `Today's date is ${today.toISOString().slice(0, 10)}.\n\nFamily to create:\n${description}` +
    (problemsToAvoid.length > 0
      ? `\n\nA previous attempt was rejected for these reasons. Do not repeat them:\n${problemsToAvoid.map((problem) => `- ${problem}`).join("\n")}`
      : "");
  const result = await getAnthropicAdapter().execute({
    type: "anthropic",
    input: {
      systemPrompt: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userPrompt }],
      model: GENERATION_MODEL,
      maxTokens: 8000,
      thinkingBudget: 4000,
    },
  });
  recordUsage(usage, result.metadata);
  if (!result.success || !result.output) {
    throw new Error(`LLM call failed: ${result.error}`);
  }
  const parsed = parsePersonaJson((result.output as AnthropicChatOutput).responseText);
  if (!parsed || !Array.isArray(parsed.people) || parsed.people.length === 0) {
    throw new Error("The model did not return a family. Please try again.");
  }
  return parsed;
}

/** Turns the model's reply into a family and its people, with ids not in `taken`. */
export function buildFamily(reply: Json, taken: Set<string>, today: Date): GeneratedFamily {
  const used = new Set(taken);
  const unique = (base: string) => {
    let id = base;
    for (let suffix = 2; used.has(id); suffix++) id = `${base}-${suffix}`;
    used.add(id);
    return id;
  };

  const familyId = unique(nameToId(String(reply.name ?? "family")));
  const address = (reply.address ?? {}) as Json;
  const idOf = new Map<string, string>();
  const drafts = reply.people as Json[];
  for (const draft of drafts) {
    idOf.set(String(draft.key), unique(nameToId(String(draft.name))));
  }
  const resolve = (key: unknown) => idOf.get(String(key)) ?? String(key);

  const people = drafts.map((draft) => {
    const name = String(draft.name);
    const [firstName, ...rest] = name.split(/\s+/);
    const dateOfBirth = String(draft.dateOfBirth);
    return {
      id: resolve(draft.key),
      name,
      personaName: name,
      description: String(draft.description ?? ""),
      date_of_birth: dateOfBirth,
      age: ageOn(dateOfBirth, today),
      national_insurance_number: null,
      address:
        draft.livesAtFamilyAddress === false
          ? { line_1: "Not recorded", city: "Not recorded", postcode: "Not recorded" }
          : address,
      jurisdiction: "England",
      credentials: [],
      primaryContact: { firstName, lastName: rest.join(" "), dateOfBirth },
      familyId,
      _fieldSources: {
        "primaryContact.firstName": { source: "User", tier: "submitted", topic: "identity" },
        "primaryContact.dateOfBirth": { source: "User", tier: "submitted", topic: "identity" },
      },
      ...(draft.employmentStatus ? { employment_status: String(draft.employmentStatus) } : {}),
      ...(draft.pregnancyDueDate ? { pregnancy: { dueDate: String(draft.pregnancyDueDate) } } : {}),
      ...(draft.specialNeeds ? { specialNeeds: { condition: String(draft.specialNeeds) } } : {}),
    };
  });

  const family: Family = {
    id: familyId,
    name: String(reply.name),
    address: address as Family["address"],
    members: drafts.map((draft) => ({
      personId: resolve(draft.key),
      generation: Number(draft.generation ?? 0),
      livesAtFamilyAddress: draft.livesAtFamilyAddress !== false,
    })),
    partnerships: ((reply.partnerships ?? []) as Json[]).map((partnership) => ({
      between: (partnership.between as unknown[]).map(resolve) as [string, string],
      type: partnership.type as Family["partnerships"][number]["type"],
    })),
    parentLinks: ((reply.parentLinks ?? []) as Json[]).map((link) => ({
      child: resolve(link.child),
      parent: resolve(link.parent),
      role: link.role as Family["parentLinks"][number]["role"],
      type: link.type as Family["parentLinks"][number]["type"],
    })),
  };
  return { family, people };
}

/** Why a family asked for to fill a cohort does not fill it, or null when it does. */
export function cohortProblem(
  built: GeneratedFamily,
  cohort: Cohort,
  today: Date,
): string | null {
  const byId = Object.fromEntries(built.people.map((person) => [person.id as string, person]));
  const someoneIsIn = built.people.some((person) =>
    matchesCohortRule(cohort.rule, person.id as string, built.family, byId, today),
  );
  return someoneIsIn
    ? null
    : `Nobody in the family is in the cohort "${cohort.name}". One person must meet every one of these: ${ruleInWords(cohort.rule).join("; ")}.`;
}

export async function generateFamily(
  description: string,
  taken: Set<string>,
  today: Date = new Date(),
  cohort?: Cohort,
  usage?: GenerationUsage,
): Promise<GeneratedFamily> {
  let problems: string[] = [];
  let missedCohort = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const built = buildFamily(await generateOnce(description, today, problems, usage), taken, today);
    const byId = Object.fromEntries(built.people.map((person) => [person.id as string, person]));
    problems = checkFamilyRules(built.family, byId, today);
    missedCohort = false;
    if (problems.length === 0 && cohort) {
      const problem = cohortProblem(built, cohort, today);
      if (problem) {
        problems = [problem];
        missedCohort = true;
      }
    }
    if (problems.length === 0) return built;
  }
  throw new Error(
    missedCohort
      ? `The generated family did not put anyone in ${cohort!.name}. ${problems.join(" ")} Nothing was saved. Please try again.`
      : `The generated family could not really exist: ${problems.join(" ")} Please try again.`,
  );
}
