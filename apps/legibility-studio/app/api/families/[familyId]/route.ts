import { NextRequest, NextResponse } from "next/server";
import { checkFamilyRules, type Family } from "@als/schemas";
import { getFamily, saveFamily } from "@/lib/family-store";
import { getAllUsers } from "@/lib/persona-store";
import { isFamilyId, toFamilyPerson } from "@/lib/family-view";

const OPEN_TO_ANY_ORIGIN = { "Access-Control-Allow-Origin": "*" };

type Params = { params: Promise<{ familyId: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { familyId } = await params;
  try {
    const family = isFamilyId(familyId) ? await getFamily(familyId) : null;
    if (!family) {
      return NextResponse.json(
        { error: `Family "${familyId}" not found` },
        { status: 404, headers: OPEN_TO_ANY_ORIGIN },
      );
    }
    const people = (await getAllUsers()).map(toFamilyPerson);
    return NextResponse.json(
      { family, people },
      { headers: OPEN_TO_ANY_ORIGIN },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load family" },
      { status: 500, headers: OPEN_TO_ANY_ORIGIN },
    );
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { familyId } = await params;
  try {
    const existing = isFamilyId(familyId) ? await getFamily(familyId) : null;
    if (!existing) {
      return NextResponse.json(
        { error: `Family "${familyId}" not found` },
        { status: 404 },
      );
    }
    const { family: updates } = (await req.json()) as { family: Family };
    const updated: Family = { ...existing, ...updates, id: familyId };

    const users = await getAllUsers();
    const people = Object.fromEntries(users.map((user) => [user.id as string, user]));
    const unknown = updated.members.filter((member) => !people[member.personId]);
    if (unknown.length > 0) {
      return NextResponse.json(
        { error: `Not saved. No such person: ${unknown.map((m) => m.personId).join(", ")}.` },
        { status: 400 },
      );
    }
    const alreadyThere = checkFamilyRules(existing, people);
    const introduced = checkFamilyRules(updated, people).filter(
      (problem) => !alreadyThere.includes(problem),
    );
    if (introduced.length > 0) {
      return NextResponse.json(
        { error: `Not saved. ${introduced.join(" ")}` },
        { status: 400 },
      );
    }

    await saveFamily(updated);
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save family" },
      { status: 500 },
    );
  }
}
