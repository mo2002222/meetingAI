import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getDashboardStats } from "@/lib/meetings.functions";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics — MeetSense" },
      { name: "description", content: "Trends across your meetings and action items." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Analytics,
});

function Analytics() {
  const fn = useServerFn(getDashboardStats);
  const { data, isLoading } = useQuery({ queryKey: ["dashboard"], queryFn: () => fn() });

  const bars = [
    { label: "High", value: data?.byPriority.high ?? 0, color: "bg-red-500" },
    { label: "Medium", value: data?.byPriority.medium ?? 0, color: "bg-amber-500" },
    { label: "Low", value: data?.byPriority.low ?? 0, color: "bg-emerald-500" },
  ];
  const max = Math.max(1, ...bars.map((b) => b.value));

  const completion = data && data.totalActions > 0
    ? Math.round((data.completed / data.totalActions) * 100) : 0;

  return (
    <div className="max-w-5xl mx-auto p-6 md:p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Analytics</h1>
        <p className="text-muted-foreground text-sm mt-1">Meeting productivity at a glance</p>
      </div>

      {isLoading && <div className="text-sm text-muted-foreground">Loading…</div>}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6">
          <div className="text-sm text-muted-foreground">Action item completion</div>
          <div className="text-4xl font-bold mt-2">{completion}%</div>
          <div className="mt-4 h-2 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary transition-all" style={{ width: `${completion}%` }} />
          </div>
          <div className="text-xs text-muted-foreground mt-2">
            {data?.completed ?? 0} of {data?.totalActions ?? 0} completed
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-6">
          <div className="text-sm text-muted-foreground mb-4">Actions by priority</div>
          <div className="space-y-3">
            {bars.map((b) => (
              <div key={b.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span>{b.label}</span><span className="text-muted-foreground">{b.value}</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div className={`h-full ${b.color}`} style={{ width: `${(b.value / max) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}