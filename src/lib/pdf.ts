import { jsPDF } from "jspdf";

type Meeting = {
  title: string;
  meeting_date: string;
  department: string;
  meeting_type: string;
  participants: string[] | null;
  summary: string | null;
};
type ActionItem = { task: string; owner: string | null; due_date: string | null; priority: string; status: string };
type Insight = { category: string; content: string };

export function downloadMeetingPdf(meeting: Meeting, actions: ActionItem[], insights: Insight[]) {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const marginX = 48;
  let y = 56;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - marginX * 2;

  const line = (text: string, size = 11, style: "normal" | "bold" = "normal") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    const wrapped = doc.splitTextToSize(text, contentWidth);
    for (const w of wrapped) {
      if (y > 740) {
        doc.addPage();
        y = 56;
      }
      doc.text(w, marginX, y);
      y += size * 1.35;
    }
  };

  line(meeting.title, 20, "bold");
  line(`${meeting.meeting_date} · ${meeting.department} · ${meeting.meeting_type}`, 10);
  y += 8;
  line("Participants", 12, "bold");
  line((meeting.participants ?? []).join(", ") || "—");
  y += 10;
  line("Executive Summary", 13, "bold");
  line(meeting.summary ?? "—");

  const grouped = (cat: string) => insights.filter((i) => i.category === cat);
  const section = (label: string, items: string[]) => {
    if (!items.length) return;
    y += 8;
    line(label, 12, "bold");
    for (const it of items) line(`• ${it}`);
  };
  section("Key Discussion Points", grouped("discussion").map((i) => i.content));
  section("Decisions", grouped("decision").map((i) => i.content));
  section("Risks", grouped("risk").map((i) => i.content));
  section("Open Questions", grouped("question").map((i) => i.content));
  section("Recommended Follow-ups", grouped("followup").map((i) => i.content));

  if (actions.length) {
    y += 10;
    line("Action Items", 13, "bold");
    for (const a of actions) {
      line(`• [${a.priority.toUpperCase()}] ${a.task}`);
      line(`   Owner: ${a.owner ?? "TBD"} · Due: ${a.due_date ?? "TBD"} · Status: ${a.status}`, 10);
    }
  }

  doc.save(`${meeting.title.replace(/[^a-z0-9]+/gi, "_")}.pdf`);
}