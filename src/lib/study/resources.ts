import type { Concept } from "./analyze";
import type { Subject } from "./lexicon";

/**
 * Resource recommendations are STRUCTURED SEARCH LINKS built from the concept label only. No student
 * data (name, grades, school) is ever put in a URL, no third-party API is called from the server, and
 * hosts are restricted to a fixed allow-list. Each link says why it is relevant.
 */

export const ALLOWED_RESOURCE_HOSTS = ["www.youtube.com", "www.khanacademy.org", "www.google.com", "en.wikipedia.org"] as const;

export type ResourceProvider = "youtube" | "khan" | "openstax" | "owl" | "wikipedia";

export interface ResourceLink {
  conceptKey: string;
  conceptLabel: string;
  provider: ResourceProvider;
  providerName: string;
  title: string;
  url: string;
  why: string;
}

/** Keeps letters, digits, spaces and basic punctuation; collapses whitespace; caps length. */
export function cleanQuery(q: string): string {
  return q
    .replace(/[^\p{L}\p{N}\s'’.,:()+/-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

const enc = encodeURIComponent;

const KHAN_SUBJECTS: ReadonlySet<Subject> = new Set(["math", "science", "history", "economics", "cs"]);

export function buildResourcesForConcept(concept: Pick<Concept, "key" | "label" | "query" | "subject">, subject: Subject = concept.subject): ResourceLink[] {
  const q = cleanQuery(concept.query || concept.label);
  const base = { conceptKey: concept.key, conceptLabel: concept.label };
  const links: ResourceLink[] = [
    {
      ...base,
      provider: "youtube",
      providerName: "YouTube",
      title: `Video lessons: ${concept.label}`,
      url: `https://www.youtube.com/results?search_query=${enc(`${q} explained`)}`,
      why: `Search results for short video explanations of ${concept.label.toLowerCase()}. Pause and try the examples yourself before the answer appears.`,
    },
  ];
  if (KHAN_SUBJECTS.has(subject)) {
    links.push({
      ...base,
      provider: "khan",
      providerName: "Khan Academy",
      title: `Khan Academy: ${concept.label}`,
      url: `https://www.khanacademy.org/search?page_search_query=${enc(q)}`,
      why: "Free lessons and practice with instant feedback from a nonprofit, so you can check your understanding without a graded assignment.",
    });
  }
  if (subject === "english") {
    links.push({
      ...base,
      provider: "owl",
      providerName: "Purdue OWL",
      title: `Purdue OWL writing guide: ${concept.label}`,
      url: `https://www.google.com/search?q=${enc(`site:owl.purdue.edu ${q}`)}`,
      why: "Purdue's Online Writing Lab is a widely used university reference for essay structure, argument, and citation style.",
    });
  } else if (subject === "cs" || subject === "general") {
    links.push({
      ...base,
      provider: "wikipedia",
      providerName: "Wikipedia",
      title: `Overview: ${concept.label}`,
      url: `https://en.wikipedia.org/w/index.php?search=${enc(q)}`,
      why: "A quick overview with definitions and links to related ideas. Treat it as a starting point and confirm details in your course materials.",
    });
  } else {
    links.push({
      ...base,
      provider: "openstax",
      providerName: "OpenStax",
      title: `OpenStax textbook: ${concept.label}`,
      url: `https://www.google.com/search?q=${enc(`site:openstax.org ${q}`)}`,
      why: "OpenStax offers free, peer-reviewed college and high-school textbooks. This searches only openstax.org for the topic.",
    });
  }
  return links;
}

export function buildResources(concepts: Concept[], subject: Subject, limit = 8): ResourceLink[] {
  return concepts.slice(0, limit).flatMap((c) => buildResourcesForConcept(c, c.subject === "general" ? subject : c.subject));
}
