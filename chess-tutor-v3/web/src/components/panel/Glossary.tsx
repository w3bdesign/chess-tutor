import { useQuery } from "@tanstack/react-query";

import { api } from "../../api/client";
import { capitalize } from "../../lib/text";

/** "Words used": definitions for every term the visible explanations use (G). */
export default function Glossary({ terms }: { terms: string[] }) {
  const { data } = useQuery({ queryKey: ["glossary"], queryFn: api.glossary, staleTime: Infinity });
  const unique = [...new Set(terms)].filter((t) => data?.[t]);
  if (!data || unique.length === 0) return null;
  return (
    <section className="mt-5 border-t border-slate-200 pt-3">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Words used
      </h3>
      <dl className="space-y-2 text-sm">
        {unique.slice(0, 8).map((t) => (
          <div key={t}>
            <dt className="inline font-semibold">{capitalize(t)}: </dt>
            <dd className="inline text-slate-600">{data[t]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
