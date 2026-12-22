import type { stationPolicy as Policy } from "../../../../lib/agent-inbox/policy";

export function ProjectRules({ stationPolicy }: { stationPolicy: typeof Policy }) {
  return (
    <details className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5">
      <summary className="cursor-pointer font-medium">
        Project rules · {stationPolicy.project}
      </summary>
      <div className="mt-4 space-y-4 text-sm">
        <strong>Guidance for people and agents</strong>
        <ul className="list-disc space-y-2 pl-5">
          {stationPolicy.guidance.map((line) => <li key={line}>{line}</li>)}
        </ul>
        <dl className="divide-y divide-zinc-200 dark:divide-zinc-700 border-y border-zinc-200 dark:border-zinc-700">
          {stationPolicy.examples.map(({ request, response }) => (
            <div className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr]" key={request}>
              <dt className="font-semibold">{response}</dt>
              <dd>{request}</dd>
            </div>
          ))}
        </dl>
        <p><strong>Enforced controls</strong></p>
        <p>{stationPolicy.controls}</p>
      </div>
    </details>
  );
}
