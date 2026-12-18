// PDF and DOCX plan exports, built in the browser. The libraries are imported only when a user asks
// for a file, so they never weigh on the first load.
import { groupIndian, sharePct } from "@/domain/format";
import type { Plan } from "@/domain/plan";
import { downloadBlob, today } from "./download";

const TITLE = "Media plan draft";
const SUBTITLE = "SpendOptix inventory explorer";

const NOTES = [
  "Reach in filters = monthly users of the property's largest matching screen, times the modelled share of them inside the filters. Audience splits are estimates; each row carries the lowest confidence among the inputs it uses.",
  "Combined reach adds properties, so people who use several are counted more than once. Unique people lie between the largest single reach and the sum.",
  "Impressions = budget ÷ CPM × 1,000. They are ad views, not people. Floors are estimates (no property publishes them).",
  "Every value, its method, confidence and sources are in the explorer's detail view and on its Methodology page.",
];

/** jsPDF's built-in fonts cover Latin-1 only: spell out the symbols they cannot draw. */
function pdfSafe(s: string): string {
  return s
    .replace(/₹\s?/g, "Rs ")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/≈/g, "~")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\n -ÿ–—…•]/g, "");
}

const pctText = sharePct;

function tableRows(plan: Plan, rupee: string): string[][] {
  return plan.rows.map((r) => [
    r.name,
    r.environments,
    groupIndian(r.reach),
    pctText(r.targetShare),
    `${rupee}${groupIndian(r.cpm)}`,
    `${rupee}${groupIndian(r.floor)}`,
    plan.budget ? `${rupee}${groupIndian(r.budget)}` : "–",
    plan.budget ? groupIndian(r.impressions) : "–",
    r.confidence,
  ]);
}

const HEAD = ["Property", "Environment", "Reach in filters", "Target %", "CPM", "Floor (est.)", "Budget", "Impressions", "Reach confidence"];

function summaryLines(plan: Plan, rupee: string, dataVersion: string): string[] {
  const lines = [
    `Prepared ${today()} · data ${dataVersion}`,
    `Filters: ${plan.filters.length ? plan.filters.join("; ") : "none (all properties)"}`,
    `Combined reach ${groupIndian(plan.combinedReach)} (may overlap) · unique people between ${groupIndian(plan.uniqueMin)} and ${groupIndian(plan.uniqueMax)}`,
  ];
  if (plan.budget) {
    lines.push(
      `Budget ${rupee}${groupIndian(plan.budget)}, split ${plan.allocation === "equal" ? "equally" : "by reach"}: ${groupIndian(plan.impressions)} impressions at rate card, up to ${groupIndian(plan.impressionsAtFloor)} at estimated floors`,
    );
  }
  if (plan.outside.length) lines.push(`Shortlisted but outside these filters (left out): ${plan.outside.join(", ")}`);
  return lines;
}

export async function exportPlanPdf(plan: Plan, dataVersion: string): Promise<void> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const margin = 40;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(TITLE, margin, 50);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(SUBTITLE, margin, 68);
  let y = 92;
  for (const line of summaryLines(plan, "Rs ", dataVersion)) {
    const wrapped = doc.splitTextToSize(pdfSafe(line), 760) as string[];
    doc.text(wrapped, margin, y);
    y += wrapped.length * 14 + 2;
  }
  autoTable(doc, {
    startY: y + 6,
    head: [HEAD],
    body: tableRows(plan, "Rs ").map((row) => row.map(pdfSafe)),
    styles: { fontSize: 9, cellPadding: 4 },
    headStyles: { fillColor: [27, 92, 196] },
    margin: { left: margin, right: margin },
  });
  const after = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
  let wy = after + 24;
  const pageH = doc.internal.pageSize.getHeight();
  const ensure = (h: number) => {
    if (wy + h > pageH - margin) {
      doc.addPage();
      wy = 50;
    }
  };
  doc.setFont("helvetica", "bold");
  ensure(20);
  doc.text("Why each property is in the plan", margin, wy);
  wy += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  for (const r of plan.rows) {
    const wrapped = doc.splitTextToSize(pdfSafe(`${r.name}: ${r.why}`), 760) as string[];
    ensure(wrapped.length * 12 + 4);
    doc.text(wrapped, margin, wy);
    wy += wrapped.length * 12 + 4;
  }
  wy += 8;
  doc.setFont("helvetica", "bold");
  ensure(20);
  doc.text("How to read these numbers", margin, wy);
  wy += 16;
  doc.setFont("helvetica", "normal");
  for (const n of NOTES) {
    const wrapped = doc.splitTextToSize(pdfSafe(`• ${n}`), 760) as string[];
    ensure(wrapped.length * 12 + 4);
    doc.text(wrapped, margin, wy);
    wy += wrapped.length * 12 + 4;
  }
  downloadBlob(doc.output("blob"), `spendoptix-plan-${today()}.pdf`);
}

export async function exportPlanDocx(plan: Plan, dataVersion: string): Promise<void> {
  const d = await import("docx");
  const { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, HeadingLevel, WidthType } = d;
  const cell = (text: string, bold = false) =>
    new TableCell({ children: [new Paragraph({ children: [new TextRun({ text, bold, size: 18 })] })] });
  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({ tableHeader: true, children: HEAD.map((h) => cell(h, true)) }), ...tableRows(plan, "₹").map((row) => new TableRow({ children: row.map((c) => cell(c)) }))],
  });
  const doc = new Document({
    creator: SUBTITLE,
    title: TITLE,
    sections: [
      {
        children: [
          new Paragraph({ text: TITLE, heading: HeadingLevel.TITLE }),
          new Paragraph({ text: SUBTITLE }),
          ...summaryLines(plan, "₹", dataVersion).map((l) => new Paragraph({ text: l })),
          new Paragraph({ text: "" }),
          table,
          new Paragraph({ text: "Why each property is in the plan", heading: HeadingLevel.HEADING_2 }),
          ...plan.rows.map((r) => new Paragraph({ children: [new TextRun({ text: `${r.name}: `, bold: true }), new TextRun(r.why)] })),
          new Paragraph({ text: "How to read these numbers", heading: HeadingLevel.HEADING_2 }),
          ...NOTES.map((n) => new Paragraph({ text: n, bullet: { level: 0 } })),
        ],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `spendoptix-plan-${today()}.docx`);
}
