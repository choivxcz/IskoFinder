"use client";
import Link from "next/link";
import { useState } from "react";
import { GitMerge, X } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { Badge, Button, ErrorNote, Skeleton } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiError, api, useApi } from "@/lib/api";

type Rec = { id: number; title: string; provider: string; url: string; status: string; verification: string };
type Pair = { a: Rec; b: Rec; score: number; sameProvider: boolean | null; differingWords: string[] };

function Side({ r }: { r: Rec }) {
  return (
    <div className="min-w-0">
      <Link href={`/admin/review/${r.id}`} className="font-semibold text-ink hover:underline">{r.title}</Link>
      <p className="mt-0.5 truncate text-[13px] text-muted"><span className="font-mono">#{r.id}</span> · {r.provider || "Provider not stated"}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <Badge tone={r.verification === "VERIFIED" ? "green" : "gray"}>{r.verification === "VERIFIED" ? "Verified" : "Not verified"}</Badge>
        <Badge>Status: {r.status.toLowerCase()}</Badge>
      </div>
    </div>
  );
}

export default function DuplicatesPage() {
  const { data, error, reload, setData } = useApi<{ model: boolean; pairs: Pair[] }>("/admin/duplicates");
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  if (error) return <ErrorNote error={error} onRetry={reload} />;

  async function act(key: string, call: () => Promise<unknown>, done: string, p: Pair) {
    setBusy(key);
    try {
      await call();
      toast(done);
      // a merged-away record leaves every pair it was in
      setData({ ...data!, pairs: data!.pairs.filter((x) => x !== p && !(key.startsWith("m") && [x.a.id, x.b.id].includes(Number(key.split(":")[1])))) });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Something went wrong", "error");
    } finally {
      setBusy(null);
    }
  }
  const merge = (p: Pair, dup: Rec, keep: Rec) =>
    confirm(`Merge “${dup.title}” (#${dup.id}) into “${keep.title}” (#${keep.id})? Saves and tracked applications move over, and #${dup.id} stops showing to students.`) &&
    act(`m:${dup.id}`, () => api(`/admin/scholarships/${dup.id}/merge/${keep.id}`, { method: "POST" }), "Merged", p);

  return (
    <>
      <PageHeader kicker="Console · data quality" title="Possible duplicates"
        sub="IskolarFinder's built-in duplicate checker compares every live record and lists pairs that look like the same program. It only suggests: nothing is merged until you choose." />
      {!data ? <Skeleton className="h-64" /> : !data.model ? (
        <p className="rounded-md border border-line bg-wash px-4 py-3 text-sm text-muted">The duplicate model file is missing on this server, so no pairs can be checked.</p>
      ) : !data.pairs.length ? (
        <p className="rounded-md border border-line bg-surface px-4 py-8 text-center text-sm text-muted">No likely duplicates right now.</p>
      ) : (
        <>
          <p className="mb-3 text-[12.5px] text-muted"><span className="font-mono text-ink">{data.pairs.length}</span> pairs, most likely first. The percentage is the model&apos;s estimate, not a certainty: check both records before merging.</p>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {data.pairs.map((p) => (
              <li key={`${p.a.id}-${p.b.id}`} className="grid gap-4 px-4 py-4 lg:grid-cols-[1fr_1fr_auto] lg:items-start">
                <Side r={p.a} />
                <Side r={p.b} />
                <div className="flex flex-col gap-2 lg:w-56">
                  <p className="text-[13px]">
                    <span className="font-mono font-semibold text-ink">{Math.min(99, Math.round(p.score * 100))}%</span> <span className="text-muted">likely the same</span>
                    <span className="block text-[12px] text-muted">
                      {p.sameProvider === true ? "Same provider" : p.sameProvider === false ? "Different provider names" : "Provider missing on one"}
                      {p.differingWords.length ? ` · differ: ${p.differingWords.slice(0, 6).join(", ")}` : " · same title words"}
                    </span>
                  </p>
                  <Button size="sm" variant="secondary" loading={busy === `m:${p.b.id}`} onClick={() => merge(p, p.b, p.a)}><GitMerge className="size-4" />Keep #{p.a.id}, merge #{p.b.id}</Button>
                  <Button size="sm" variant="secondary" loading={busy === `m:${p.a.id}`} onClick={() => merge(p, p.a, p.b)}><GitMerge className="size-4" />Keep #{p.b.id}, merge #{p.a.id}</Button>
                  <Button size="sm" variant="ghost" loading={busy === `d:${p.a.id}-${p.b.id}`}
                    onClick={() => act(`d:${p.a.id}-${p.b.id}`, () => api(`/admin/duplicates/${p.a.id}/${p.b.id}/dismiss`, { method: "POST" }), "Marked as different programs", p)}>
                    <X className="size-4" />Not the same program
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
