"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { FamilyPerson } from "@/lib/family-view";

const inputClass =
  "w-full border border-studio-border rounded-md px-2 py-1.5 text-xs bg-white";

interface Props {
  familyId: string;
  candidates: FamilyPerson[];
  generations: Array<{ value: number; label: string }>;
  onAdd: (person: FamilyPerson, generation: number) => void;
}

/** Pick someone who already exists, or add a new person in place. */
export default function AddPerson({ familyId, candidates, generations, onAdd }: Props) {
  const [generation, setGeneration] = useState(0);
  const [open, setOpen] = useState(false);
  const [existingId, setExistingId] = useState("");
  const [name, setName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setOpen(false);
    setExistingId("");
    setName("");
    setDateOfBirth("");
    setError(null);
  };

  async function createNew() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/families/${familyId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, dateOfBirth }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error || "Failed to add person");
      return;
    }
    onAdd(data.person, generation);
    close();
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 border border-studio-border rounded-lg bg-white px-3.5 py-2 text-sm text-gray-900 hover:border-studio-accent"
      >
        <Plus size={14} strokeWidth={1} /> Add a person
      </button>
    );
  }

  return (
    <div className="w-[304px] border border-studio-border rounded-lg bg-white p-3 text-xs">
      <label className="block font-medium text-gray-700 mb-1" htmlFor="new-member-row">
        Row
      </label>
      <select
        id="new-member-row"
        className={`${inputClass} mb-3`}
        value={generation}
        onChange={(e) => setGeneration(Number(e.target.value))}
      >
        {generations.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <label className="block font-medium text-gray-700 mb-1" htmlFor="existing-person">
        Someone who already exists
      </label>
      <div className="flex gap-1.5">
        <select
          id="existing-person"
          className={inputClass}
          value={existingId}
          onChange={(e) => setExistingId(e.target.value)}
        >
          <option value="">Choose a person</option>
          {candidates.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
              {person.age !== null ? `, ${person.age}` : ""}
            </option>
          ))}
        </select>
        <button
          disabled={!existingId}
          onClick={() => {
            onAdd(candidates.find((person) => person.id === existingId)!, generation);
            close();
          }}
          className="px-2.5 rounded-md bg-studio-accent text-white disabled:opacity-40"
        >
          Add
        </button>
      </div>

      <p className="font-medium text-gray-700 mt-3 mb-1">Or someone new</p>
      <input
        aria-label="Full name"
        placeholder="Full name"
        className={inputClass}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <input
        aria-label="Date of birth"
        type="date"
        className={`${inputClass} mt-1.5`}
        value={dateOfBirth}
        onChange={(e) => setDateOfBirth(e.target.value)}
      />
      {error && <p className="text-red-700 mt-1.5">{error}</p>}
      <div className="flex justify-between mt-2">
        <button onClick={close} className="text-gray-500">
          Cancel
        </button>
        <button
          disabled={busy || name.trim().length < 2 || !dateOfBirth}
          onClick={createNew}
          className="px-2.5 py-1 rounded-md bg-studio-accent text-white disabled:opacity-40"
        >
          {busy ? "Adding..." : "Create and add"}
        </button>
      </div>
    </div>
  );
}
