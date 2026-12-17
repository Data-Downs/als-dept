import { ageOn } from "@als/schemas";

export interface FamilyPerson {
  id: string;
  name: string;
  age: number | null;
  date_of_birth?: string;
  address?: { postcode?: string };
  benefits?: { currentlyReceiving?: Array<{ type: string }> };
}

/** The parts of a persona the family page and the family rules need. */
export function toFamilyPerson(persona: Record<string, unknown>): FamilyPerson {
  const dateOfBirth = persona.date_of_birth as string | undefined;
  const address = persona.address as { postcode?: string } | undefined;
  const benefits = persona.benefits as FamilyPerson["benefits"];
  return {
    id: persona.id as string,
    name: persona.name as string,
    age: dateOfBirth ? ageOn(dateOfBirth) : null,
    date_of_birth: dateOfBirth,
    address: address ? { postcode: address.postcode } : undefined,
    benefits: benefits
      ? {
          currentlyReceiving: (benefits.currentlyReceiving ?? []).map(
            ({ type }) => ({ type }),
          ),
        }
      : undefined,
  };
}

export const isFamilyId = (id: string) => /^[a-z0-9][a-z0-9-]*$/.test(id);
