import { NextRequest, NextResponse } from "next/server";
import { findCohort } from "@/lib/cohort-store";
import { costOf, newUsage } from "@/lib/generation-cost";
import { generateFamily } from "@/lib/family-generator";
import { getAllFamilies, saveFamily } from "@/lib/family-store";
import { createUser, getAllUsers } from "@/lib/persona-store";

export async function POST(req: NextRequest) {
  const usage = newUsage();
  try {
    const { description, cohortId } = await req.json();
    if (typeof description !== "string" || description.trim().length < 10) {
      return NextResponse.json(
        { error: "Please describe the family in at least 10 characters" },
        { status: 400 },
      );
    }
    const cohort = typeof cohortId === "string" ? findCohort(cohortId) : undefined;
    if (cohortId && !cohort) {
      return NextResponse.json({ error: "No cohort with that id" }, { status: 400 });
    }
    const [users, families] = await Promise.all([getAllUsers(), getAllFamilies()]);
    const taken = new Set([
      ...users.map((user) => user.id as string),
      ...families.map((family) => family.id),
    ]);
    const { family, people } = await generateFamily(
      description.trim(),
      taken,
      new Date(),
      cohort,
      usage,
    );
    for (const person of people) await createUser(person.id as string, person);
    await saveFamily(family);
    return NextResponse.json({ success: true, id: family.id, cost: costOf(usage) }, { status: 201 });
  } catch (err) {
    console.error("[FamilyGenerate]", err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to generate family",
        cost: costOf(usage),
      },
      { status: 500 },
    );
  }
}
