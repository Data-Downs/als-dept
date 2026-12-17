import { describe, expect, it } from "vitest";
import { checkFamilyRules, derivedRelationships, type Family } from "./family";

const today = new Date("2026-12-17");

const people = {
  pat: { name: "Pat Example", date_of_birth: "1955-03-01" },
  lee: { name: "Lee Example", date_of_birth: "1958-05-01" },
  ali: { name: "Ali Example", date_of_birth: "1960-02-01" },
  sam: { name: "Sam Example", date_of_birth: "1993-06-01" },
  jo: { name: "Jo Example", date_of_birth: "1992-04-01" },
  kit: { name: "Kit Example", date_of_birth: "2017-08-01" },
  max: { name: "Max Example", date_of_birth: "2024-01-01" },
};

const member = (personId: string, generation: number) => ({
  personId,
  generation,
  livesAtFamilyAddress: true,
});

const family: Family = {
  id: "example-family",
  name: "Example family",
  members: [
    member("pat", 0),
    member("lee", 0),
    member("ali", 0),
    member("sam", 1),
    member("jo", 1),
    member("kit", 2),
    member("max", 2),
  ],
  partnerships: [
    { between: ["pat", "lee"], type: "married" },
    { between: ["sam", "jo"], type: "married" },
  ],
  parentLinks: [
    { child: "sam", parent: "pat", role: "mother", type: "birth" },
    { child: "sam", parent: "lee", role: "father", type: "step" },
    { child: "jo", parent: "ali", role: "father", type: "birth" },
    { child: "kit", parent: "sam", role: "father", type: "birth" },
    { child: "kit", parent: "jo", role: "mother", type: "birth" },
    { child: "max", parent: "sam", role: "father", type: "adopted" },
    { child: "max", parent: "jo", role: "mother", type: "adopted" },
  ],
};

describe("derived relationships", () => {
  it("name each grandparent's side and whether they are a step-grandparent", () => {
    expect(derivedRelationships(family, "kit")).toEqual([
      { to: "pat", label: "paternal grandmother" },
      { to: "lee", label: "paternal step-grandfather" },
      { to: "ali", label: "maternal grandfather" },
      { to: "max", label: "sibling" },
    ]);
  });

  it("fall back to a name when a parent is neither mother nor father", () => {
    const twoParents: Family = {
      ...family,
      parentLinks: family.parentLinks.map((link) =>
        link.child === "kit" && link.parent === "sam"
          ? { ...link, role: "parent" }
          : link,
      ),
    };
    const names = (id: string) => people[id as keyof typeof people].name;
    expect(derivedRelationships(twoParents, "kit", names)[0]).toEqual({
      to: "pat",
      label: "grandmother (Sam Example's side)",
    });
  });

  it("give a married person their in-laws", () => {
    expect(derivedRelationships(family, "jo")).toEqual([
      { to: "pat", label: "mother-in-law" },
      { to: "lee", label: "father-in-law" },
    ]);
  });
});

describe("family rules", () => {
  it("accept a realistic family", () => {
    expect(checkFamilyRules(family, people, today)).toEqual([]);
  });

  it("reject a birth parent who would have been a child", () => {
    const young = { ...people, sam: { ...people.sam, date_of_birth: "2008-06-01" } };
    expect(checkFamilyRules(family, young, today)).toContain(
      "Sam Example would have been 9 when Kit Example was born.",
    );
  });

  it("reject a second marriage and a parent in the wrong generation", () => {
    const broken: Family = {
      ...family,
      members: family.members.map((m) =>
        m.personId === "pat" ? { ...m, generation: 2 } : m,
      ),
      partnerships: [...family.partnerships, { between: ["sam", "ali"], type: "married" }],
    };
    const problems = checkFamilyRules(broken, people, today);
    expect(problems).toContain("Sam Example is in more than one marriage or civil partnership.");
    expect(problems).toContain(
      "Pat Example is Sam Example's mother but is not in an earlier generation.",
    );
  });

  it("allow only one Child Benefit claimant living together", () => {
    const claim = { benefits: { currentlyReceiving: [{ type: "Child Benefit" }] } };
    const both = {
      ...people,
      sam: { ...people.sam, ...claim },
      jo: { ...people.jo, ...claim },
    };
    expect(checkFamilyRules(family, both, today)).toHaveLength(1);
  });
});
