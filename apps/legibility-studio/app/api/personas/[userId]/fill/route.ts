import { NextRequest, NextResponse } from "next/server";
import { getAllFamilies } from "@/lib/family-store";
import { fillPerson, isAdult } from "@/lib/persona-fill";
import { getAllUsers, updateUser } from "@/lib/persona-store";

/** POST /api/personas/{id}/fill — fill in a thin record. `{ "dryRun": true }` returns the result without saving. */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> },
) {
  const { userId } = await params;
  try {
    const { dryRun } = await req.json().catch(() => ({ dryRun: false }));
    const [users, families] = await Promise.all([getAllUsers(), getAllFamilies()]);
    const people = Object.fromEntries(users.map((user) => [user.id as string, user]));
    const person = people[userId];
    if (!person) {
      return NextResponse.json({ error: `User "${userId}" not found` }, { status: 404 });
    }
    if (!isAdult(person)) {
      return NextResponse.json(
        { error: "A child's record stays light; only adults are filled in." },
        { status: 400 },
      );
    }
    const family = families.find((candidate) =>
      candidate.members.some((member) => member.personId === userId),
    );
    const filled = await fillPerson(person, family, people);
    const added = Object.keys(filled).filter((key) => !(key in person));
    if (!dryRun) await updateUser(userId, filled);
    return NextResponse.json({ success: true, saved: !dryRun, added, persona: filled });
  } catch (err) {
    console.error("[PersonaFill]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fill in persona" },
      { status: 500 },
    );
  }
}
