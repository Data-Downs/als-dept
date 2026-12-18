import { NextRequest, NextResponse } from "next/server";
import { asOfDate } from "@/lib/as-of";
import { ageOn, cohortsOf, recordedRelationships } from "@als/schemas";
import { COHORT_GROUPS } from "@/lib/cohort-store";
import { getAllFamilies } from "@/lib/family-store";
import { getAllUsers } from "@/lib/persona-store";

const OPEN_TO_ANY_ORIGIN = { "Access-Control-Allow-Origin": "*" };

export async function GET(req: NextRequest) {
  const asOf = asOfDate(req.nextUrl.searchParams.get("asOf"));
  if (asOf === null) {
    return NextResponse.json(
      { error: "asOf must be a date like 2036-04-06" },
      { status: 400, headers: OPEN_TO_ANY_ORIGIN },
    );
  }
  try {
    const [users, families] = await Promise.all([
      getAllUsers(),
      getAllFamilies(),
    ]);
    const people = Object.fromEntries(users.map((user) => [user.id as string, user]));
    const allCohorts = COHORT_GROUPS.flatMap((group) => group.cohorts);
    const firstNameOf = (id: string) => {
      const person = users.find((user) => user.id === id);
      return String(person?.name ?? id).split(" ")[0];
    };
    const summaries = users.map((u) => {
      const address = u.address as Record<string, unknown> | undefined;
      const credentials = (u.credentials ?? []) as unknown[];
      const contact = u.primaryContact as Record<string, unknown> | undefined;
      const dateOfBirth = (u.date_of_birth ?? contact?.dateOfBirth) as
        | string
        | undefined;
      return {
        id: u.id as string,
        name: u.name as string,
        personaName: (u.personaName as string) ?? u.name,
        description: (u.description as string) ?? "",
        color: (u.color as string) ?? "#505a5f",
        age: dateOfBirth ? ageOn(dateOfBirth, asOf) : (u.age as number),
        cohorts: cohortsOf(
          u.id as string,
          families.find((candidate) =>
            candidate.members.some((member) => member.personId === u.id),
          ),
          people,
          allCohorts,
          asOf,
        ).map((cohort) => cohort.name),
        family: (() => {
          const family = families.find((candidate) =>
            candidate.members.some((member) => member.personId === u.id),
          );
          return family
            ? {
                id: family.id,
                name: family.name,
                relationships: recordedRelationships(
                  family,
                  u.id as string,
                  firstNameOf,
                ),
              }
            : null;
        })(),
        address: {
          city: address?.city as string,
          postcode: address?.postcode as string,
        },
        employment_status: u.employment_status as string,
        credentialCount: credentials.length,
        income: u.income as number,
        savings: u.savings as number,
      };
    });
    return NextResponse.json(
      { users: summaries },
      { headers: OPEN_TO_ANY_ORIGIN },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load personas" },
      { status: 500, headers: OPEN_TO_ANY_ORIGIN },
    );
  }
}
