import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, CheckCircle2, Clock, FileText, Plus, TrendingUp } from "lucide-react";
import { getDashboardStats } from "@/lib/meetings.functions";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — MeetSense" },
      { name: "description", content: "Overview of meetings, action items, and priorities." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const fetchStats = useServerFn(getDashboardStats);
  const router = useRouter();
  const { data, isLoading } = useQuery({ queryKey: ["dashboard"], queryFn: () => fetchStats() });

  const stats = [
    { label: "Total meetings", value: data?.totalMeetings ?? 0, icon: FileText, color: "text-primary bg-primary/10" },
    { label: "Action items pending", value: data?.pending ?? 0, icon: Clock, color: "text-amber-600 bg-amber-500/10" },
    { label: "Action items completed", value: data?.completed ?? 0, icon: CheckCircle2, color: "text-emerald-600 bg-emerald-500/10" },
    { label: "High priority", value: data?.byPriority.high ?? 0, icon: TrendingUp, color: "text-red-600 bg-red-500/10" },
  ];

  return (
    <div className="max-w-6xl mx-auto p-6 md:p-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground text-sm mt-1">Your meeting intelligence at a glance</p>
        </div>
        <Button asChild>
          <Link to="/new-meeting"><Plus className="h-4 w-4 mr-1" /> New meeting</Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="rounded-xl border border-border bg-card p-5">
              <div className={`grid h-9 w-9 place-items-center rounded-lg mb-3 ${s.color}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div className="text-2xl font-bold">{isLoading ? "—" : s.value}</div>
              <div className="text-xs text-muted-foreground mt-0.5">{s.label}</div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="font-semibold">Recent meetings</h2>
          <Button variant="ghost" size="sm" asChild><Link to="/meetings">View all <ArrowRight className="h-3 w-3 ml-1" /></Link></Button>
        </div>
        <div className="divide-y divide-border">
          {isLoading && <div className="p-8 text-center text-sm text-muted-foreground">Loading…</div>}
          {!isLoading && (data?.recentMeetings ?? []).length === 0 && (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No meetings yet. <Link to="/new-meeting" className="text-primary hover:underline">Create your first</Link>.
            </div>
          )}
          {(data?.recentMeetings ?? []).map((m) => (
            <button
              key={m.id}
              onClick={() => router.navigate({ to: "/meetings/$id", params: { id: m.id } })}
              className="w-full text-left p-5 hover:bg-accent/40 transition"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium truncate">{m.title}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {m.meeting_date} · {m.department} · {m.meeting_type}
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}