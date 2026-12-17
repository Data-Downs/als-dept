import { avatarColor, initials } from "./avatar";

export interface FamilySummary {
  id: string;
  name: string;
  city: string | null;
  members: Array<{ id: string; name: string; age: number | null; generation: number }>;
}

function headcount(members: FamilySummary["members"]): string {
  const children = members.filter((m) => m.age !== null && m.age < 18).length;
  const adults = members.length - children;
  const count = (n: number, one: string, many: string) =>
    n === 0 ? null : `${n} ${n === 1 ? one : many}`;
  return [count(adults, "adult", "adults"), count(children, "child", "children")]
    .filter(Boolean)
    .join(", ");
}

export default function FamilyCard({ family }: { family: FamilySummary }) {
  return (
    <a
      href={`/families/${family.id}`}
      className="block border border-studio-border rounded-xl bg-white p-5 hover:shadow-md transition-shadow"
    >
      <div className="flex items-center mb-3">
        {family.members.slice(0, 6).map((member, i) => (
          <div
            key={member.id}
            className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold border-2 border-white ${avatarColor(member.id)} ${i > 0 ? "-ml-2.5" : ""}`}
          >
            {initials(member.name)}
          </div>
        ))}
      </div>
      <h3 className="text-sm font-bold text-gray-900">{family.name}</h3>
      <p className="text-xs text-gray-500 mb-3">
        {[headcount(family.members), family.city].filter(Boolean).join(" · ")}
      </p>
      <ul className="text-xs leading-[18px] text-gray-600">
        {family.members.map((member) => (
          <li key={member.id}>
            {member.name}
            {member.age !== null && `, ${member.age}`}
          </li>
        ))}
      </ul>
    </a>
  );
}
