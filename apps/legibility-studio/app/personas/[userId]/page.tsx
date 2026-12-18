"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import Breadcrumbs from "@/components/layout/Breadcrumbs";
import PageHeader from "@/components/ui/PageHeader";
import { isThin } from "@/lib/family-view";
import { formatUsd, stampInWords, type GenerationStamp } from "@/lib/generation-cost";
import PersonaForm from "@/components/personas/PersonaForm";

export default function PersonaDetailPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = use(params);
  const router = useRouter();

  const [userData, setUserData] = useState<Record<string, unknown> | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isFilling, setIsFilling] = useState(false);
  const [justMade, setJustMade] = useState<"generated" | "filled" | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("generated") !== "1") return;
    setJustMade("generated");
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    fetch(`/api/personas/${encodeURIComponent(userId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.error) {
          setError(data.error);
        } else {
          setUserData(data.user);
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Failed to load persona data");
        setLoading(false);
      });
  }, [userId]);

  async function handleFill() {
    setIsFilling(true);
    setError(null);
    try {
      const res = await fetch(`/api/personas/${encodeURIComponent(userId)}/fill`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          (data.error || "Failed to fill in the profile") +
            (data.cost?.calls ? ` This attempt cost ${formatUsd(data.cost.costUsd)}.` : ""),
        );
      }
      const reloaded = await fetch(`/api/personas/${encodeURIComponent(userId)}`);
      setUserData((await reloaded.json()).user);
      setJustMade("filled");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setIsFilling(false);
    }
  }

  async function handleSave() {
    setIsSubmitting(true);
    setError(null);
    setSaved(false);

    try {
      const response = await fetch(
        `/api/personas/${encodeURIComponent(userId)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user: userData }),
        },
      );

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Failed to save");
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleReset() {
    if (
      !confirm(
        `Reset all interaction data for "${(userData?.personaName as string) || userId}"?\n\n` +
          "This will delete:\n" +
          "- All conversations and chat history\n" +
          "- All tasks and to-do items\n" +
          "- All life event plans in progress\n" +
          "- All submitted and inferred personal data\n" +
          "- All consent grants and service access records\n" +
          "- All evidence traces and cases\n\n" +
          "The persona definition itself will not be changed.\n" +
          "You will also need to clear browser localStorage in the citizen app.",
      )
    )
      return;

    setIsResetting(true);
    setError(null);
    setResetDone(false);

    try {
      const citizenApi =
        process.env.NEXT_PUBLIC_CITIZEN_API || "http://localhost:3102";
      const res = await fetch(
        `${citizenApi}/api/personal-data/${encodeURIComponent(userId)}/reset`,
        { method: "DELETE" },
      );

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Reset failed (${res.status})`);
      }

      const data = await res.json();
      console.log("[Studio] Persona reset result:", data);
      setResetDone(true);
      setTimeout(() => setResetDone(false), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setIsResetting(false);
    }
  }

  if (loading) {
    return (
      <>
        <Breadcrumbs
          items={[
            { label: "Personas", href: "/personas" },
            { label: "Loading..." },
          ]}
        />
        <p className="text-sm text-gray-400 mt-8">Loading persona data...</p>
      </>
    );
  }

  if (!userData) {
    return (
      <>
        <Breadcrumbs
          items={[
            { label: "Personas", href: "/personas" },
            { label: "Not Found" },
          ]}
        />
        <PageHeader
          title="Not Found"
          subtitle={error || `No user found with id "${userId}"`}
        />
      </>
    );
  }

  const name =
    (userData.personaName as string) || (userData.name as string) || userId;
  const address = userData.address as Record<string, unknown> | undefined;
  const city = (address?.city as string) || "";
  const empStatus = (userData.employment_status as string) || "";
  const stamp = userData._generation as GenerationStamp | undefined;

  return (
    <>
      <Breadcrumbs
        items={[{ label: "Personas", href: "/personas" }, { label: name }]}
      />
      <PageHeader
        title={name}
        subtitle={`${empStatus}${city ? ` \u00b7 ${city}` : ""}`}
        actions={
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push("/personas")}
              className="px-4 py-2 text-sm border border-studio-border rounded-lg hover:bg-gray-50 transition-colors"
            >
              Back
            </button>
            <button
              onClick={handleReset}
              disabled={isResetting}
              className="px-4 py-2 text-sm border border-red-300 text-red-700 rounded-lg hover:bg-red-50 transition-colors disabled:opacity-50"
            >
              {isResetting ? "Resetting..." : "Reset Interaction Data"}
            </button>
            <button
              onClick={handleSave}
              disabled={isSubmitting}
              className="px-4 py-2 text-sm bg-studio-accent text-white rounded-lg hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {isSubmitting ? "Saving..." : "Save Changes"}
            </button>
          </div>
        }
      />

      {stamp && <p className="-mt-4 mb-4 text-xs leading-[18px] text-gray-500">{stampInWords(stamp)}</p>}

      {justMade && stamp && (
        <div className="border border-green-200 rounded-lg bg-green-50 px-4 py-3 mb-4">
          <p className="text-sm text-green-800">
            {justMade === "filled" ? "Profile filled in" : "Persona generated"}.{" "}
            {formatUsd(stamp.costUsd)}.
          </p>
        </div>
      )}

      {isThin(userData) && (
        <div className="flex items-center justify-between gap-4 border border-blue-200 rounded-lg bg-blue-50 px-4 py-3 mb-4">
          <p className="text-sm text-blue-800">
            This record has the basics only: no income, savings, tone, concerns or
            credentials.
          </p>
          <button
            onClick={handleFill}
            disabled={isFilling}
            className="px-4 py-2 text-sm bg-studio-accent text-white rounded-lg whitespace-nowrap hover:opacity-90 disabled:opacity-50"
          >
            {isFilling ? "Filling in, about a minute..." : "Fill in profile"}
          </button>
        </div>
      )}

      {/* Status messages */}
      {error && (
        <div className="border border-red-200 rounded-lg bg-red-50 px-4 py-3 mb-4">
          <p className="text-sm text-red-800">{error}</p>
        </div>
      )}
      {saved && (
        <div className="border border-green-200 rounded-lg bg-green-50 px-4 py-3 mb-4">
          <p className="text-sm text-green-800">Changes saved successfully.</p>
        </div>
      )}
      {resetDone && (
        <div className="border border-amber-200 rounded-lg bg-amber-50 px-4 py-3 mb-4">
          <p className="text-sm text-amber-800">
            Server-side interaction data has been reset. To complete the reset,
            clear localStorage in the citizen app browser (open DevTools &rarr;
            Application &rarr; Local Storage &rarr; delete keys starting with{" "}
            <code className="bg-amber-100 px-1 rounded">c02_</code> for this
            persona).
          </p>
        </div>
      )}

      {/* Restart note */}
      <div className="border border-blue-200 rounded-lg bg-blue-50 px-4 py-3 mb-6">
        <p className="text-xs text-blue-800">
          Changes to persona data require restarting the citizen-experience dev
          server to take effect in the chat UI.
        </p>
      </div>

      {/* Unified form */}
      <PersonaForm data={userData} onChange={setUserData} />
    </>
  );
}
