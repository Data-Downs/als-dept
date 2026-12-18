"use client";

import { formatUsd } from "@/lib/generation-cost";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Breadcrumbs from "@/components/layout/Breadcrumbs";
import PageHeader from "@/components/ui/PageHeader";
import { briefFor, findCohort } from "@/lib/cohort-store";

export default function NewFamilyPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [description, setDescription] = useState("");
  const [generating, setGenerating] = useState(false);
  const [cohort, setCohort] = useState<ReturnType<typeof findCohort>>();

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("cohort");
    const found = asked ? findCohort(asked) : undefined;
    if (found) {
      setCohort(found);
      setDescription(briefFor(found));
    }
  }, []);

  async function generate() {
    setGenerating(true);
    setError(null);
    const res = await fetch("/api/families/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description, cohortId: cohort?.id }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(
        (data.error || "Failed to generate family") +
          (data.cost?.calls ? ` This attempt cost ${formatUsd(data.cost.costUsd)}.` : ""),
      );
      setGenerating(false);
      return;
    }
    router.push(`/families/${data.id}?fill=1&spent=${data.cost?.costUsd ?? 0}`);
  }

  async function create() {
    setSaving(true);
    setError(null);
    const res = await fetch("/api/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to create family");
      setSaving(false);
      return;
    }
    router.push(`/families/${data.id}`);
  }

  return (
    <>
      <Breadcrumbs
        items={[{ label: "Personas", href: "/personas" }, { label: "New family" }]}
      />
      <PageHeader
        title="Add a family"
        subtitle="Name the family, then add the people in it."
      />
      {error && (
        <div className="border border-red-200 rounded-lg bg-red-50 px-4 py-3 mb-6">
          <p className="text-sm text-red-800">{error}</p>
        </div>
      )}
      <div className="border border-studio-border rounded-xl bg-white p-6 max-w-xl">
        <label htmlFor="family-name" className="block text-sm font-medium mb-2">
          Family name
        </label>
        <input
          id="family-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="For example, Example family"
          className="w-full border border-studio-border rounded-lg px-3 py-2 text-sm"
        />
        <button
          onClick={create}
          disabled={saving || name.trim().length < 2}
          className="mt-4 px-4 py-2 text-sm bg-studio-accent text-white rounded-lg hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "Creating..." : "Create family"}
        </button>
      </div>

      <div className="border border-studio-border rounded-xl bg-white p-6 max-w-xl mt-6">
        <label htmlFor="family-description" className="block text-sm font-medium mb-1">
          Or describe a family to generate
        </label>
        <p className="text-xs text-gray-500 mb-2">
          Creates each person and their relationships. It can take a minute.
        </p>
        {cohort && (
          <p className="mb-2 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-xs leading-[18px] text-indigo-800">
            Written from the cohort <strong>{cohort.name}</strong>. You can change
            it before generating.
          </p>
        )}
        <textarea
          id="family-description"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="For example, a blended family in Leeds with two teenagers and a step-grandparent living nearby"
          className="w-full border border-studio-border rounded-lg px-3 py-2 text-sm"
        />
        <button
          onClick={generate}
          disabled={generating || description.trim().length < 10}
          className="mt-4 px-4 py-2 text-sm bg-studio-accent text-white rounded-lg hover:opacity-90 disabled:opacity-50"
        >
          {generating ? "Generating..." : "Generate family"}
        </button>
      </div>
    </>
  );
}
