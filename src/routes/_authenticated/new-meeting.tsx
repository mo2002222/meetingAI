import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, FileAudio, FileText, Loader2, Save, Sparkles, Trash2 } from "lucide-react";
import { analyzeMeeting, saveMeeting, transcribeAudio, type MeetingAnalysis } from "@/lib/meetings.functions";
import { splitAudioIntoChunks } from "@/lib/audio-chunker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/new-meeting")({
  head: () => ({
    meta: [
      { title: "New meeting — MeetSense" },
      { name: "description", content: "Analyze a meeting audio or transcript with AI." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NewMeeting,
});

const DEPARTMENTS = ["Engineering", "Product", "Sales", "Marketing", "Executive", "Design", "Operations", "Other"];
const TYPES = ["Standup", "Strategy", "Client", "One-on-One", "Retro", "Planning", "All-hands"];

function NewMeeting() {
  const router = useRouter();
  const runAnalyze = useServerFn(analyzeMeeting);
  const runTranscribe = useServerFn(transcribeAudio);
  const runSave = useServerFn(saveMeeting);

  const [step, setStep] = useState(1);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [participantsText, setParticipantsText] = useState("");
  const [department, setDepartment] = useState("Engineering");
  const [meetingType, setMeetingType] = useState("Standup");

  const [inputMode, setInputMode] = useState<"transcript" | "audio">("transcript");
  const [transcript, setTranscript] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<MeetingAnalysis | null>(null);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");

  const participants = participantsText.split(",").map((s) => s.trim()).filter(Boolean);

  const friendlyError = (error: unknown) => {
    const message = error instanceof Error ? error.message : "Analysis failed";
    if (/rate-?limited|rate limit|429/i.test(message)) {
      return "AI is temporarily rate-limited. Please wait about a minute and run the analysis again.";
    }
    return message;
  };

  const step1Valid = title.trim() && date && department && meetingType;
  const step2Valid = inputMode === "transcript" ? transcript.trim().length > 40 : !!audioFile;

  const runPipeline = async () => {
    try {
      setAnalyzing(true);
      setProgress(2);
      setProgressLabel("Starting…");
      let text = transcript;
      if (inputMode === "audio" && audioFile) {
        const NEEDS_CHUNK = audioFile.size > 24 * 1024 * 1024;
        let chunks: File[] = [audioFile];
        if (NEEDS_CHUNK) {
          setProgressLabel("Preparing large audio (splitting into chunks)…");
          setProgress(5);
          try {
            chunks = await splitAudioIntoChunks(audioFile);
          } catch (err) {
            throw new Error(
              `Could not decode audio for chunking: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
        const parts: string[] = [];
        // Reserve 10% -> 80% of progress bar for transcription
        const transcribeStart = 10;
        const transcribeEnd = 80;
        for (let i = 0; i < chunks.length; i++) {
          setProgressLabel(
            chunks.length > 1
              ? `Transcribing chunk ${i + 1} of ${chunks.length}…`
              : "Transcribing audio…",
          );
          setProgress(
            Math.round(transcribeStart + ((i) / chunks.length) * (transcribeEnd - transcribeStart)),
          );
          const fileName =
    `uploads/${crypto.randomUUID()}.wav`;

const { error: uploadError } =
    await supabase.storage
        .from("meeting-audio")
        .upload(
            fileName,
            chunks[i],
            {
                upsert: false,
                contentType: chunks[i].type,
            }
        );

if (uploadError) {
    throw new Error(uploadError.message);
}

const res =
    await runTranscribe({
        data: {
            path: fileName,
        },
    });

parts.push(res.text);
          setProgress(
            Math.round(transcribeStart + ((i + 1) / chunks.length) * (transcribeEnd - transcribeStart)),
          );
        }
        text = parts.join("\n\n").trim();
        setTranscript(text);
      } else {
        setProgress(60);
      }
      setProgressLabel("Analyzing with AI…");
      setProgress((p) => Math.max(p, 82));
      const result = await runAnalyze({ data: { transcript: text, title, department } });
      setProgress(100);
      setProgressLabel("Done");
      setAnalysis(result);
      setStep(4);
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setAnalyzing(false);
    }
  };

  const doSave = async () => {
    if (!analysis) return;
    setSaving(true);
    try {
      const res = await runSave({
        data: {
          title,
          meeting_date: date,
          participants,
          department,
          meeting_type: meetingType,
          transcript,
          analysis,
        },
      });
      toast.success("Meeting saved");
      router.navigate({ to: "/meetings/$id", params: { id: res.id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6 md:p-8">
      <div className="flex items-center gap-3 mb-6">
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">New meeting</h1>
        <Badge variant="secondary">Step {step} of 4</Badge>
      </div>

      <div className="flex items-center gap-2 mb-8">
        {[1, 2, 3, 4].map((s) => (
          <div key={s} className={`h-1 flex-1 rounded ${step >= s ? "bg-primary" : "bg-muted"}`} />
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card p-6 space-y-6">
        {step === 1 && (
          <>
            <h2 className="font-semibold text-lg">Meeting details</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 md:col-span-2">
                <Label>Title</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Q4 planning review" />
              </div>
              <div className="space-y-2">
                <Label>Date</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Department</Label>
                <Select value={department} onValueChange={setDepartment}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{DEPARTMENTS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Meeting type</Label>
                <Select value={meetingType} onValueChange={setMeetingType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{TYPES.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label>Participants (comma-separated)</Label>
                <Input value={participantsText} onChange={(e) => setParticipantsText(e.target.value)} placeholder="Alice, Bob, Carol" />
              </div>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2 className="font-semibold text-lg">Content</h2>
            <div className="grid grid-cols-2 gap-2 max-w-sm">
              <Button variant={inputMode === "transcript" ? "default" : "outline"} onClick={() => setInputMode("transcript")}>
                <FileText className="h-4 w-4 mr-1" /> Transcript
              </Button>
              <Button variant={inputMode === "audio" ? "default" : "outline"} onClick={() => setInputMode("audio")}>
                <FileAudio className="h-4 w-4 mr-1" /> Audio
              </Button>
            </div>
            {inputMode === "transcript" ? (
              <Textarea rows={14} value={transcript} onChange={(e) => setTranscript(e.target.value)}
                placeholder="Paste the meeting transcript here…" />
            ) : (
              <div className="border-2 border-dashed border-border rounded-lg p-8 text-center">
                <input type="file" accept="audio/mpeg,audio/mp3,audio/wav,audio/x-m4a,audio/mp4,audio/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setAudioFile(f);
                  }} className="hidden" id="audio-input" />
                <label htmlFor="audio-input" className="cursor-pointer">
                  <FileAudio className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                  <div className="text-sm font-medium">{audioFile ? audioFile.name : "Click to select audio"}</div>
                  <div className="text-xs text-muted-foreground mt-1">.mp3, .wav, .m4a — large files auto-split & transcribed</div>
                </label>
                {audioFile && (
                  <Button variant="ghost" size="sm" className="mt-3" onClick={() => setAudioFile(null)}>
                    <Trash2 className="h-3 w-3 mr-1" /> Remove
                  </Button>
                )}
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <div className="text-center py-8 space-y-4">
            <div className="grid h-16 w-16 place-items-center rounded-full bg-primary/10 text-primary mx-auto">
              {analyzing ? <Loader2 className="h-8 w-8 animate-spin" /> : <Sparkles className="h-8 w-8" />}
            </div>
            <h2 className="text-xl font-semibold">
              {analyzing ? `${progress}%` : "Ready to analyze"}
            </h2>
            {analyzing ? (
              <div className="max-w-md mx-auto space-y-2">
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-500 ease-out"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-sm text-muted-foreground">{progressLabel}</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                We'll process the content and extract structured insights.
              </p>
            )}
            <Button onClick={runPipeline} disabled={analyzing} size="lg">
              {analyzing ? "Analyzing…" : "Run AI analysis"}
            </Button>
          </div>
        )}

        {step === 4 && analysis && (
          <ReviewEditor
            analysis={analysis}
            onChange={setAnalysis}
          />
        )}

        <div className="flex items-center justify-between pt-4 border-t border-border">
          <Button variant="outline" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1 || analyzing || saving}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          {step < 3 && (
            <Button onClick={() => setStep((s) => s + 1)}
              disabled={(step === 1 && !step1Valid) || (step === 2 && !step2Valid)}>
              Next <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          )}
          {step === 4 && (
            <Button onClick={doSave} disabled={saving}>
              <Save className="h-4 w-4 mr-1" /> {saving ? "Saving…" : "Save meeting"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function ReviewEditor({ analysis, onChange }: { analysis: MeetingAnalysis; onChange: (a: MeetingAnalysis) => void }) {
  const set = <K extends keyof MeetingAnalysis>(k: K, v: MeetingAnalysis[K]) => onChange({ ...analysis, [k]: v });
  const editList = (key: "discussion_points" | "decisions" | "risks" | "open_questions" | "followups", label: string) => (
    <div className="space-y-2">
      <Label>{label}</Label>
      {analysis[key].map((item, i) => (
        <div key={i} className="flex gap-2">
          <Input value={item} onChange={(e) => {
            const next = [...analysis[key]]; next[i] = e.target.value; set(key, next);
          }} />
          <Button variant="ghost" size="icon" onClick={() => set(key, analysis[key].filter((_, j) => j !== i))}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => set(key, [...analysis[key], ""])}>+ Add</Button>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label>Executive summary</Label>
        <Textarea rows={5} value={analysis.summary} onChange={(e) => set("summary", e.target.value)} />
      </div>
      {editList("discussion_points", "Key discussion points")}
      {editList("decisions", "Decisions")}
      {editList("risks", "Risks")}
      {editList("open_questions", "Open questions")}
      {editList("followups", "Recommended follow-ups")}
      <div className="space-y-2">
        <Label>Action items</Label>
        <div className="space-y-3">
          {analysis.action_items.map((a, i) => (
            <div key={i} className="grid gap-2 md:grid-cols-[1fr_140px_140px_120px_auto] border border-border rounded-lg p-3">
              <Input value={a.task} onChange={(e) => {
                const next = [...analysis.action_items]; next[i] = { ...a, task: e.target.value }; set("action_items", next);
              }} placeholder="Task" />
              <Input value={a.owner ?? ""} onChange={(e) => {
                const next = [...analysis.action_items]; next[i] = { ...a, owner: e.target.value || null }; set("action_items", next);
              }} placeholder="Owner" />
              <Input type="date" value={a.due_date ?? ""} onChange={(e) => {
                const next = [...analysis.action_items]; next[i] = { ...a, due_date: e.target.value || null }; set("action_items", next);
              }} />
              <Select value={a.priority} onValueChange={(v) => {
                const next = [...analysis.action_items]; next[i] = { ...a, priority: v as "high" | "medium" | "low" }; set("action_items", next);
              }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="ghost" size="icon" onClick={() =>
                set("action_items", analysis.action_items.filter((_, j) => j !== i))
              }><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() =>
          set("action_items", [...analysis.action_items, { task: "", owner: null, due_date: null, priority: "medium" }])
        }>+ Add action item</Button>
      </div>
    </div>
  );
}