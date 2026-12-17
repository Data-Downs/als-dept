"use client";

import { X } from "lucide-react";

interface DynamicListProps<T> {
  items: T[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  onChange: (index: number, item: T) => void;
  renderItem: (
    item: T,
    index: number,
    onChange: (item: T) => void,
  ) => React.ReactNode;
  addLabel?: string;
  bare?: boolean;
}

export default function DynamicList<T>({
  items,
  onAdd,
  onRemove,
  onChange,
  renderItem,
  addLabel = "Add item",
  bare = false,
}: DynamicListProps<T>) {
  return (
    <div className={bare ? "space-y-2" : "space-y-3"}>
      {items.map((item, i) => (
        <div
          key={i}
          className={
            bare
              ? "flex items-start gap-1"
              : "flex items-start gap-1 border border-govuk-mid-grey rounded p-3 bg-white"
          }
        >
          <div className="flex-1 min-w-0">
            {renderItem(item, i, (updated) => onChange(i, updated))}
          </div>
          <button
            type="button"
            onClick={() => onRemove(i)}
            aria-label="Remove"
            className="flex h-[38px] w-[38px] shrink-0 items-center justify-center text-gray-600 hover:text-red-700"
          >
            <X size={18} strokeWidth={1} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={onAdd}
        className="text-sm text-govuk-blue hover:underline"
      >
        + {addLabel}
      </button>
    </div>
  );
}
