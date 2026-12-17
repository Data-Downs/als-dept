import { NextRequest, NextResponse } from "next/server";
import { ageOn } from "@als/schemas";
import { getFamily } from "@/lib/family-store";
import { createUser, getUser } from "@/lib/persona-store";
import { nameToId } from "@/lib/persona-generator";
import { isFamilyId, toFamilyPerson } from "@/lib/family-view";

/**
 * POST /api/families/{id}/members
 * Creates a new person from a name and date of birth, living at the family
 * address. The family page then places them and saves the family.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ familyId: string }> },
) {
  const { familyId } = await params;
  try {
    const family = isFamilyId(familyId) ? await getFamily(familyId) : null;
    if (!family) {
      return NextResponse.json(
        { error: `Family "${familyId}" not found` },
        { status: 404 },
      );
    }
    const { name, dateOfBirth } = await req.json();
    const trimmed = typeof name === "string" ? name.trim() : "";
    if (trimmed.length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth ?? "")) {
      return NextResponse.json(
        { error: "Please enter a full name and a date of birth" },
        { status: 400 },
      );
    }

    const base = nameToId(trimmed);
    let id = base;
    for (let suffix = 2; await getUser(id); suffix++) id = `${base}-${suffix}`;

    const [firstName, ...rest] = trimmed.split(/\s+/);
    const person = {
      id,
      name: trimmed,
      personaName: trimmed,
      description: "",
      date_of_birth: dateOfBirth,
      age: ageOn(dateOfBirth),
      national_insurance_number: null,
      address: family.address ?? { line_1: "", city: "", postcode: "" },
      jurisdiction: "England",
      credentials: [],
      primaryContact: { firstName, lastName: rest.join(" "), dateOfBirth },
      familyId,
    };
    await createUser(id, person);
    return NextResponse.json({ person: toFamilyPerson(person) }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add person" },
      { status: 500 },
    );
  }
}
