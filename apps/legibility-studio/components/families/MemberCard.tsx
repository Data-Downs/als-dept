"use client";

import { useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import type { FamilyMember, ParentLink } from "@als/schemas";
import type { FamilyPerson } from "@/lib/family-view";
import { avatarColor, initials } from "./avatar";

const ROLES: ParentLink["role"][] = ["mother", "father", "parent"];
const TYPES: Array<[ParentLink["type"], string]> = [
  ["birth", "birth"],
  ["adopted", "adopted"],
  ["step", "step"],
  ["foster", "foster"],
  ["guardian", "guardian or kinship carer"],
];

const chipClass =
  "flex items-center gap-1 border border-studio-border rounded-lg px-2 py-1 text-xs leading-4 text-gray-700 bg-white";
const selectClass =
  "border border-studio-border rounded-md px-1.5 py-1 text-xs bg-white min-w-0";

interface Props {
  person: FamilyPerson | undefined;
  member: FamilyMember;
  workedOut: string[];
  parentLinks: ParentLink[];
  possibleParents: Array<{ id: string; name: string }>;
  onParentLinks: (links: ParentLink[]) => void;
  onLivesAtHome: (livesAtHome: boolean) => void;
  onRemove: () => void;
  note?: string;
}

export default function MemberCard({
  person,
  member,
  workedOut,
  parentLinks,
  possibleParents,
  onParentLinks,
  onLivesAtHome,
  onRemove,
  note,
}: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const name = person?.name ?? member.personId;
  const firstNameOf = (id: string) =>
    (possibleParents.find((parent) => parent.id === id)?.name ?? id).split(" ")[0];
  const update = (parent: string, updates: Partial<ParentLink>) => {
    onParentLinks(
      parentLinks.map((link) => (link.parent === parent ? { ...link, ...updates } : link)),
    );
    if (updates.parent) setEditing(updates.parent);
  };
  const unlinked = possibleParents.filter(
    (parent) => !parentLinks.some((link) => link.parent === parent.id),
  );
  const edited = parentLinks.find((link) => link.parent === editing);

  return (
    <div className="w-[304px] border border-studio-border rounded-lg bg-white px-2.5 py-2">
      <div className="flex items-center gap-2.5">
        <div
          className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0 ${avatarColor(member.personId)}`}
        >
          {initials(name)}
        </div>
        <a
          href={`/personas/${member.personId}`}
          className="text-sm font-medium text-gray-900 hover:underline truncate"
        >
          {name}
        </a>
        <span className="text-xs text-gray-500 flex-shrink-0">
          {person?.age !== null && person?.age !== undefined ? `Age ${person.age}` : ""}
        </span>
        <button
          aria-label={`Take ${name} out of this family`}
          onClick={onRemove}
          className="ml-auto p-1 text-gray-400 hover:text-red-600"
        >
          <X size={14} strokeWidth={1} />
        </button>
      </div>

      {note && <p className="mt-2 text-xs leading-[18px] text-blue-800">{note}</p>}

      {(parentLinks.length > 0 || unlinked.length > 0) && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {parentLinks.map((link) => (
            <button
              key={link.parent}
              aria-expanded={editing === link.parent}
              onClick={() => setEditing(editing === link.parent ? null : link.parent)}
              className={chipClass}
            >
              {firstNameOf(link.parent)}: {link.role}, {link.type}
              <ChevronDown size={12} strokeWidth={1} />
            </button>
          ))}
          {unlinked.length > 0 && (
            <button
              onClick={() => {
                onParentLinks([
                  ...parentLinks,
                  { child: member.personId, parent: unlinked[0].id, role: "parent", type: "birth" },
                ]);
                setEditing(unlinked[0].id);
              }}
              className={`${chipClass} border-dashed text-gray-500`}
            >
              <Plus size={12} strokeWidth={1} /> Parent
            </button>
          )}
        </div>
      )}

      {edited && (
        <div className="flex items-center gap-1 mt-1.5">
          <select
            aria-label={`A parent of ${name}`}
            className={`${selectClass} flex-1`}
            value={edited.parent}
            onChange={(e) => update(edited.parent, { parent: e.target.value })}
          >
            {[{ id: edited.parent, name: firstNameOf(edited.parent) }, ...unlinked].map(
              (parent) => (
                <option key={parent.id} value={parent.id}>
                  {parent.name.split(" ")[0]}
                </option>
              ),
            )}
          </select>
          <select
            aria-label="Mother, father or parent"
            className={selectClass}
            value={edited.role}
            onChange={(e) => update(edited.parent, { role: e.target.value as ParentLink["role"] })}
          >
            {ROLES.map((role) => (
              <option key={role}>{role}</option>
            ))}
          </select>
          <select
            aria-label="How they are a parent"
            className={`${selectClass} w-[84px]`}
            value={edited.type}
            onChange={(e) => update(edited.parent, { type: e.target.value as ParentLink["type"] })}
          >
            {TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            aria-label="Unlink this parent"
            onClick={() => {
              onParentLinks(parentLinks.filter((link) => link.parent !== edited.parent));
              setEditing(null);
            }}
            className="p-0.5 text-gray-400 hover:text-red-600"
          >
            <X size={12} strokeWidth={1} />
          </button>
        </div>
      )}

      {workedOut.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {workedOut.map((label) => (
            <span
              key={label}
              className="rounded px-1.5 py-0.5 text-[11px] leading-4 font-medium bg-blue-50 text-blue-800"
            >
              {label}
            </span>
          ))}
        </div>
      )}

      <label className="mt-2 flex items-center gap-1.5 text-[11px] text-gray-500">
        <input
          type="checkbox"
          checked={member.livesAtFamilyAddress}
          onChange={(e) => onLivesAtHome(e.target.checked)}
        />
        Lives at the family address
      </label>
    </div>
  );
}
