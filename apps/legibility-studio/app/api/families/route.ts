import { NextRequest, NextResponse } from "next/server";
import type { Family } from "@als/schemas";
import { getAllFamilies, getFamily, saveFamily } from "@/lib/family-store";
import { getAllUsers } from "@/lib/persona-store";
import { nameToId } from "@/lib/persona-generator";
import { toFamilyPerson } from "@/lib/family-view";

const OPEN_TO_ANY_ORIGIN = { "Access-Control-Allow-Origin": "*" };

export async function GET() {
  try {
    const [families, users] = await Promise.all([getAllFamilies(), getAllUsers()]);
    const people = new Map(users.map((user) => [user.id as string, user]));
    const summaries = families.map((family) => ({
      id: family.id,
      name: family.name,
      city: family.address?.city ?? null,
      members: family.members
        .filter((member) => people.has(member.personId))
        .map((member) => {
          const { id, name, age } = toFamilyPerson(people.get(member.personId)!);
          return { id, name, age, generation: member.generation };
        }),
    }));
    return NextResponse.json(
      { families: summaries },
      { headers: OPEN_TO_ANY_ORIGIN },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load families" },
      { status: 500, headers: OPEN_TO_ANY_ORIGIN },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { name } = await req.json();
    if (typeof name !== "string" || name.trim().length < 2) {
      return NextResponse.json(
        { error: "Please enter a family name (at least 2 characters)" },
        { status: 400 },
      );
    }
    const base = nameToId(name.trim());
    let id = base;
    for (let suffix = 2; await getFamily(id); suffix++) id = `${base}-${suffix}`;

    const family: Family = {
      id,
      name: name.trim(),
      members: [],
      partnerships: [],
      parentLinks: [],
    };
    await saveFamily(family);
    return NextResponse.json({ success: true, id }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create family" },
      { status: 500 },
    );
  }
}
