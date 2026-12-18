"use client";

import { use, useEffect, useState } from "react";
import Breadcrumbs from "@/components/layout/Breadcrumbs";
import { avatarColor, initials } from "@/components/families/avatar";
import { ruleInWords, type CohortSummary } from "@/lib/cohort-store";

interface Loaded {
  cohort: CohortSummary | null;
  groupName: string;
}

export default function CohortPage({
  params,
}: {
  params: Promise<{ cohortId: string }>;
}) {
  const { cohortId } = use(params);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/cohorts")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        const cohort =
          (data.cohorts as CohortSummary[]).find((c) => c.id === cohortId) ?? null;
        const group = (data.groups as Array<{ id: string; name: string }>).find(
          (g) => g.id === cohort?.group,
        );
        setLoaded({ cohort, groupName: group?.name ?? "" });
      })
      .catch((err) => setError(err.message || "Failed to load cohort"));
  }, [cohortId]);

  if (error) return <p className="text-sm text-red-700 mt-8">{error}</p>;
  if (!loaded) return <p className="text-sm text-gray-500 mt-8">Loading cohort...</p>;
  const { cohort, groupName } = loaded;
  if (!cohort) return <p className="text-sm text-gray-600 mt-8">No cohort with that id.</p>;

  return (
    <>
      <Breadcrumbs
        items={[{ label: "Personas", href: "/personas" }, { label: cohort.name }]}
      />
      <div className="flex flex-col gap-5 border border-studio-border rounded-xl bg-white p-6">
        <div>
          <p className="text-xs text-gray-600">{groupName}</p>
          <h1 className="text-2xl font-bold text-gray-900">{cohort.name}</h1>
          <p className="text-sm text-gray-600 mt-1">{cohort.definition}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <section>
            <h2 className="text-sm font-bold text-gray-900">How someone gets in</h2>
            <ul className="mt-2 pl-[18px] list-disc text-xs leading-5 text-gray-600">
              {ruleInWords(cohort.rule).map((condition) => (
                <li key={condition} className="first-letter:uppercase">
                  {condition}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-[18px] text-gray-600">
              Worked out today from each record. Nobody is placed by hand.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-gray-900">
              People, {cohort.members.length}
            </h2>
            {cohort.members.length === 0 ? (
              <p className="mt-2 border border-amber-200 bg-amber-50 rounded-lg px-3 py-2 text-xs leading-[18px] text-amber-800">
                <strong>Nobody yet.</strong> No record meets every condition today.
              </p>
            ) : (
              <ul className="mt-2">
                {cohort.members.map((member) => (
                  <li key={member.id} className="border-t border-studio-border">
                    <a
                      href={`/personas/${member.id}`}
                      className="flex items-center gap-2.5 py-2 hover:bg-gray-50"
                    >
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold ${avatarColor(member.id)}`}
                      >
                        {initials(member.name)}
                      </span>
                      <span className="text-sm text-gray-900">{member.name}</span>
                      {member.family && (
                        <span className="text-xs text-gray-600">{member.family}</span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="text-sm font-bold text-gray-900">
              Services, {cohort.services.length}
            </h2>
            <ul className="mt-2 text-xs leading-[18px] text-gray-600">
              {cohort.services.map((service) => (
                <li key={service} className="border-t border-studio-border py-1.5">
                  {service}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
