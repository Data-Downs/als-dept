import { NextRequest, NextResponse } from "next/server";
import {
  checkBenefitRules,
  checkLocalCosts,
  withCurrentEntitlements,
} from "@als/schemas";
import {
  getUser,
  updateUser,
  getWalletCredentialTypes,
} from "@/lib/persona-store";
import { asOfDate } from "@/lib/as-of";

const OPEN_TO_ANY_ORIGIN = { "Access-Control-Allow-Origin": "*" };

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> },
) {
  const { userId } = await params;
  const asOf = asOfDate(req.nextUrl.searchParams.get("asOf"));
  if (asOf === null) {
    return NextResponse.json(
      { error: "asOf must be a date like 2036-04-06" },
      { status: 400, headers: OPEN_TO_ANY_ORIGIN },
    );
  }

  try {
    const user = await getUser(userId);
    if (!user) {
      return NextResponse.json(
        { error: `User "${userId}" not found` },
        { status: 404, headers: OPEN_TO_ANY_ORIGIN },
      );
    }

    const credentialTypes = await getWalletCredentialTypes();

    const current = withCurrentEntitlements(user, asOf);

    return NextResponse.json(
      { user: current, credentialTypes },
      { headers: OPEN_TO_ANY_ORIGIN },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load user" },
      { status: 500, headers: OPEN_TO_ANY_ORIGIN },
    );
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> },
) {
  const { userId } = await params;

  try {
    const body = await req.json();
    const { user: userUpdates } = body;

    const existing = await getUser(userId);
    if (!existing) {
      return NextResponse.json(
        { error: `User "${userId}" not found` },
        { status: 404 },
      );
    }

    if (userUpdates) {
      const problemsWith = (person: Record<string, unknown>) => [
        ...checkBenefitRules(person),
        ...checkLocalCosts(person),
      ];
      const alreadyThere = problemsWith(existing);
      const introduced = problemsWith({
        ...existing,
        ...userUpdates,
      }).filter((problem) => !alreadyThere.includes(problem));
      if (introduced.length > 0) {
        return NextResponse.json(
          { error: `Not saved. ${introduced.join(" ")}` },
          { status: 400 },
        );
      }

      // Preserve the ID — don't allow overwriting it
      await updateUser(userId, { ...userUpdates, id: userId });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update" },
      { status: 500 },
    );
  }
}
