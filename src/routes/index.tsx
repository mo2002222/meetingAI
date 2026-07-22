import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Brain, CheckCircle2, FileAudio, Sparkles, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MeetSense — AI Meeting Assistant" },
      { name: "description", content: "Turn every meeting into a crisp summary, action items, and a follow-up email — automatically." },
      { property: "og:title", content: "MeetSense — AI Meeting Assistant" },
      { property: "og:description", content: "Automatic summaries, action items, and follow-up emails for every meeting." },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="max-w-6xl mx-auto flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="h-5 w-5" />
            </div>
            <span className="font-semibold text-lg">MeetSense</span>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost"><Link to="/auth">Sign in</Link></Button>
            <Button asChild><Link to="/auth">Get started</Link></Button>
          </div>
        </div>
      </header>

      <section className="max-w-5xl mx-auto px-6 py-20 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-accent/40 px-3 py-1 text-xs font-medium text-accent-foreground mb-6">
          <Zap className="h-3 w-3" /> Powered by Lovable AI
        </div>
        <h1 className="text-4xl md:text-6xl font-bold tracking-tight">
          Meetings, distilled to <span className="text-primary">decisions</span>.
        </h1>
        <p className="mt-6 text-lg text-muted-foreground max-w-2xl mx-auto">
          Upload an audio recording or paste a transcript. MeetSense extracts the summary, decisions,
          risks, action items, and drafts your follow-up email — in seconds.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3 flex-wrap">
          <Button asChild size="lg">
            <Link to="/auth">Start free <ArrowRight className="h-4 w-4 ml-1" /></Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/auth">See dashboard</Link>
          </Button>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-6 pb-24 grid gap-6 md:grid-cols-3">
        {[
          { icon: FileAudio, title: "Audio or text", body: "Drop an mp3/wav/m4a or paste your transcript. We handle the rest." },
          { icon: Brain, title: "Structured insights", body: "Summary, decisions, risks, open questions, and follow-ups — every time." },
          { icon: CheckCircle2, title: "Action items that stick", body: "Owners, due dates, and priorities extracted automatically and tracked to done." },
        ].map((f) => {
          const Icon = f.icon;
          return (
            <div key={f.title} className="rounded-xl border border-border bg-card p-6">
              <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary mb-4">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="font-semibold mb-1">{f.title}</h3>
              <p className="text-sm text-muted-foreground">{f.body}</p>
            </div>
          );
        })}
      </section>

      <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} MeetSense
      </footer>
    </div>
  );
}
