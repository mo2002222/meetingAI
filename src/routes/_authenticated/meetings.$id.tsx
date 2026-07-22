import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Copy, Download, Loader2, Mail } from "lucide-react";
import { generateFollowupEmail, getMeeting, updateActionItem } from "@/lib/meetings.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { downloadMeetingPdf } from "@/lib/pdf";

export const Route = createFileRoute("/_authenticated/meetings/$id")({
  head: () => ({
    meta: [
      { title: "Meeting — MeetSense" },
      { name: "description", content: "Meeting summary, action items, and insights." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MeetingDetail,
});

function MeetingDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const fetchOne = useServerFn(getMeeting);
  const updateItem = useServerFn(updateActionItem);
  const runEmail = useServerFn(generateFollowupEmail);

  const { data, isLoading } = useQuery({ queryKey: ["meeting", id], queryFn: () => fetchOne({ data: { id } }) });
  const [email, setEmail] = useState<string>("");
  const [emailLoading, setEmailLoading] = useState(false);

  const toggle = async (itemId: string, status: string) => {
    const next = status === "completed" ? "pending" : "completed";
    await updateItem({ data: { id: itemId, status: next } });
    qc.invalidateQueries({ queryKey: ["meeting", id] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const draftEmail = async () => {
    setEmailLoading(true);
    try {
      const res = await runEmail({ data: { meetingId: id } });
      setEmail(res.email);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally { setEmailLoading(false); }
  };

  if (isLoading) return <div className="p-8 text-center text-sm text-muted-foreground">Loading…</div>;
  if (!data) return <div className="p-8 text-center text-sm text-muted-foreground">Not found</div>;

  const { meeting, actionItems: actions, insights } = data;
  const group = (c: string) => insights.filter((i) => i.category === c);
  const section = (label: string, items: typeof insights) => items.length > 0 && (
    <div>
      <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide mb-2">{label}</h3>
      <ul className="space-y-1.5 text-sm">
        {items.map((i) => <li key={i.id} className="flex gap-2"><span className="text-primary">•</span><span>{i.content}</span></li>)}
      </ul>
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto p-6 md:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm"><Link to="/meetings"><ArrowLeft className="h-4 w-4 mr-1" /> Back</Link></Button>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => downloadMeetingPdf(meeting, actions, insights)}>
            <Download className="h-4 w-4 mr-1" /> PDF
          </Button>
          <Button size="sm" onClick={draftEmail} disabled={emailLoading}>
            {emailLoading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Mail className="h-4 w-4 mr-1" />}
            Follow-up email
          </Button>
        </div>
      </div>

      <div>
        <h1 className="text-3xl font-bold tracking-tight">{meeting.title}</h1>
        <div className="text-sm text-muted-foreground mt-1">
          {meeting.meeting_date} · {meeting.department} · {meeting.meeting_type}
        </div>
        {meeting.participants && meeting.participants.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {meeting.participants.map((p) => <Badge key={p} variant="secondary">{p}</Badge>)}
          </div>
        )}
      </div>

      {email && (
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold">Follow-up email draft</h2>
            <Button variant="ghost" size="sm" onClick={() => { navigator.clipboard.writeText(email); toast.success("Copied"); }}>
              <Copy className="h-3 w-3 mr-1" /> Copy
            </Button>
          </div>
          <Textarea value={email} onChange={(e) => setEmail(e.target.value)} rows={12} />
        </div>
      )}

      {meeting.summary && (
        <div className="rounded-xl border border-border bg-card p-6">
          <h2 className="font-semibold mb-2">Executive summary</h2>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{meeting.summary}</p>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="font-semibold mb-4">Action items ({actions.length})</h2>
        {actions.length === 0 && <div className="text-sm text-muted-foreground">No action items.</div>}
        <div className="space-y-2">
          {actions.map((a) => (
            <div key={a.id} className="flex items-start gap-3 rounded-lg border border-border p-3">
              <Checkbox checked={a.status === "completed"} onCheckedChange={() => toggle(a.id, a.status)} className="mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className={`text-sm ${a.status === "completed" ? "line-through text-muted-foreground" : ""}`}>{a.task}</div>
                <div className="flex flex-wrap gap-2 mt-1 text-xs text-muted-foreground">
                  {a.owner && <span>{a.owner}</span>}
                  {a.due_date && <span>· Due {a.due_date}</span>}
                </div>
              </div>
              <Badge variant={a.priority === "high" ? "destructive" : a.priority === "medium" ? "default" : "secondary"}>
                {a.priority}
              </Badge>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2 rounded-xl border border-border bg-card p-6">
        {section("Discussion", group("discussion"))}
        {section("Decisions", group("decision"))}
        {section("Risks", group("risk"))}
        {section("Open questions", group("question"))}
        {section("Follow-ups", group("followup"))}
      </div>
    </div>
  );
}