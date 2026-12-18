import { ageOn } from "@als/schemas";

export interface FamilyPerson {
  id: string;
  name: string;
  age: number | null;
  /** An adult with the basics only: no full profile has been generated. */
  thin: boolean;
  date_of_birth?: string;
  address?: { postcode?: string };
  benefits?: { currentlyReceiving?: Array<{ type: string }> };
}

export function isThin(persona: Record<string, unknown>): boolean {
  const dateOfBirth = persona.date_of_birth as string | undefined;
  const adult = dateOfBirth ? ageOn(dateOfBirth) >= 18 : true;
  return adult && persona.communicationStyle === undefined;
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
    thin: isThin(persona),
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
