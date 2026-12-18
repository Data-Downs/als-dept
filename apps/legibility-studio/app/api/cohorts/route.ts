import { NextRequest, NextResponse } from "next/server";
import { cohortCoverage } from "@als/schemas";
import { asOfDate } from "@/lib/as-of";
import { COHORT_GROUPS, type CohortSummary } from "@/lib/cohort-store";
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
    const [users, families] = await Promise.all([getAllUsers(), getAllFamilies()]);
    const people = Object.fromEntries(users.map((user) => [user.id as string, user]));
    const familyNameOf = (personId: string) =>
      families.find((family) => family.members.some((member) => member.personId === personId))
        ?.name ?? null;

    const cohorts: CohortSummary[] = COHORT_GROUPS.flatMap((group) => {
      const coverage = cohortCoverage(group.cohorts, families, people, asOf);
      return group.cohorts.map((cohort) => ({
        ...cohort,
        group: group.id,
        members: coverage[cohort.id].map((id) => ({
          id,
          name: people[id].name as string,
          family: familyNameOf(id),
        })),
      }));
    });
    const groups = COHORT_GROUPS.map(({ id, name, definition }) => ({ id, name, definition }));
    return NextResponse.json({ groups, cohorts }, { headers: OPEN_TO_ANY_ORIGIN });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load cohorts" },
      { status: 500, headers: OPEN_TO_ANY_ORIGIN },
    );
  }
}
