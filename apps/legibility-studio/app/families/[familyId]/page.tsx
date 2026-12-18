"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, TriangleAlert, X } from "lucide-react";
import {
  ageOn,
  checkFamilyRules,
  derivedRelationships,
  type Family,
  type ParentLink,
  type Partnership,
} from "@als/schemas";
import Breadcrumbs from "@/components/layout/Breadcrumbs";
import PageHeader from "@/components/ui/PageHeader";
import type { FamilyPerson } from "@/lib/family-view";
import { formatUsd } from "@/lib/generation-cost";
import MemberCard from "@/components/families/MemberCard";
import AddPerson from "@/components/families/AddPerson";

const PARTNERSHIP_TYPES: Array<[Partnership["type"], string]> = [
  ["married", "Married"],
  ["civil-partnership", "Civil partnership"],
  ["living-together", "Living together"],
  ["separated", "Separated"],
  ["divorced", "Divorced"],
  ["widowed", "Widowed"],
];

const GENERATION_NAMES: Record<string, string> = {
  "-2": "Great-grandparents",
  "-1": "Grandparents",
  "0": "Parents",
  "1": "Children",
  "2": "Grandchildren",
};

const selectClass =
  "border border-studio-border rounded-md px-2 py-1 text-xs bg-white";

export default function FamilyPage({
  params,
}: {
  params: Promise<{ familyId: string }>;
}) {
  const { familyId } = use(params);
  const [family, setFamily] = useState<Family | null>(null);
  const [saved, setSaved] = useState<Family | null>(null);
  const [people, setPeople] = useState<FamilyPerson[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newPair, setNewPair] = useState<[string, string]>(["", ""]);
  const [filling, setFilling] = useState<{ ids: string[]; at: number } | null>(null);
  const fillStarted = useRef(false);
  const [generated, setGenerated] = useState<{ adults: number; costUsd: number } | null>(null);

  // A family that has just been generated arrives with its adults holding the
  // basics only; each is filled in turn so that no single request runs long.
  useEffect(() => {
    if (!family || fillStarted.current) return;
    const query = new URLSearchParams(window.location.search);
    if (query.get("fill") !== "1") return;
    fillStarted.current = true;
    let costUsd = Number(query.get("spent")) || 0;
    let adults = 0;
    window.history.replaceState(null, "", window.location.pathname);
    const ids = family.members
      .map((member) => member.personId)
      .filter((id) => people.find((person) => person.id === id)?.thin);
    (async () => {
      for (let at = 0; at < ids.length; at++) {
        setFilling({ ids, at });
        const res = await fetch(`/api/personas/${encodeURIComponent(ids[at])}/fill`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        const data = await res.json().catch(() => ({}));
        costUsd += Number(data.cost?.costUsd ?? 0);
        if (res.ok) adults += 1;
        if (!res.ok) {
          const name = people.find((person) => person.id === ids[at])?.name ?? ids[at];
          setError(`${name} was not filled in: ${data.error || "the request failed"}`);
        }
      }
      setFilling(null);
      setGenerated({ adults, costUsd });
    })();
  }, [family, people]);

  useEffect(() => {
    fetch(`/api/families/${familyId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setFamily(data.family);
        setSaved(data.family);
        setPeople(data.people);
      })
      .catch((err) => setError(err.message || "Failed to load family"));
  }, [familyId]);

  const byId = useMemo(
    () => Object.fromEntries(people.map((person) => [person.id, person])),
    [people],
  );
  const problems = useMemo(
    () =>
      family
        ? checkFamilyRules(
            family,
            byId as unknown as Record<string, Record<string, unknown>>,
          )
        : [],
    [family, byId],
  );

  if (!family) {
    return (
      <p className={`text-sm ${error ? "text-red-700" : "text-gray-400"}`}>
        {error ?? "Loading..."}
      </p>
    );
  }

  const current = family;
  const nameOf = (id: string) => byId[id]?.name ?? id;
  const firstNameOf = (id: string) => nameOf(id).split(" ")[0];
  const memberIds = current.members.map((member) => member.personId);
  const generations = [...new Set(current.members.map((m) => m.generation))].sort(
    (a, b) => a - b,
  );
  const generationName = (generation: number) =>
    GENERATION_NAMES[String(generation)] ?? `Generation ${generation}`;
  const unsaved = JSON.stringify(current) !== JSON.stringify(saved);
  const change = (updates: Partial<Family>) => {
    setError(null);
    setFamily({ ...current, ...updates });
  };

  // Each row is grouped by whose parents its people are, so that it is clear
  // which side of the family a grandparent belongs to.
  function groupsIn(generation: number): Array<{ label: string | null; ids: string[] }> {
    const ids = current.members
      .filter((member) => member.generation === generation)
      .map((member) => member.personId);
    const groups = new Map<string, { label: string | null; ids: string[] }>();
    const inPartnership = (a: string, b: string) =>
      current.partnerships.some(
        ({ between }) => between.includes(a) && between.includes(b),
      );
    for (const id of ids) {
      const children = [
        ...new Set(
          current.parentLinks
            .filter((link) => link.parent === id)
            .map((link) => link.child),
        ),
      ].sort();
      const partnerGroup = [...groups.entries()].find(([, group]) =>
        group.ids.some((other) => inPartnership(id, other)),
      );
      const key =
        generation < 0 && children.length > 0
          ? children.join("+")
          : (partnerGroup?.[0] ?? (generation < 0 ? id : ""));
      const existing = groups.get(key) ?? partnerGroup?.[1];
      if (existing) {
        existing.ids.push(id);
        continue;
      }
      const viaRole = new Set(
        children.flatMap((child) =>
          current.parentLinks
            .filter((link) => link.parent === child)
            .map((link) => link.role),
        ),
      );
      const side =
        viaRole.size === 1 && viaRole.has("mother")
          ? " · maternal side"
          : viaRole.size === 1 && viaRole.has("father")
            ? " · paternal side"
            : "";
      groups.set(key, {
        label:
          generation < 0 && children.length > 0
            ? `${children.map(firstNameOf).join(" and ")}'s parents${side}`
            : null,
        ids: [id],
      });
    }
    return [...groups.values()];
  }

  // What this person is to everyone else, gathered by label:
  // "Paternal grandmother of Kit and Max".
  function workedOutFor(id: string): string[] {
    const byLabel = new Map<string, string[]>();
    for (const other of memberIds) {
      for (const { to, label } of derivedRelationships(current, other, nameOf)) {
        if (to === id) byLabel.set(label, [...(byLabel.get(label) ?? []), firstNameOf(other)]);
      }
    }
    return [...byLabel].map(
      ([label, names]) =>
        `${label[0].toUpperCase()}${label.slice(1)} of ${
          names.length < 2
            ? names.join("")
            : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
        }`,
    );
  }

  function realismSummary(): string {
    const parts: string[] = [];
    const youngestRow = Math.max(...current.members.map((m) => m.generation));
    const child = current.members.find(
      (m) =>
        m.generation === youngestRow &&
        current.parentLinks.some((link) => link.child === m.personId && link.type === "birth"),
    );
    const born = child && byId[child.personId]?.date_of_birth;
    if (child && born) {
      const ages = current.parentLinks
        .filter((link) => link.child === child.personId && link.type === "birth")
        .map((link) => byId[link.parent]?.date_of_birth)
        .filter((dob): dob is string => Boolean(dob))
        .map((dob) => ageOn(dob, new Date(born)));
      if (ages.length > 0) {
        parts.push(
          `${ages.length === 1 ? "their parent was" : "parents were"} ${ages.join(" and ")} when ${firstNameOf(child.personId)} was born`,
        );
      }
    }
    const atHome = current.members.filter((m) => m.livesAtFamilyAddress).length;
    parts.push(
      atHome === current.members.length
        ? "everyone lives at one address"
        : `${atHome} of ${current.members.length} live at the family address`,
    );
    const claimants = current.members.filter((m) =>
      byId[m.personId]?.benefits?.currentlyReceiving?.some((claim) => claim.type === "Child Benefit"),
    );
    if (claimants.length === 1) {
      parts.push(`Child Benefit is claimed once, by ${firstNameOf(claimants[0].personId)}`);
    }
    return `This family is realistic: ${parts.join(" · ")}.`;
  }

  async function save() {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/families/${familyId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ family: current }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Failed to save");
      return;
    }
    setSaved(current);
  }

  function addMember(person: FamilyPerson, generation: number) {
    if (!byId[person.id]) setPeople([...people, person]);
    change({
      members: [
        ...current.members,
        { personId: person.id, generation, livesAtFamilyAddress: true },
      ],
    });
  }

  function takeOut(id: string) {
    change({
      members: current.members.filter((member) => member.personId !== id),
      partnerships: current.partnerships.filter(
        ({ between }) => !between.includes(id),
      ),
      parentLinks: current.parentLinks.filter(
        (link) => link.child !== id && link.parent !== id,
      ),
    });
  }

  // Mother or father describes the parent, so a new link takes the role that
  // parent already has, and changing it on one child changes it on the others.
  const setLinks = (child: string, links: ParentLink[]) => {
    const others = current.parentLinks.filter((link) => link.child !== child);
    const before = current.parentLinks.filter((link) => link.child === child);
    const changed = new Map<string, ParentLink["role"]>();
    const next = links.map((link) => {
      const was = before.find((old) => old.parent === link.parent);
      if (was && was.role !== link.role) changed.set(link.parent, link.role);
      const known = others.find((other) => other.parent === link.parent);
      return was || !known ? link : { ...link, role: known.role };
    });
    change({
      parentLinks: [
        ...others.map((link) => ({
          ...link,
          role: changed.get(link.parent) ?? link.role,
        })),
        ...next,
      ],
    });
  };

  const setPartnership = (index: number, updates: Partial<Partnership>) =>
    change({
      partnerships: current.partnerships.map((partnership, i) =>
        i === index ? { ...partnership, ...updates } : partnership,
      ),
    });

  return (
    <>
      <Breadcrumbs
        items={[{ label: "Personas", href: "/personas" }, { label: current.name }]}
      />
      <PageHeader
        title={current.name}
        subtitle={[
          [current.address?.line_1, current.address?.city, current.address?.postcode]
            .filter(Boolean)
            .join(", "),
          `${current.members.length} ${current.members.length === 1 ? "person" : "people"}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <button
            onClick={save}
            disabled={!unsaved || saving}
            className="px-4 py-2 text-sm bg-studio-accent text-white rounded-lg hover:opacity-90 disabled:opacity-40"
          >
            {saving ? "Saving..." : unsaved ? "Save changes" : "Saved"}
          </button>
        }
      />

      {generated && (
        <div className="border border-green-200 rounded-lg bg-green-50 px-4 py-3 mb-4">
          <p className="text-sm text-green-800">
            Family generated
            {generated.adults > 0 &&
              ` and ${generated.adults} ${generated.adults === 1 ? "adult" : "adults"} filled in`}
            . {formatUsd(generated.costUsd)}.
          </p>
        </div>
      )}

      {filling && (
        <div className="border border-blue-200 rounded-lg bg-blue-50 px-4 py-3 mb-4">
          <p className="text-sm text-blue-800">
            Filling in {nameOf(filling.ids[filling.at])}, {filling.at + 1} of{" "}
            {filling.ids.length} {filling.ids.length === 1 ? "adult" : "adults"}. About a
            minute each. You can leave this page; anyone not reached stays as they are.
          </p>
        </div>
      )}

      {error && (
        <div className="border border-red-200 rounded-lg bg-red-50 px-4 py-3 mb-4">
          <p className="text-sm text-red-800">{error}</p>
        </div>
      )}

      <div className="border border-studio-border rounded-xl bg-white px-5">
        {generations.map((generation) => {
          const rowIds = current.members
            .filter((m) => m.generation === generation)
            .map((m) => m.personId);
          return (
            <section
              key={generation}
              className="flex gap-4 py-3.5 border-t border-studio-border first:border-t-0"
            >
              <h2 className="w-[100px] flex-shrink-0 pt-2 text-xs leading-4 font-semibold text-gray-500">
                {generationName(generation)}
              </h2>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap gap-4 items-start">
                  {groupsIn(generation).map((group) => (
                    <div key={group.ids.join("+")}>
                      {group.label && (
                        <p className="text-[11px] leading-4 font-semibold text-gray-700 mb-1.5">
                          {group.label}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-3 items-start">
                        {group.ids.map((id) => (
                          <MemberCard
                            key={id}
                            person={byId[id]}
                            member={current.members.find((m) => m.personId === id)!}
                            workedOut={workedOutFor(id)}
                            parentLinks={current.parentLinks.filter((link) => link.child === id)}
                            possibleParents={current.members
                              .filter((m) => m.generation < generation)
                              .map((m) => ({ id: m.personId, name: nameOf(m.personId) }))}
                            note={
                              filling && filling.ids.includes(id)
                                ? filling.ids.indexOf(id) === filling.at
                                  ? "Filling in…"
                                  : filling.ids.indexOf(id) > filling.at
                                    ? "Waiting"
                                    : undefined
                                : undefined
                            }
                            onParentLinks={(links) => setLinks(id, links)}
                            onLivesAtHome={(livesAtFamilyAddress) =>
                              change({
                                members: current.members.map((m) =>
                                  m.personId === id ? { ...m, livesAtFamilyAddress } : m,
                                ),
                              })
                            }
                            onRemove={() => takeOut(id)}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2 empty:hidden">
                  {current.partnerships.map((partnership, index) =>
                    rowIds.includes(partnership.between[0]) ? (
                      <span
                        key={index}
                        className="flex items-center gap-1 border border-studio-border rounded-lg pl-2 pr-1 py-0.5 text-xs text-gray-700"
                      >
                        {partnership.between.map(firstNameOf).join(" and ")}:
                        <select
                          aria-label={`How ${partnership.between.map(firstNameOf).join(" and ")} are partnered`}
                          className="bg-transparent text-xs py-0.5"
                          value={partnership.type}
                          onChange={(e) =>
                            setPartnership(index, {
                              type: e.target.value as Partnership["type"],
                            })
                          }
                        >
                          {PARTNERSHIP_TYPES.map(([value, label]) => (
                            <option key={value} value={value}>
                              {label.toLowerCase()}
                            </option>
                          ))}
                        </select>
                        <button
                          aria-label="Unlink this partnership"
                          onClick={() =>
                            change({
                              partnerships: current.partnerships.filter((_, i) => i !== index),
                            })
                          }
                          className="p-0.5 text-gray-400 hover:text-red-600"
                        >
                          <X size={12} strokeWidth={1} />
                        </button>
                      </span>
                    ) : null,
                  )}
                </div>
              </div>
            </section>
          );
        })}

        <div className="flex flex-wrap items-start gap-3 py-3.5 border-t border-studio-border">
          <AddPerson
            familyId={familyId}
            candidates={people.filter((person) => !memberIds.includes(person.id))}
            generations={[...new Set([-1, 0, 1, ...generations])]
              .sort((a, b) => a - b)
              .map((value) => ({ value, label: generationName(value) }))}
            onAdd={addMember}
          />
          {memberIds.length > 1 && (
            <span className="flex flex-wrap items-center gap-1.5 text-xs">
              {[0, 1].map((slot) => (
                <select
                  key={slot}
                  aria-label={slot === 0 ? "First partner" : "Second partner"}
                  className={selectClass}
                  value={newPair[slot]}
                  onChange={(e) => {
                    const pair = [...newPair] as [string, string];
                    pair[slot] = e.target.value;
                    setNewPair(pair);
                  }}
                >
                  <option value="">{slot === 0 ? "Partner" : "and partner"}</option>
                  {memberIds.map((id) => (
                    <option key={id} value={id}>
                      {nameOf(id)}
                    </option>
                  ))}
                </select>
              ))}
              <button
                disabled={!newPair[0] || !newPair[1] || newPair[0] === newPair[1]}
                onClick={() => {
                  change({
                    partnerships: [
                      ...current.partnerships,
                      { between: newPair, type: "married" },
                    ],
                  });
                  setNewPair(["", ""]);
                }}
                className="flex items-center gap-1 border border-studio-border rounded-lg bg-white px-3 py-2 text-sm text-gray-900 disabled:opacity-40"
              >
                <Plus size={14} strokeWidth={1} /> Add a partnership
              </button>
            </span>
          )}
        </div>
      </div>

      <div
        className={`flex items-start gap-2 rounded-lg px-4 py-3 mt-4 text-sm border ${
          problems.length === 0
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-amber-200 bg-amber-50 text-amber-900"
        }`}
      >
        {problems.length === 0 ? (
          <>
            <Check size={16} strokeWidth={1} className="mt-0.5 flex-shrink-0" />
            <span>{realismSummary()}</span>
          </>
        ) : (
          <>
            <TriangleAlert size={16} strokeWidth={1} className="mt-0.5 flex-shrink-0" />
            <ul>
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
