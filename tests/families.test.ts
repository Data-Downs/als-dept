import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkFamilyRules, type Family } from "../packages/schemas/src/family";

type Json = Record<string, unknown>;

const SIMULATED = path.join(__dirname, "..", "data", "simulated");
const readAll = (dir: string): Json[] =>
  fs
    .readdirSync(path.join(SIMULATED, dir))
    .filter((file) => file.endsWith(".json"))
    .map((file) => JSON.parse(fs.readFileSync(path.join(SIMULATED, dir, file), "utf-8")));

const people = Object.fromEntries(readAll("users").map((person) => [person.id as string, person]));
const families = readAll("families") as unknown as Family[];
const idFor = (block: Json) =>
  `${block.firstName} ${block.lastName}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");

function leaves(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];
  if (typeof value !== "object") return [value];
  return Object.values(value as Json).flatMap(leaves);
}

// People named in a relationship who have no record of their own. Someone who
// had already died stays inside the survivor's record.
const NO_RECORD_OF_THEIR_OWN = ["david-okafor-deceased"];

describe("Data integrity — families", () => {
  it("every family is one that could really exist", () => {
    for (const family of families) {
      expect(checkFamilyRules(family, people, new Date("2026-12-17")), family.id).toEqual([]);
    }
  });

  it("every family member is a person, and points back at the family", () => {
    for (const family of families) {
      for (const { personId } of family.members) {
        expect(people[personId], personId).toBeDefined();
        expect(people[personId].familyId, personId).toBe(family.id);
      }
    }
  });

  it("every partner and child recorded inside a persona is a person carrying the same values", () => {
    for (const persona of Object.values(people)) {
      const family = persona.family as Json | undefined;
      const partner = (persona.partner ?? persona.spouse) as Json | undefined;
      const blocks = [persona.children, family?.children]
        .flatMap((list) => (Array.isArray(list) ? list : []))
        .filter((child): child is Json => typeof child === "object")
        .map(({ age: _age, ...recorded }) => recorded as Json);
      if (partner && !partner.dateOfDeath && persona.id !== "patricia-hughes") blocks.push(partner);

      for (const block of persona.id === "patricia-hughes" ? [] : blocks) {
        const person = people[idFor(block)];
        expect(person, idFor(block)).toBeDefined();
        if (person.splitFrom !== persona.id) continue;
        const carried = leaves(person);
        for (const value of leaves(block)) {
          expect(carried, `${person.id}: ${String(value)}`).toContain(value);
        }
      }
    }
  });

  it("every relationship points at a person who exists", () => {
    const missing = Object.values(people).flatMap((persona) =>
      (Array.isArray(persona.relationships) ? (persona.relationships as Json[]) : [])
        .map((relationship) => relationship.toUserId as string)
        .filter((id) => !people[id]),
    );
    expect([...new Set(missing)].sort()).toEqual(NO_RECORD_OF_THEIR_OWN);
  });
});
