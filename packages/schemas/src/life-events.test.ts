import { describe, expect, it } from "vitest";
import type { Family } from "./family";
import { applyLifeEvent, applyLifeEvents, type LifeEvent } from "./life-events";
import { withCurrentEntitlements } from "./persona-entitlements";

const people = {
  sam: {
    id: "sam",
    name: "Sam Example",
    date_of_birth: "1993-06-01",
    age: 33,
    income: 0,
    benefits: {
      currentlyReceiving: [{ type: "Universal Credit", amount: 0, frequency: "monthly" }],
    },
  },
  jo: { id: "jo", name: "Jo Example", date_of_birth: "1992-04-01", age: 34 },
  kit: { id: "kit", name: "Kit Example", date_of_birth: "2017-08-01", age: 9 },
};

const empty: Family = {
  id: "example-family",
  name: "Example family",
  members: [],
  partnerships: [],
  parentLinks: [],
};
const start = { family: empty, people };

const marry: LifeEvent = {
  type: "partnership",
  date: "2027-05-01",
  between: ["sam", "jo"],
  becomes: "married",
};
const baby: LifeEvent = {
  type: "birth",
  date: "2028-03-10",
  child: { id: "ash", name: "Ash Example" },
  parents: [
    { id: "sam", role: "mother" },
    { id: "jo", role: "father" },
  ],
};
const joDies: LifeEvent = { type: "death", date: "2030-01-15", person: "jo" };

const monthly = (person: object, on: string) =>
  (
    withCurrentEntitlements(person, new Date(on)) as typeof people.sam
  ).benefits.currentlyReceiving[0]?.amount;

describe("applyLifeEvent", () => {
  it("marries two individuals into a couple and leaves the start untouched", () => {
    const result = applyLifeEvent(start, marry);
    expect(result.problems).toEqual([]);
    expect(result.family.partnerships).toEqual([
      { between: ["sam", "jo"], type: "married", since: "2027-05-01" },
    ]);
    expect(result.family.members.map((member) => member.personId)).toEqual(["sam", "jo"]);
    expect(result.people.sam.spouse).toMatchObject({ firstName: "Jo", dateOfBirth: "1992-04-01" });
    expect(result.people.jo.familyId).toBe("example-family");
    expect(start.family.partnerships).toEqual([]);
    expect(start.people.sam).not.toHaveProperty("spouse");
  });

  it("refuses a marriage that could not happen", () => {
    const tooYoung = applyLifeEvent(start, { ...marry, between: ["sam", "kit"] });
    expect(tooYoung.problems).toEqual(["Kit Example is under 16 and cannot be in a partnership."]);
    expect(tooYoung.family).toBe(start.family);

    const married = applyLifeEvent(start, marry);
    const bigamy = applyLifeEvent(
      { ...married, people: { ...married.people, lee: { name: "Lee Example", date_of_birth: "1990-01-01" } } },
      { ...marry, date: "2028-01-01", between: ["sam", "lee"] },
    );
    expect(bigamy.problems).toEqual(["Sam Example is in more than one marriage or civil partnership."]);
  });

  it("refuses a divorce where there is no marriage", () => {
    const result = applyLifeEvent(start, { ...marry, becomes: "divorced" });
    expect(result.problems).toEqual([
      "Sam Example and Jo Example have no partnership that can become divorced.",
    ]);
  });

  it("adds a baby as a person, linked to both parents", () => {
    const result = applyLifeEvents(start, [marry, baby]);
    expect(result.problems).toEqual([]);
    expect(result.people.ash).toMatchObject({ date_of_birth: "2028-03-10", familyId: "example-family" });
    expect(result.family.members.find((member) => member.personId === "ash")?.generation).toBe(1);
    expect(result.family.parentLinks).toContainEqual({
      child: "ash", parent: "sam", role: "mother", type: "birth",
    });
    expect(result.people.jo.children).toEqual([
      { firstName: "Ash", lastName: "Example", dateOfBirth: "2028-03-10" },
    ]);
  });

  it("bereaves the survivor and stops the dead person's clock", () => {
    const result = applyLifeEvents(start, [marry, baby, joDies]);
    expect(result.problems).toEqual([]);
    expect(result.family.partnerships[0]).toMatchObject({ type: "widowed", ended: "2030-01-15" });
    expect(result.people.sam).not.toHaveProperty("spouse");
    expect(result.people.sam.previousPartners).toEqual([
      expect.objectContaining({ firstName: "Jo", ended: "2030-01-15", reason: "died" }),
    ]);
    expect(withCurrentEntitlements(result.people.jo, new Date("2040-06-01")).age).toBe(37);

    const remarry = applyLifeEvent(result, { ...marry, date: "2031-01-01" });
    expect(remarry.problems).toEqual(["Jo Example died on 2030-01-15."]);
  });

  it("ends a dead person's claims on the day they died", () => {
    const result = applyLifeEvent(start, { type: "death", date: "2030-01-15", person: "sam" });
    const later = withCurrentEntitlements(result.people.sam, new Date("2031-01-01")) as typeof people.sam & {
      benefits: { previousClaims: object[] };
    };
    expect(later.benefits.currentlyReceiving).toEqual([]);
    expect(later.benefits.previousClaims).toEqual([
      expect.objectContaining({ type: "Universal Credit", endDate: "2030-01-15", endReason: "Died" }),
    ]);
  });
});

describe("a storyline read at different dates", () => {
  const storyline = [joDies, baby, marry];
  const at = (date: string) => applyLifeEvents(start, storyline, new Date(date));

  it("plays only the events that have happened by then", () => {
    expect(at("2027-01-01").family.partnerships).toEqual([]);
    expect(at("2027-06-01").family.partnerships[0].type).toBe("married");
    expect(at("2029-01-01").people.ash).toBeDefined();
    expect(at("2031-01-01").family.partnerships[0].type).toBe("widowed");
  });

  it("moves Universal Credit with the household: single, couple, couple with a child, widowed with a child", () => {
    const single = monthly(at("2027-04-30").people.sam, "2027-04-30");
    const couple = monthly(at("2027-06-01").people.sam, "2027-06-01");
    const withChild = monthly(at("2029-01-01").people.sam, "2029-01-01");
    const widowed = monthly(at("2031-01-01").people.sam, "2031-01-01");
    expect(couple).toBeGreaterThan(single);
    expect(withChild).toBeGreaterThan(couple);
    expect(widowed).toBeLessThan(withChild);
    expect(widowed).toBeGreaterThan(single);
  });
});
