import { NextResponse } from "next/server";
import { ageOn } from "@als/schemas";
import { getAllUsers } from "@/lib/persona-store";

const OPEN_TO_ANY_ORIGIN = { "Access-Control-Allow-Origin": "*" };

export async function GET() {
  try {
    const users = await getAllUsers();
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
        age: dateOfBirth ? ageOn(dateOfBirth) : (u.age as number),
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
