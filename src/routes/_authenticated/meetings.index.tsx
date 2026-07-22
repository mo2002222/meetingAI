import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Plus, Search } from "lucide-react";
import { listMeetings } from "@/lib/meetings.functions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/meetings/")({
  head: () => ({
    meta: [
      { title: "Meetings — MeetSense" },
      { name: "description", content: "Search and filter all your meetings." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MeetingsIndex,
});

function MeetingsIndex() {
  const fetchList = useServerFn(listMeetings);
  const { data, isLoading } = useQuery({ queryKey: ["meetings"], queryFn: () => fetchList() });
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("all");

  const filtered = useMemo(() => {
    const list = data ?? [];
    return list.filter((m) => {
      const matchesQ = !q || m.title.toLowerCase().includes(q.toLowerCase()) ||
        (m.summary ?? "").toLowerCase().includes(q.toLowerCase());
      const matchesD = dept === "all" || m.department === dept;
      return matchesQ && matchesD;
    });
  }, [data, q, dept]);

  const depts = Array.from(new Set((data ?? []).map((m) => m.department))).filter(Boolean);

  return (
    <div className="max-w-6xl mx-auto p-6 md:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Meetings</h1>
          <p className="text-muted-foreground text-sm mt-1">{data?.length ?? 0} total</p>
        </div>
        <Button asChild><Link to="/new-meeting"><Plus className="h-4 w-4 mr-1" /> New meeting</Link></Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or summary…" className="pl-9" />
        </div>
        <Select value={dept} onValueChange={setDept}>
          <SelectTrigger className="w-48"><SelectValue placeholder="Department" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All departments</SelectItem>
            {depts.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-3">
        {isLoading && <div className="text-sm text-muted-foreground text-center py-12">Loading…</div>}
        {!isLoading && filtered.length === 0 && (
          <div className="text-center py-16 rounded-xl border border-dashed border-border">
            <FileText className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
            <div className="text-sm text-muted-foreground">No meetings match your filters.</div>
          </div>
        )}
        {filtered.map((m) => (
          <Link key={m.id} to="/meetings/$id" params={{ id: m.id }}
            className="block rounded-xl border border-border bg-card p-5 hover:border-primary/40 transition">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate">{m.title}</div>
                <div className="text-xs text-muted-foreground mt-0.5">{m.meeting_date} · {m.department} · {m.meeting_type}</div>
                {m.summary && <p className="text-sm text-muted-foreground mt-2 line-clamp-2">{m.summary}</p>}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}