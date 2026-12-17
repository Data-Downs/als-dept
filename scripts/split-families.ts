/**
 * Splits partners and children out of the personas that carry them, into
 * people of their own plus a family record. Originals keep every field; they
 * only gain a familyId and a single-person display name.
 *
 * Run: npx tsx scripts/split-families.ts
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ageOn } from "../packages/schemas/src/benefit-rates";
import type { Family } from "../packages/schemas/src/family";

type Json = Record<string, unknown>;

export interface SplitResult {
  updatedOriginals: Json[];
  newPeople: Json[];
  families: Array<Family & Json>;
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const IDENTITY_KEYS = [
  "firstName",
  "middleName",
  "lastName",
  "dateOfBirth",
  "nationalInsuranceNumber",
  "email",
  "phone",
];

const submitted = (topic: string) => ({
  source: "User",
  tier: "submitted",
  topic,
});

function pick(source: Json, keys: string[]): Json {
  return Object.fromEntries(
    keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]),
  );
}

function childrenOf(persona: Json): Json[] {
  const family = persona.family as Json | undefined;
  return [persona.children, family?.children]
    .flatMap((list) => (Array.isArray(list) ? list : []))
    .filter((child): child is Json => typeof child === "object" && child !== null);
}

function livingPartnerOf(persona: Json): Json | undefined {
  const partner = (persona.partner ?? persona.spouse) as Json | undefined;
  return partner && !partner.dateOfDeath ? partner : undefined;
}

function basePerson(block: Json, parent: Json, familyId: string, today: Date): Json {
  const name = `${block.firstName} ${block.lastName}`;
  return {
    id: slug(name),
    name,
    personaName: name,
    date_of_birth: block.dateOfBirth,
    age: ageOn(String(block.dateOfBirth), today),
    national_insurance_number: block.nationalInsuranceNumber ?? null,
    jurisdiction: parent.jurisdiction,
    credentials: [],
    primaryContact: pick(block, IDENTITY_KEYS),
    familyId,
    splitFrom: parent.id,
    _fieldSources: {
      "primaryContact.firstName": submitted("identity"),
      "primaryContact.dateOfBirth": submitted("identity"),
    },
  };
}

export function splitFamilies(personas: Json[], today: Date = new Date()): SplitResult {
  const byId = new Map(personas.map((persona) => [persona.id as string, persona]));
  const newPeople = new Map<string, Json>();
  const families = new Map<string, Family & Json>();
  const updatedOriginals: Json[] = [];

  for (const persona of personas) {
    const partner = livingPartnerOf(persona);
    const children = childrenOf(persona);
    if (!partner && children.length === 0) continue;

    const id = persona.id as string;
    const contact = persona.primaryContact as Json | undefined;
    const lastName = String(contact?.lastName ?? String(persona.name).split(" ").pop());
    const familyId = (persona.householdId as string) ?? `${slug(lastName)}-family`;
    const address = persona.address as Json;
    const financials = (persona.financials ?? {}) as Json;

    const family: Family & Json = families.get(familyId) ?? {
      id: familyId,
      name: `${lastName} family`,
      address: pick(address, ["line_1", "city", "postcode"]),
      ...pick(financials, ["householdIncome", "combinedAnnualIncome"]),
      members: [],
      partnerships: [],
      parentLinks: [],
    };
    families.set(familyId, family);

    const addMember = (personId: string, generation: number, atHome: boolean) => {
      if (!family.members.some((member) => member.personId === personId)) {
        family.members.push({ personId, generation, livesAtFamilyAddress: atHome });
      }
    };
    addMember(id, 0, true);

    const parents = [id];
    if (partner) {
      const partnerId = slug(`${partner.firstName} ${partner.lastName}`);
      parents.push(partnerId);
      if (!byId.has(partnerId) && !newPeople.has(partnerId)) {
        const employment = (persona.spouseEmployment as Json | undefined) ??
          (partner.occupation ? { jobTitle: partner.occupation } : undefined);
        newPeople.set(partnerId, {
          ...basePerson(partner, persona, familyId, today),
          description: `Partner of ${persona.name}`,
          address,
          primaryContact: { ...partner },
          ...(employment ? { employment } : {}),
          ...(employment?.status
            ? { employment_status: String(employment.status).toLowerCase() }
            : {}),
          ...(financials.jointAccount
            ? { financials: { jointAccount: financials.jointAccount } }
            : {}),
        });
      }
      addMember(partnerId, 0, true);
      const alreadyLinked = family.partnerships.some(
        ({ between }) => between.includes(id) && between.includes(partnerId),
      );
      if (!alreadyLinked) {
        family.partnerships.push({
          between: [id, partnerId],
          // A "spouse" block is a marriage; a "partner" block does not say.
          type: persona.spouse ? "married" : "living-together",
        });
      }
    }

    for (const child of children) {
      const childId = slug(`${child.firstName} ${child.lastName}`);
      const atHome = ageOn(String(child.dateOfBirth), today) < 18;
      if (!byId.has(childId) && !newPeople.has(childId)) {
        const { age: _storedAge, ...recorded } = child;
        const extra = Object.fromEntries(
          Object.entries(recorded).filter(([key]) => !IDENTITY_KEYS.includes(key)),
        );
        newPeople.set(childId, {
          ...basePerson(child, persona, familyId, today),
          description: `Child of ${persona.name}`,
          address: atHome
            ? address
            : {
                line_1: "Not recorded",
                city: (child.location as string) ?? "Not recorded",
                postcode: "Not recorded",
              },
          ...extra,
        });
      }
      addMember(childId, 1, atHome);
      for (const parent of parents) {
        const linked = family.parentLinks.some(
          (link) => link.child === childId && link.parent === parent,
        );
        // Personas record neither sex nor how a child joined the family, so
        // links start as "parent" and "birth" until someone says otherwise.
        if (!linked) {
          family.parentLinks.push({ child: childId, parent, role: "parent", type: "birth" });
        }
      }
    }

    updatedOriginals.push({
      ...persona,
      personaName: /&/.test(String(persona.personaName)) ? persona.name : persona.personaName,
      familyId,
    });
  }

  return {
    updatedOriginals,
    newPeople: [...newPeople.values()],
    families: [...families.values()],
  };
}

if (process.argv[1]?.endsWith("split-families.ts")) {
  const root = join(__dirname, "..", "data", "simulated");
  const usersDir = join(root, "users");
  const familiesDir = join(root, "families");
  // patricia-hughes is uncommitted work in progress and is left out for now.
  const personas = readdirSync(usersDir)
    .filter((file) => file.endsWith(".json") && file !== "patricia-hughes.json")
    .map((file) => JSON.parse(readFileSync(join(usersDir, file), "utf8")) as Json);

  const result = splitFamilies(personas);
  const write = (dir: string, record: Json) =>
    writeFileSync(join(dir, `${record.id}.json`), `${JSON.stringify(record, null, 2)}\n`);
  mkdirSync(familiesDir, { recursive: true });
  for (const person of [...result.updatedOriginals, ...result.newPeople]) write(usersDir, person);
  for (const family of result.families) write(familiesDir, family);
  console.log(
    `${result.updatedOriginals.length} originals updated, ${result.newPeople.length} people added, ${result.families.length} families written`,
  );
}
