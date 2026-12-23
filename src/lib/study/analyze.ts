import { decodeEntities, htmlToText, sanitizeLmsHtml } from "../sanitize";
import { detectSubject, findLexicon, type LexiconEntry, type Subject } from "./lexicon";

/**
 * Study analysis: turns the text the LMS already provided into a "What to review" checklist.
 *
 * Two kinds of concepts are kept strictly apart:
 *   - "stated":   the assignment's OWN text (title, description, rubric) says it.
 *   - "inferred": derived from surrounding material (module, course pages, syllabus, the student's
 *                 own past scores) — plausible, but the teacher didn't say it about THIS assignment.
 *
 * Hard boundary: this produces topics and study tips. It never generates answers, solutions,
 * essays or quiz content, and it never receives question text — only titles, descriptions, rubric
 * criteria, module titles and syllabus text.
 */

export interface StudyInput {
  assignment: {
    name: string;
    kind: string;
    /** Sanitized or raw HTML; it is (re)sanitized here. */
    descriptionHtml: string | null;
    rubric: { description: string; longDescription?: string | null; points?: number }[] | null;
    pointsPossible: number;
  };
  course: { name: string; code?: string | null };
  module?: { name: string; items: { title: string; type: string; url?: string | null }[] } | null;
  syllabusHtml?: string | null;
  /** The student's own graded work in this course, used to point at weaker areas. */
  pastWork?: { name: string; percent: number }[];
}

export type ConceptOrigin = "stated" | "inferred";
export type ConceptSource = "assignment" | "rubric" | "module" | "course-page" | "syllabus" | "your-past-work";

export interface Concept {
  /** Stable slug used to save "understood / needs review" progress. */
  key: string;
  label: string;
  origin: ConceptOrigin;
  source: ConceptSource;
  /** Why we think so, quoting the material it came from. */
  evidence: string;
  subject: Subject;
  /** Search phrase for resource links. */
  query: string;
  /** How to study it (never an answer). */
  tip: string;
}

export interface Requirement {
  text: string;
  source: "description" | "rubric";
  points?: number;
}

export interface InstructorResource {
  title: string;
  type: string;
  url: string | null;
}

export interface StudyAnalysis {
  subject: Subject;
  requirements: Requirement[];
  concepts: Concept[];
  syllabusReferences: string[];
  instructorResources: InstructorResource[];
  notice: string;
}

export const STUDY_NOTICE =
  "These are topics to review, not answers. Everything you submit must be your own work, following your teacher's academic-integrity rules.";

const DEFAULT_TIP = "Explain it in your own words, then try a couple of practice questions from your notes or textbook.";

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

// ---------------------------------------------------------------------------------------------
// Parsing the (sanitized) description into headed lists
// ---------------------------------------------------------------------------------------------

interface Section {
  heading: string | null;
  items: string[];
}

const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

export function parseSections(html: string): Section[] {
  const clean = sanitizeLmsHtml(html);
  const sections: Section[] = [{ heading: null, items: [] }];
  const re = /<(h[2-6])>([\s\S]*?)<\/\1>|<li>([\s\S]*?)<\/li>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    if (m[1]) sections.push({ heading: stripTags(m[2] ?? ""), items: [] });
    else {
      const text = stripTags(m[3] ?? "");
      if (text) sections.at(-1)?.items.push(text);
    }
  }
  return sections.filter((s) => s.items.length > 0);
}

const TOPIC_HEADING = /topic|objective|learning goal|covered|covers|study guide|skills|concepts?|outcomes|know|review/i;
const REQUIREMENT_HEADING = /requirement|include|must|deliverable|expect|instruction|prompt|criteria|checklist/i;

// Broad umbrella entries are dropped when a more specific entry matches the same text.
const BROAD = new Set(["quadratic-functions", "functions", "scientific-method", "arrays-lists", "graphs", "essay-organization"]);

function specificMatches(text: string): LexiconEntry[] {
  const hits = findLexicon(text);
  const specific = hits.filter((h) => !BROAD.has(h.id));
  return (specific.length > 0 ? specific : hits).slice(0, 2);
}

function toConcept(entry: LexiconEntry, origin: ConceptOrigin, source: ConceptSource, evidence: string): Concept {
  return {
    key: slugify(entry.label),
    label: entry.label,
    origin,
    source,
    evidence,
    subject: entry.subject,
    query: entry.query ?? entry.label,
    tip: entry.tip ?? DEFAULT_TIP,
  };
}

function freeConcept(label: string, origin: ConceptOrigin, source: ConceptSource, evidence: string, subject: Subject): Concept {
  const clean = label.replace(/[.;:]+$/, "").slice(0, 90);
  return { key: slugify(clean), label: clean, origin, source, evidence, subject, query: clean, tip: DEFAULT_TIP };
}

const quote = (s: string, n = 140) => `“${s.length > n ? `${s.slice(0, n - 1)}…` : s}”`;

function cleanModuleName(name: string): string {
  return name.replace(/^\s*(unit|chapter|week|weeks|part|module|section)\s*[\d–—-]*\s*[:.\-–—]?\s*/i, "").trim();
}

const NOT_A_TOPIC = /review|formula sheet|checklist|study guide|practice set|answers|handout|syllabus|welcome|overview/i;

// ---------------------------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------------------------

export function analyzeAssignment(input: StudyInput): StudyAnalysis {
  const { assignment: a, course } = input;
  const subject = detectSubject(course.name, course.code);
  const cleanDesc = sanitizeLmsHtml(a.descriptionHtml);
  const descText = htmlToText(cleanDesc);
  const sections = parseSections(cleanDesc);

  const concepts: Concept[] = [];
  const seen = new Set<string>();
  const add = (c: Concept) => {
    if (!c.key || seen.has(c.key)) return false;
    seen.add(c.key);
    concepts.push(c);
    return true;
  };

  // ---- Requirements: what the assignment literally asks for ----------------------------------
  const requirements: Requirement[] = [];
  for (const s of sections) {
    const isTopic = s.heading !== null && TOPIC_HEADING.test(s.heading) && !REQUIREMENT_HEADING.test(s.heading);
    if (isTopic) continue;
    for (const item of s.items) requirements.push({ text: item.slice(0, 200), source: "description" });
  }
  for (const r of a.rubric ?? []) {
    requirements.push({ text: r.longDescription ? `${r.description}: ${r.longDescription}` : r.description, source: "rubric", points: r.points });
  }

  // ---- STATED concepts ------------------------------------------------------------------------
  // 1) Bullets under a topic-style heading ("Topics on the test", "Objectives", ...)
  for (const s of sections) {
    if (!(s.heading !== null && TOPIC_HEADING.test(s.heading) && !REQUIREMENT_HEADING.test(s.heading))) continue;
    for (const item of s.items) {
      const hits = specificMatches(item);
      if (hits.length > 0) for (const h of hits) add(toConcept(h, "stated", "assignment", `Listed under “${s.heading}”: ${quote(item)}`));
      else add(freeConcept(item, "stated", "assignment", `Listed under “${s.heading}”.`, subject));
    }
  }
  // 2) Topics named anywhere in the title, description text or rubric
  const scanTargets: { text: string; source: ConceptSource; label: string }[] = [
    { text: a.name, source: "assignment", label: "the title" },
    { text: descText, source: "assignment", label: "the instructions" },
    ...(a.rubric ?? []).map((r) => ({ text: `${r.description} ${r.longDescription ?? ""}`, source: "rubric" as const, label: "the rubric" })),
  ];
  for (const t of scanTargets) {
    for (const h of specificMatches(t.text)) add(toConcept(h, "stated", t.source, `Mentioned in ${t.label}.`));
  }
  const statedCount = concepts.filter((c) => c.origin === "stated").length;
  if (statedCount > 8) {
    // Keep the most explicit (topic-list) items first, then trim.
    concepts.splice(8, statedCount - 8);
  }

  // ---- INFERRED concepts ----------------------------------------------------------------------
  const inferred: Concept[] = [];
  const addInferred = (c: Concept) => {
    if (inferred.length >= 8) return;
    if (add(c)) inferred.push(c);
  };

  if (input.module) {
    const topic = cleanModuleName(input.module.name);
    if (topic && !NOT_A_TOPIC.test(topic)) {
      const hit = specificMatches(topic)[0];
      addInferred(
        hit
          ? toConcept(hit, "inferred", "module", `This assignment is in the module ${quote(input.module.name)}.`)
          : freeConcept(topic, "inferred", "module", `This assignment is in the module ${quote(input.module.name)}.`, subject),
      );
    }
    for (const item of input.module.items) {
      if (item.type !== "page" || NOT_A_TOPIC.test(item.title)) continue;
      const hit = specificMatches(item.title)[0];
      addInferred(
        hit
          ? toConcept(hit, "inferred", "course-page", `A course page in the same module is titled ${quote(item.title)}.`)
          : freeConcept(item.title, "inferred", "course-page", `A course page in the same module is titled ${quote(item.title)}.`, subject),
      );
    }
  }

  const syllabusText = htmlToText(input.syllabusHtml ?? "");
  if ((a.kind === "final-exam" || a.kind === "test") && input.pastWork) {
    const weak = input.pastWork.filter((w) => w.percent < 80).sort((x, y) => x.percent - y.percent).slice(0, 4);
    for (const w of weak) {
      for (const h of specificMatches(w.name).slice(0, 1)) {
        addInferred(toConcept(h, "inferred", "your-past-work", `You scored ${Math.round(w.percent)}% on ${quote(w.name)}; worth another look.`));
      }
    }
  }

  const wantsSyllabusTopics = a.kind === "final-exam" || (a.kind === "test" && statedCount === 0);
  if (wantsSyllabusTopics && syllabusText) {
    for (const s of parseSections(input.syllabusHtml ?? "")) {
      for (const item of s.items) {
        for (const h of specificMatches(item)) addInferred(toConcept(h, "inferred", "syllabus", `The syllabus lists ${quote(item)}.`));
      }
    }
  }

  // ---- Syllabus references & instructor-provided resources ------------------------------------
  const kindWords: Record<string, string[]> = {
    "final-exam": ["final"],
    test: ["test", "exam", "midterm"],
    quiz: ["quiz"],
    project: ["project"],
    homework: ["homework", "lab report", "essay", "assignment"],
    discussion: ["discussion"],
  };
  const terms = [...(kindWords[a.kind] ?? []), ...concepts.filter((c) => c.origin === "stated").slice(0, 3).map((c) => c.label.toLowerCase())];
  const syllabusReferences = findSyllabusReferences(syllabusText, terms);

  const instructorResources: InstructorResource[] = (input.module?.items ?? [])
    .filter((i) => ["page", "file", "external-url"].includes(i.type))
    .slice(0, 10)
    .map((i) => ({ title: i.title, type: i.type, url: i.url ?? null }));

  return { subject, requirements: requirements.slice(0, 12), concepts, syllabusReferences, instructorResources, notice: STUDY_NOTICE };
}

/** Sentences/lines of the syllabus that mention one of the terms (max 3, trimmed). */
export function findSyllabusReferences(syllabusText: string, terms: string[]): string[] {
  if (!syllabusText || terms.length === 0) return [];
  const lower = terms.map((t) => t.toLowerCase());
  const lines = syllabusText
    .split(/\n+|(?<=[.!?])\s+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 15);
  const out: string[] = [];
  for (const line of lines) {
    const l = line.toLowerCase();
    if (lower.some((t) => l.includes(t)) && !out.includes(line)) out.push(line.length > 220 ? `${line.slice(0, 219)}…` : line);
    if (out.length >= 3) break;
  }
  return out;
}
