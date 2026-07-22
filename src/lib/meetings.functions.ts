import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const AnalysisSchema = z.object({
  summary: z.string(),
  discussion_points: z.array(z.string()),
  decisions: z.array(z.string()),
  risks: z.array(z.string()),
  open_questions: z.array(z.string()),
  followups: z.array(z.string()),
  action_items: z.array(
    z.object({
      task: z.string(),
      owner: z.string().nullable(),
      due_date: z.string().nullable(),
      priority: z.enum(["high", "medium", "low"]),
    }),
  ),
});

export type MeetingAnalysis = z.infer<typeof AnalysisSchema>;

const EMPTY_ANALYSIS: MeetingAnalysis = {
  summary: "",
  discussion_points: [],
  decisions: [],
  risks: [],
  open_questions: [],
  followups: [],
  action_items: [],
};

function toText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function toStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => toText(item)).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/\n|•|- /g)
      .map((item) => item.replace(/^\d+[.)]\s*/, "").trim())
      .filter(Boolean);
  }
  return [];
}

function uniqueLimit(items: string[], limit: number) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const cleaned = item.replace(/\s+/g, " ").trim();
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= limit) break;
  }
  return out;
}

function normalizePriority(value: unknown): "high" | "medium" | "low" {
  const normalized = String(value ?? "").toLowerCase();
  if (normalized.includes("high") || normalized.includes("urgent")) return "high";
  if (normalized.includes("low")) return "low";
  return "medium";
}

function toActionItems(value: unknown): MeetingAnalysis["action_items"] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === "string") {
        const task = item.trim();
        return task ? { task, owner: null, due_date: null, priority: "medium" as const } : null;
      }
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const task = toText(row.task ?? row.title ?? row.description ?? row.item);
      if (!task) return null;
      return {
        task,
        owner: toText(row.owner ?? row.assignee) || null,
        due_date: toText(row.due_date ?? row.dueDate ?? row.deadline) || null,
        priority: normalizePriority(row.priority),
      };
    })
    .filter((item): item is MeetingAnalysis["action_items"][number] => Boolean(item));
}

function getSentences(text: string) {
  return uniqueLimit(
    text
      .replace(/\s+/g, " ")
      .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
      ?.map((sentence) => sentence.trim()) ?? [],
    80,
  );
}

function fallbackAnalysis(transcript: string, title?: string, department?: string): MeetingAnalysis {
  const cleaned = transcript.replace(/\s+/g, " ").trim();
  const sentences = getSentences(cleaned);
  const lowerFilter = (pattern: RegExp, limit: number) => uniqueLimit(sentences.filter((sentence) => pattern.test(sentence)), limit);
  const discussion = lowerFilter(/\b(discuss|review|update|plan|priority|goal|roadmap|project|customer|client|timeline|budget|metric|launch|feature|team)\b/i, 8);
  const decisions = lowerFilter(/\b(decided|agreed|approved|confirmed|selected|chosen|resolved|signed off|go ahead|will proceed)\b/i, 8);
  const risks = lowerFilter(/\b(risk|blocker|blocked|issue|concern|delay|dependency|problem|challenge|miss|behind|escalat|uncertain)\b/i, 8);
  const openQuestions = uniqueLimit(sentences.filter((sentence) => sentence.includes("?") || /\b(question|clarify|unknown|need to know|whether|how should|who will)\b/i.test(sentence)), 8);
  const followups = lowerFilter(/\b(follow up|next step|need to|should|will|action|assign|send|schedule|prepare|share|review|confirm)\b/i, 8);
  const action_items = uniqueLimit(
    sentences.filter((sentence) => /\b(need to|will|should|action|assign|send|schedule|prepare|share|review|confirm|follow up)\b/i.test(sentence)),
    8,
  ).map((task) => ({ task, owner: null, due_date: null, priority: /\b(urgent|critical|asap|high priority|blocker|risk)\b/i.test(task) ? "high" as const : "medium" as const }));

  const summarySource = sentences.slice(0, 4).join(" ") || cleaned.slice(0, 600);
  const context = [title?.trim(), department?.trim()].filter(Boolean).join(" — ");
  return {
    summary: summarySource
      ? `${context ? `${context}: ` : ""}${summarySource}`
      : "Meeting content was processed, but only limited transcript text was available for summarization.",
    discussion_points: discussion.length ? discussion : uniqueLimit(sentences.slice(0, 8), 8),
    decisions,
    risks,
    open_questions: openQuestions,
    followups,
    action_items,
  };
}

function assertAnalysis(value: unknown, fallback: MeetingAnalysis = EMPTY_ANALYSIS): MeetingAnalysis {
  const parsed = AnalysisSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const discussionPoints = toStringList(source.discussion_points ?? source.discussionPoints ?? source.key_discussion_points);
  const decisions = toStringList(source.decisions ?? source.decisions_made);
  const risks = toStringList(source.risks ?? source.risks_blockers ?? source.blockers);
  const openQuestions = toStringList(source.open_questions ?? source.openQuestions ?? source.questions);
  const followups = toStringList(source.followups ?? source.follow_ups ?? source.followup_email ?? source.next_steps);
  const actionItems = toActionItems(source.action_items ?? source.actionItems ?? source.actions);
  const coerced = {
    summary: toText(source.summary) || fallback.summary,
    discussion_points: discussionPoints.length ? discussionPoints : fallback.discussion_points,
    decisions: decisions.length ? decisions : fallback.decisions,
    risks: risks.length ? risks : fallback.risks,
    open_questions: openQuestions.length ? openQuestions : fallback.open_questions,
    followups: followups.length ? followups : fallback.followups,
    action_items: actionItems.length ? actionItems : fallback.action_items,
  };
  const coercedParsed = AnalysisSchema.safeParse(coerced);
  if (coercedParsed.success) return coercedParsed.data;
  return {
    ...fallback,
    summary: fallback.summary || toText(source.summary),
  };
}

const GROQ_MODEL = "openai/gpt-oss-120b";

function mergeWithFallback(primary: MeetingAnalysis, fallback: MeetingAnalysis): MeetingAnalysis {
  return {
    summary: primary.summary?.trim() ? primary.summary : fallback.summary,
    discussion_points: primary.discussion_points.length ? primary.discussion_points : fallback.discussion_points,
    decisions: primary.decisions.length ? primary.decisions : fallback.decisions,
    risks: primary.risks.length ? primary.risks : fallback.risks,
    open_questions: primary.open_questions.length ? primary.open_questions : fallback.open_questions,
    followups: primary.followups.length ? primary.followups : fallback.followups,
    action_items: primary.action_items.length ? primary.action_items : fallback.action_items,
  };
}

const GROQ_TPM_BUDGET = 7_200;
const GROQ_WINDOW_MS = 62_000;
const GROQ_MAX_RETRIES = 4;

let groqWindowStartedAt = 0;
let groqReservedTokens = 0;
let groqQueue: Promise<unknown> = Promise.resolve();

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function estimateGroqTokens(messages: Array<{ role: string; content: string }>, maxCompletionTokens: number) {
  const promptChars = messages.reduce((total, message) => total + message.content.length + message.role.length, 0);
  return Math.ceil(promptChars / 4) + maxCompletionTokens + 200;
}

async function reserveGroqTokens(estimatedTokens: number) {
  const now = Date.now();
  if (!groqWindowStartedAt || now - groqWindowStartedAt >= GROQ_WINDOW_MS) {
    groqWindowStartedAt = now;
    groqReservedTokens = 0;
  }

  const tokenCost = Math.min(Math.max(estimatedTokens, 1), GROQ_TPM_BUDGET);
  if (groqReservedTokens + tokenCost > GROQ_TPM_BUDGET) {
    const delay = Math.max(0, GROQ_WINDOW_MS - (now - groqWindowStartedAt));
    await wait(delay);
    groqWindowStartedAt = Date.now();
    groqReservedTokens = 0;
  }

  groqReservedTokens += tokenCost;
}

function parseGroqRetryDelayMs(headers: Headers, body: string) {
  const retryAfter = Number(headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.ceil(retryAfter * 1000) + 1_500;
  const match = body.match(/try again in\s+([\d.]+)s/i);
  if (match) return Math.ceil(Number(match[1]) * 1000) + 1_500;
  return 62_000;
}

async function runQueuedGroqRequest<T>(estimatedTokens: number, request: () => Promise<T>) {
  const run = groqQueue.catch(() => undefined).then(async () => {
    await reserveGroqTokens(estimatedTokens);
    return request();
  });
  groqQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function groqChat(opts: {
  system?: string;
  user: string;
  responseFormat?: "text" | "json_object";
  maxCompletionTokens?: number;
}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY is not configured");
  const messages: Array<{ role: string; content: string }> = [];
  if (opts.system) messages.push({ role: "system", content: opts.system });
  messages.push({ role: "user", content: opts.user });
  const maxCompletionTokens = opts.maxCompletionTokens ?? 1_200;
  const body: Record<string, unknown> = {
    model: GROQ_MODEL,
    messages,
    temperature: 0.2,
    max_completion_tokens: maxCompletionTokens,
    top_p: 1,
    reasoning_effort: "medium",
  };
  // Note: `openai/gpt-oss-120b` on Groq rejects `response_format: json_object`
  // with a 400. We rely on the system prompt to enforce JSON-only output.

  const estimatedTokens = estimateGroqTokens(messages, maxCompletionTokens);
  for (let attempt = 0; attempt <= GROQ_MAX_RETRIES; attempt++) {
    const response = await runQueuedGroqRequest(estimatedTokens, async () => {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const text = await res.text().catch(() => "");
      return { res, text };
    });

    if (response.res.ok) {
      const json = JSON.parse(response.text) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return json.choices?.[0]?.message?.content ?? "";
    }

    if (response.res.status === 429 && attempt < GROQ_MAX_RETRIES) {
      const delay = parseGroqRetryDelayMs(response.res.headers, response.text);
      groqWindowStartedAt = 0;
      groqReservedTokens = 0;
      await wait(delay);
      continue;
    }

    if (response.res.status === 429) {
      throw new Error("The AI provider is still rate-limited. Please wait about a minute, then run the analysis again.");
    }

    if (response.res.status === 413) {
      throw new Error("This transcript section is too large for the AI provider. Try a shorter transcript or split the meeting into smaller recordings.");
    }

    const snippet = response.text?.slice(0, 400) ?? "";
    throw new Error(`AI request failed (${response.res.status}): ${snippet}`);
  }

  throw new Error("AI request failed. Please try again.");
}

export const analyzeMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { transcript: string; title?: string; department?: string }) => {
    if (!input?.transcript || input.transcript.trim().length < 20) {
      throw new Error("Transcript is too short to analyze.");
    }
    return input;
  })
  .handler(async ({ data }) => {
    const system = `You are an expert executive meeting analyst. Return ONLY valid JSON matching this exact TypeScript type, with no prose, code fences, or commentary:
{
  "summary": string,
  "discussion_points": string[],
  "decisions": string[],
  "risks": string[],
  "open_questions": string[],
  "followups": string[],
  "action_items": { "task": string, "owner": string | null, "due_date": string | null, "priority": "high" | "medium" | "low" }[]
}`;
    const label = `${data.title ? ` titled "${data.title}"` : ""}${
      data.department ? ` from the ${data.department} department` : ""
    }`;
    const rules = `Rules:
- Executive summary: Start with ONE short opening sentence stating what the meeting was generally about (its overall topic/purpose). Then add a blank line and 3-5 detailed sentences explaining the substance: what was discussed, decided, and what happens next. Format as: "<one-line overview>\n\n<detailed paragraph>".
- Discussion points: 4-8 bullets covering the meaningful topics.
- Decisions: clear declarative statements of what was decided (may be empty).
- Risks: concrete risks or blockers surfaced (may be empty).
- Open questions: unresolved questions requiring follow-up (may be empty).
- Follow-ups: recommended next steps or communications.
- Action items: extract every task with an owner and suggested due date (ISO YYYY-MM-DD) when inferable, plus priority high/medium/low. Use null when unknown.`;

    const sectionList = (content: string, heading: RegExp) => {
      const lines = content.replace(/```(?:json)?/gi, "").replace(/```/g, "").split("\n");
      const items: string[] = [];
      let collecting = false;
      for (const line of lines) {
        const trimmed = line.trim();
        const isHeading = /^#{0,4}\s*(summary|executive summary|discussion|key discussion|decisions?|risks?|blockers?|open questions?|questions?|follow[- ]?ups?|next steps?|action items?|actions?)\b/i.test(trimmed);
        if (heading.test(trimmed)) {
          collecting = true;
          const inline = trimmed.replace(heading, "").replace(/^[:\-–—\s]+/, "").trim();
          if (inline) items.push(inline);
          continue;
        }
        if (collecting && isHeading) break;
        if (collecting && trimmed) items.push(trimmed.replace(/^[-*•\d.)\s]+/, "").trim());
      }
      return uniqueLimit(items, 10);
    };

    const parseJson = (content: string, fallback: MeetingAnalysis): MeetingAnalysis => {
      const stripped = content
        .replace(/```(?:json)?/gi, "```")
        .replace(/```/g, "")
        .trim();
      const candidates = [content, stripped];
      for (const c of candidates) {
        try { return mergeWithFallback(assertAnalysis(JSON.parse(c), fallback), fallback); } catch {}
      }
      // Greedy: match from first { to last } (handles nested braces).
      for (const c of candidates) {
        const first = c.indexOf("{");
        const last = c.lastIndexOf("}");
        if (first !== -1 && last > first) {
          const slice = c.slice(first, last + 1);
          try { return mergeWithFallback(assertAnalysis(JSON.parse(slice), fallback), fallback); } catch {}
        }
      }
      const loose = assertAnalysis({
        summary: sectionList(stripped, /^#{0,4}\s*(summary|executive summary)\b[:\-–—\s]*/i).join(" ") || fallback.summary,
        discussion_points: sectionList(stripped, /^#{0,4}\s*(discussion|key discussion|key discussion points)\b[:\-–—\s]*/i),
        decisions: sectionList(stripped, /^#{0,4}\s*(decisions?|decisions made)\b[:\-–—\s]*/i),
        risks: sectionList(stripped, /^#{0,4}\s*(risks?|blockers?|risks & blockers)\b[:\-–—\s]*/i),
        open_questions: sectionList(stripped, /^#{0,4}\s*(open questions?|questions?)\b[:\-–—\s]*/i),
        followups: sectionList(stripped, /^#{0,4}\s*(follow[- ]?ups?|next steps?)\b[:\-–—\s]*/i),
        action_items: sectionList(stripped, /^#{0,4}\s*(action items?|actions?)\b[:\-–—\s]*/i),
      }, fallback);
      return (loose.summary || loose.discussion_points.length) ? mergeWithFallback(loose, fallback) : fallback;
    };

    // Chunk transcript and throttle calls to stay under Groq's 8k TPM on-demand limit.
    const CHUNK_SIZE = 6000;
    const transcript = data.transcript;
    const fullFallback = fallbackAnalysis(transcript, data.title, data.department);
    const chunks: string[] = [];
    for (let i = 0; i < transcript.length; i += CHUNK_SIZE) {
      chunks.push(transcript.slice(i, i + CHUNK_SIZE));
    }

    if (chunks.length === 1) {
      try {
        const content = await groqChat({
          system,
          user: `Analyze the following meeting${label} and produce structured output.\n\n${rules}\n\nTranscript:\n"""\n${chunks[0]}\n"""`,
          responseFormat: "json_object",
          maxCompletionTokens: 1_200,
        });
        return parseJson(content, fullFallback);
      } catch (error) {
        console.error("Meeting analysis provider failed; returning transcript-based result", error);
        return fullFallback;
      }
    }

    // Analyze each chunk, then merge.
    const partials: MeetingAnalysis[] = [];
    for (let idx = 0; idx < chunks.length; idx++) {
      const chunkFallback = fallbackAnalysis(chunks[idx], data.title, data.department);
      try {
        const content = await groqChat({
          system,
          user: `Analyze part ${idx + 1} of ${chunks.length} of a meeting${label}. Extract structured output for THIS segment only.\n\n${rules}\n\nTranscript segment:\n"""\n${chunks[idx]}\n"""`,
          responseFormat: "json_object",
          maxCompletionTokens: 900,
        });
        partials.push(parseJson(content, chunkFallback));
      } catch (error) {
        console.error(`Meeting analysis chunk ${idx + 1} failed; using transcript-based result`, error);
        partials.push(chunkFallback);
      }
    }

    const merged: MeetingAnalysis = {
      summary: "",
      discussion_points: [],
      decisions: [],
      risks: [],
      open_questions: [],
      followups: [],
      action_items: [],
    };
    for (const p of partials) {
      merged.discussion_points.push(...p.discussion_points);
      merged.decisions.push(...p.decisions);
      merged.risks.push(...p.risks);
      merged.open_questions.push(...p.open_questions);
      merged.followups.push(...p.followups);
      merged.action_items.push(...p.action_items);
    }

    // Final pass: consolidate summary from partial summaries (small payload).
    const summariesText = partials.map((p, i) => `Part ${i + 1}: ${p.summary}`).join("\n");
    try {
      const finalSummary = await groqChat({
        system: "You write executive meeting summaries. Return plain text only. Format: one short opening sentence stating what the meeting was generally about, then a blank line, then a detailed paragraph (3-5 sentences) explaining the substance.",
        user: `Combine these partial summaries of one meeting${label} into a single cohesive summary. Format as one opening overview sentence, blank line, then a detailed paragraph:\n\n${summariesText}`,
        maxCompletionTokens: 400,
      });
      merged.summary = finalSummary.trim() || fullFallback.summary;
    } catch (error) {
      console.error("Meeting summary consolidation failed; using merged partial summaries", error);
      merged.summary = uniqueLimit(partials.map((p) => p.summary).filter(Boolean), 4).join(" ") || fullFallback.summary;
    }
    merged.discussion_points = uniqueLimit(merged.discussion_points.length ? merged.discussion_points : fullFallback.discussion_points, 12);
    merged.decisions = uniqueLimit(merged.decisions.length ? merged.decisions : fullFallback.decisions, 12);
    merged.risks = uniqueLimit(merged.risks.length ? merged.risks : fullFallback.risks, 12);
    merged.open_questions = uniqueLimit(merged.open_questions.length ? merged.open_questions : fullFallback.open_questions, 12);
    merged.followups = uniqueLimit(merged.followups.length ? merged.followups : fullFallback.followups, 12);
    return assertAnalysis(merged, fullFallback);
  });

export const transcribeAudio = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const parsed = z.object({
      path: z.string(),
    }).parse(input);

    return parsed;
  })
  .handler(async ({ data }) => {
    const apiKey = process.env.GROQ_API_KEY;

    const supabaseUrl = process.env.SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

    if (!apiKey)
      throw new Error("Missing GROQ_API_KEY");

    if (!serviceKey)
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");

    const admin = createClient(
      supabaseUrl,
      serviceKey
    );

    const { data: audio, error } =
      await admin.storage
        .from("meeting-audio")
        .download(data.path);

    if (error || !audio) {
      throw new Error(
        "Unable to download uploaded audio."
      );
    }

    const buffer =
      await audio.arrayBuffer();

    const form = new FormData();

    form.append(
      "file",
      new File(
        [buffer],
        "audio.wav",
        {
          type: audio.type || "audio/wav",
        }
      )
    );

    form.append(
      "model",
      "whisper-large-v3-turbo"
    );

    form.append(
      "response_format",
      "json"
    );

    const response = await fetch(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: form,
      }
    );

    await admin.storage
      .from("meeting-audio")
      .remove([data.path]);

    if (!response.ok) {
      throw new Error(
        await response.text()
      );
    }

    const json = await response.json();

    return {
      text: json.text ?? "",
    };
  });

export const generateFollowupEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { meetingId: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: meeting, error } = await supabase
      .from("meetings")
      .select("*")
      .eq("id", data.meetingId)
      .maybeSingle();
    if (error || !meeting) throw new Error("Meeting not found");
    const { data: actions } = await supabase
      .from("action_items")
      .select("*")
      .eq("meeting_id", data.meetingId);

    const actionsText = (actions ?? [])
      .map((a) => `- ${a.task} (owner: ${a.owner ?? "TBD"}, due: ${a.due_date ?? "TBD"}, priority: ${a.priority})`)
      .join("\n");

    const text = await groqChat({
      user: `Draft a concise, professional follow-up email for the meeting below.
Include: greeting, one-paragraph recap, bullet list of decisions, bullet list of action items with owners and due dates, closing.
Keep it under 250 words. Use plain text.

Title: ${meeting.title}
Date: ${meeting.meeting_date}
Participants: ${(meeting.participants ?? []).join(", ")}

Summary:
${meeting.summary ?? ""}

Action items:
${actionsText || "(none)"}
`,
      maxCompletionTokens: 700,
    });

    await supabase.from("meetings").update({ followup_email: text }).eq("id", data.meetingId);
    return { email: text };
  });

const SaveInput = z.object({
  title: z.string().min(1),
  meeting_date: z.string(),
  participants: z.array(z.string()),
  department: z.string(),
  meeting_type: z.string(),
  transcript: z.string(),
  audio_url: z.string().nullable().optional(),
  analysis: AnalysisSchema,
});

export const saveMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SaveInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: meeting, error } = await supabase
      .from("meetings")
      .insert({
        user_id: userId,
        title: data.title,
        meeting_date: data.meeting_date,
        participants: data.participants,
        department: data.department,
        meeting_type: data.meeting_type,
        transcript: data.transcript,
        summary: data.analysis.summary,
        audio_url: data.audio_url ?? null,
      })
      .select("id")
      .single();
    if (error || !meeting) throw new Error(error?.message ?? "Failed to save meeting");

    const meetingId = meeting.id;

    if (data.analysis.action_items.length) {
      await supabase.from("action_items").insert(
        data.analysis.action_items.map((a) => ({
          meeting_id: meetingId,
          task: a.task,
          owner: a.owner,
          due_date: a.due_date,
          priority: a.priority,
          status: "pending",
        })),
      );
    }

    const insights: { meeting_id: string; category: string; content: string }[] = [];
    for (const c of data.analysis.decisions) insights.push({ meeting_id: meetingId, category: "decision", content: c });
    for (const c of data.analysis.risks) insights.push({ meeting_id: meetingId, category: "risk", content: c });
    for (const c of data.analysis.open_questions) insights.push({ meeting_id: meetingId, category: "question", content: c });
    for (const c of data.analysis.discussion_points) insights.push({ meeting_id: meetingId, category: "discussion", content: c });
    for (const c of data.analysis.followups) insights.push({ meeting_id: meetingId, category: "followup", content: c });
    if (insights.length) await supabase.from("meeting_insights").insert(insights);

    return { id: meetingId };
  });

export const listMeetings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("meetings")
      .select("id, title, meeting_date, department, meeting_type, summary, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const getMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const [meetingRes, actionsRes, insightsRes] = await Promise.all([
      supabase.from("meetings").select("*").eq("id", data.id).maybeSingle(),
      supabase.from("action_items").select("*").eq("meeting_id", data.id).order("created_at"),
      supabase.from("meeting_insights").select("*").eq("meeting_id", data.id).order("created_at"),
    ]);
    if (meetingRes.error || !meetingRes.data) throw new Error("Meeting not found");
    return {
      meeting: meetingRes.data,
      actionItems: actionsRes.data ?? [],
      insights: insightsRes.data ?? [],
    };
  });

export const updateActionItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; status?: "pending" | "completed"; task?: string; owner?: string | null; due_date?: string | null; priority?: "high" | "medium" | "low" }) => input)
  .handler(async ({ data, context }) => {
    const { id, ...updates } = data;
    const { error } = await context.supabase.from("action_items").update(updates).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getDashboardStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [meetingsRes, actionsRes] = await Promise.all([
      supabase.from("meetings").select("id, title, meeting_date, department, meeting_type, created_at").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("action_items").select("id, status, priority, due_date, meeting_id, task, owner"),
    ]);
    const meetings = meetingsRes.data ?? [];
    const actions = actionsRes.data ?? [];
    return {
      totalMeetings: meetings.length,
      totalActions: actions.length,
      pending: actions.filter((a) => a.status === "pending").length,
      completed: actions.filter((a) => a.status === "completed").length,
      byPriority: {
        high: actions.filter((a) => a.priority === "high").length,
        medium: actions.filter((a) => a.priority === "medium").length,
        low: actions.filter((a) => a.priority === "low").length,
      },
      recentMeetings: meetings.slice(0, 5),
      byDepartment: meetings.reduce<Record<string, number>>((acc, m) => {
        acc[m.department] = (acc[m.department] ?? 0) + 1;
        return acc;
      }, {}),
    };
  });

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { full_name: string }) => input)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("profiles")
      .update({ full_name: data.full_name })
      .eq("id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("profiles")
      .select("*")
      .eq("id", context.userId)
      .maybeSingle();
    return data;
  });