import { avatarColor, initials } from "@/components/families/avatar";
import { ruleInWords, type CohortSummary } from "@/lib/cohort-store";

export default function CohortCard({ cohort }: { cohort: CohortSummary }) {
  const { members } = cohort;
  return (
    <div className="relative flex flex-col gap-3 border border-studio-border rounded-xl bg-white p-5 hover:shadow-md transition-shadow">
      <h3 className="text-sm font-bold text-gray-900">
        <a href={`/cohorts/${cohort.id}`} className="after:absolute after:inset-0">
          {cohort.name}
        </a>
      </h3>
      <p className="text-xs leading-[18px] text-gray-600">{cohort.definition}</p>
      {members.length > 0 ? (
        <div className="flex items-center gap-2.5">
          <div className="flex items-center">
            {members.slice(0, 6).map((member, i) => (
              <div
                key={member.id}
                className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold border-2 border-white ${avatarColor(member.id)} ${i > 0 ? "-ml-2.5" : ""}`}
              >
                {initials(member.name)}
              </div>
            ))}
          </div>
          <span className="text-xs text-gray-600">
            {members.length} {members.length === 1 ? "person" : "people"}
          </span>
        </div>
      ) : (
        <p className="border border-amber-200 bg-amber-50 rounded-lg px-3 py-2 text-xs leading-[18px] text-amber-800">
          <strong>Nobody yet.</strong> Needs someone who{" "}
          {ruleInWords(cohort.rule).join(", ")}.{" "}
          <a
            href={`/families/new?cohort=${cohort.id}`}
            className="relative z-10 font-semibold underline"
          >
            Generate a family
          </a>
        </p>
      )}
      <p className="text-xs text-gray-500">{cohort.services.length} services</p>
    </div>
  );
}
