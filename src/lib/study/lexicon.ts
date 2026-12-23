/**
 * A small, curated topic lexicon. The MVP deliberately avoids paid AI/search APIs: topics are found
 * by matching these patterns against text the LMS already gave the student (assignment text, rubric,
 * module titles, syllabus). Each entry supplies a canonical label (so the same concept has the same
 * key across assignments) and a search phrase used to build resource links.
 *
 * Extending coverage = adding rows here. Nothing in this file contains answers or course content.
 */

export type Subject = "math" | "science" | "history" | "english" | "cs" | "economics" | "psychology" | "general";

export interface LexiconEntry {
  id: string;
  label: string;
  subject: Subject;
  pattern: RegExp;
  /** Search phrase for learning resources (defaults to the label). */
  query?: string;
  /** How to practise it (a study TIP, never an answer). */
  tip?: string;
}

const L = (id: string, label: string, subject: Subject, pattern: RegExp, extra: Partial<LexiconEntry> = {}): LexiconEntry => ({ id, label, subject, pattern, ...extra });

const MATH_TIP = "Work a few practice problems of this type from your notes or textbook, then check your steps against a worked example.";
const SCI_TIP = "Explain the process out loud in your own words, then sketch or label a diagram from memory.";
const WRITE_TIP = "Re-read the rubric, then outline your approach before drafting.";
const CS_TIP = "Trace a small example by hand and be able to state the time complexity.";

export const LEXICON: LexiconEntry[] = [
  // ---- Math ---------------------------------------------------------------------------------
  L("systems-equations", "Systems of equations", "math", /\bsystems? of (linear )?equations?\b|\bsubstitution\b.*\belimination\b|\belimination\b/i, { query: "solving systems of equations substitution elimination", tip: MATH_TIP }),
  L("linear-inequalities", "Linear inequalities", "math", /\b(linear )?inequalit(y|ies)\b/i, { query: "graphing linear inequalities", tip: MATH_TIP }),
  L("exponent-rules", "Laws of exponents", "math", /\bexponent(s| rules| laws)?\b|\blaws of exponents\b/i, { query: "laws of exponents", tip: MATH_TIP }),
  L("logarithms", "Logarithms", "math", /\blogarithm(s|ic)?\b|\blogs\b/i, { query: "logarithms properties", tip: MATH_TIP }),
  L("factoring", "Factoring quadratics", "math", /\bfactor(ing)?\b/i, { query: "factoring quadratic equations", tip: MATH_TIP }),
  L("quadratic-formula", "The quadratic formula", "math", /\bquadratic formula\b/i, { query: "quadratic formula", tip: MATH_TIP }),
  L("discriminant", "The discriminant", "math", /\bdiscriminant\b/i, { query: "discriminant quadratic number of solutions", tip: MATH_TIP }),
  L("completing-square", "Completing the square", "math", /\bcompleting the square\b/i, { query: "completing the square", tip: MATH_TIP }),
  L("parabolas", "Graphing parabolas", "math", /\bparabola(s)?\b|\bvertex( form)?\b|\baxis of symmetry\b/i, { query: "graphing parabolas vertex form", tip: MATH_TIP }),
  L("quadratic-functions", "Quadratic functions", "math", /\bquadratic(s| functions?| equations?)?\b/i, { query: "quadratic functions", tip: MATH_TIP }),
  L("complex-numbers", "Complex numbers", "math", /\bcomplex numbers?\b|\bimaginary unit\b/i, { query: "complex numbers imaginary unit", tip: MATH_TIP }),
  L("polynomial-division", "Polynomial division", "math", /\bpolynomial (long )?division\b|\bsynthetic division\b|\blong division of polynomials\b/i, { query: "polynomial long division synthetic division", tip: MATH_TIP }),
  L("functions", "Functions and their graphs", "math", /\bfunctions? and (their )?graphs?\b|\blinear functions?\b/i, { query: "functions and graphs", tip: MATH_TIP }),
  L("trigonometry", "Trigonometric ratios", "math", /\btrig(onometr(y|ic))?\b|\bsine\b|\bcosine\b/i, { query: "trigonometric ratios", tip: MATH_TIP }),
  L("derivatives", "Derivatives", "math", /\bderivatives?\b|\bdifferentiation\b/i, { query: "derivatives calculus", tip: MATH_TIP }),
  L("integrals", "Integrals", "math", /\bintegral(s)?\b|\bintegration\b/i, { query: "integrals calculus", tip: MATH_TIP }),
  L("descriptive-stats", "Descriptive statistics", "math", /\bdescriptive statistics\b|\bmean, median\b|\bstandard deviation\b/i, { query: "descriptive statistics mean median standard deviation", tip: MATH_TIP }),
  L("probability", "Probability", "math", /\bprobabilit(y|ies)\b/i, { query: "probability basics", tip: MATH_TIP }),
  L("normal-distribution", "The normal distribution", "math", /\bnormal distribution\b|\bz-?scores?\b/i, { query: "normal distribution z-scores", tip: MATH_TIP }),
  L("confidence-intervals", "Confidence intervals", "math", /\bconfidence intervals?\b/i, { query: "confidence intervals statistics", tip: MATH_TIP }),
  L("hypothesis-testing", "Hypothesis testing and p-values", "math", /\bhypothesis test(ing|s)?\b|\bp-?values?\b|\bnull (and alternative )?hypothes[ie]s\b|\btype (i|1) (and|or) type (ii|2)\b/i, { query: "hypothesis testing p-value", tip: MATH_TIP }),
  L("regression", "Regression and correlation", "math", /\bregression\b|\bcorrelation\b/i, { query: "linear regression correlation", tip: MATH_TIP }),

  // ---- Science ------------------------------------------------------------------------------
  L("cell-structure", "Cell structure and organelles", "science", /\bcell structure\b|\borganelles?\b|\bcell theory\b/i, { query: "cell structure organelles", tip: SCI_TIP }),
  L("microscopy", "Microscopy", "science", /\bmicroscop(y|e|es)\b/i, { query: "using a light microscope magnification", tip: SCI_TIP }),
  L("osmosis-diffusion", "Osmosis and diffusion", "science", /\bosmosis\b|\bdiffusion\b/i, { query: "osmosis and diffusion", tip: SCI_TIP }),
  L("membrane-transport", "Membranes and transport", "science", /\bmembrane(s)?\b|\bactive transport\b|\bpassive transport\b/i, { query: "cell membrane transport", tip: SCI_TIP }),
  L("enzymes", "Enzymes and activation energy", "science", /\benzyme(s)?\b|\bcatalase\b|\bactive site\b|\bdenatur/i, { query: "enzymes active site temperature ph", tip: SCI_TIP }),
  L("photosynthesis", "Photosynthesis", "science", /\bphotosynthesis\b|\bcalvin cycle\b|\blight[- ]dependent\b|\bchloroplast(s)?\b/i, { query: "photosynthesis light reactions calvin cycle", tip: SCI_TIP }),
  L("cellular-respiration", "Cellular respiration", "science", /\bcellular respiration\b|\bglycolysis\b|\bkrebs\b|\belectron transport\b/i, { query: "cellular respiration glycolysis krebs cycle", tip: SCI_TIP }),
  L("atp", "ATP and energy transfer", "science", /\batp\b|\benergy transfer\b/i, { query: "ATP energy currency of the cell", tip: SCI_TIP }),
  L("scientific-method", "Hypotheses and variables", "science", /\bhypothes[ie]s\b|\bindependent variable\b|\bdependent variable\b|\bvariables?\b|\bscientific method\b|\bcontrols?\b/i, { query: "scientific method variables hypothesis", tip: SCI_TIP }),
  L("lab-report", "Lab report structure", "science", /\blab(oratory)? report\b/i, { query: "how to write a lab report", tip: WRITE_TIP }),
  L("error-analysis", "Sources of error", "science", /\bsources? of error\b|\berror analysis\b/i, { query: "sources of error in experiments", tip: SCI_TIP }),
  L("data-graphs", "Graphing data", "science", /\bgraph (of|the|your)\b|\bdata table\b|\breaction rate\b/i, { query: "graphing experimental data", tip: SCI_TIP }),

  // ---- History ------------------------------------------------------------------------------
  L("declaration", "The Declaration of Independence", "history", /\bdeclaration of independence\b/i, { query: "Declaration of Independence summary", tip: WRITE_TIP }),
  L("articles-confederation", "Articles of Confederation", "history", /\barticles of confederation\b/i, { query: "Articles of Confederation weaknesses", tip: WRITE_TIP }),
  L("constitution", "Making the Constitution", "history", /\bconstitution(al)?\b|\bconstitutional convention\b/i, { query: "US Constitution constitutional convention", tip: WRITE_TIP }),
  L("federalists", "Federalists vs. Anti-Federalists", "history", /\bfederalists?\b|\banti-?federalists?\b|\bfederalist papers\b/i, { query: "Federalists vs Anti-Federalists", tip: WRITE_TIP }),
  L("bill-of-rights", "The Bill of Rights", "history", /\bbill of rights\b/i, { query: "Bill of Rights amendments", tip: WRITE_TIP }),
  L("early-republic", "Hamilton, Jefferson and the early republic", "history", /\bhamilton\b|\bjefferson\b|\blouisiana purchase\b|\bwar of 1812\b|\bearly republic\b/i, { query: "Hamilton vs Jefferson early republic", tip: WRITE_TIP }),
  L("market-revolution", "The Market Revolution", "history", /\bmarket revolution\b/i, { query: "Market Revolution 1800s US history", tip: WRITE_TIP }),
  L("primary-source", "Analyzing primary sources", "history", /\bprimary sources?\b|\bsourcing\b|\bpoint of view\b|\bintended audience\b|\breliability\b/i, { query: "how to analyze a primary source (sourcing, context, point of view)", tip: WRITE_TIP }),
  L("dbq", "Writing a document-based essay (DBQ)", "history", /\bdbq\b|\bdocument-based\b/i, { query: "how to write a DBQ essay thesis and evidence", tip: WRITE_TIP }),

  // ---- English / writing ---------------------------------------------------------------------
  L("thesis", "Writing a thesis statement", "english", /\bthesis\b|\barguable claim\b|\bdefensible\b/i, { query: "how to write a strong thesis statement", tip: WRITE_TIP }),
  L("close-reading", "Close reading and textual evidence", "english", /\bclose reading\b|\btextual evidence\b|\bquotations?\b/i, { query: "close reading and using textual evidence", tip: WRITE_TIP }),
  L("theme-symbolism", "Theme and symbolism", "english", /\bsymbol(ism|s)?\b|\bmotifs?\b|\btheme(s)?\b/i, { query: "analyzing theme and symbolism in literature", tip: WRITE_TIP }),
  L("rhetorical-analysis", "Rhetorical analysis", "english", /\brhetorical\b|\bethos\b|\bpathos\b|\blogos\b/i, { query: "rhetorical analysis ethos pathos logos", tip: WRITE_TIP }),
  L("narrator", "Narrator and point of view", "english", /\bnarrator\b|\bunreliable\b/i, { query: "narrator reliability point of view literature", tip: WRITE_TIP }),
  L("american-dream", "The American Dream in literature", "english", /\bamerican dream\b/i, { query: "the American Dream theme in The Great Gatsby", tip: WRITE_TIP }),
  L("mla", "MLA formatting and citations", "english", /\bmla\b|\bworks cited\b/i, { query: "MLA format works cited", tip: WRITE_TIP }),
  L("apa", "APA formatting and citations", "english", /\bapa(-style)?\b/i, { query: "APA style citation basics", tip: WRITE_TIP }),
  L("essay-organization", "Organizing an essay", "english", /\borganization\b|\bessay structure\b|\bparagraph structure\b/i, { query: "essay organization paragraph structure", tip: WRITE_TIP }),

  // ---- Computer science ----------------------------------------------------------------------
  L("big-o", "Big-O and algorithm analysis", "cs", /\bbig[- ]?o\b|\balgorithm analysis\b|\btime complexity\b|\bcomplexity analysis\b/i, { query: "Big-O notation time complexity", tip: CS_TIP }),
  L("arrays-lists", "Arrays and linked lists", "cs", /\blinked lists?\b|\bdynamic array\b|\barrays?\b/i, { query: "linked list vs array data structures", tip: CS_TIP }),
  L("stacks-queues", "Stacks and queues", "cs", /\bstacks?\b.*\bqueues?\b|\bstacks? and queues\b/i, { query: "stacks and queues data structures", tip: CS_TIP }),
  L("bst", "Binary search trees", "cs", /\bbinary search trees?\b|\bbst\b|\btree traversals?\b/i, { query: "binary search tree insert search traversal", tip: CS_TIP }),
  L("hash-tables", "Hash tables and collisions", "cs", /\bhash (tables?|functions?)\b|\bcollision(s)?\b|\bload factor\b|\bopen addressing\b|\bchaining\b/i, { query: "hash tables collision handling chaining open addressing", tip: CS_TIP }),
  L("graphs", "Graph traversal (BFS and DFS)", "cs", /\bgraph(s)?\b.*\b(traversal|bfs|dfs)\b|\bbfs\b|\bdfs\b|\badjacency list\b|\bgraph representations?\b/i, { query: "graph traversal BFS DFS adjacency list", tip: CS_TIP }),
  L("shortest-path", "Dijkstra's shortest-path algorithm", "cs", /\bdijkstra\b|\bshortest[- ]path\b/i, { query: "Dijkstra's algorithm explained", tip: CS_TIP }),
  L("heaps", "Heaps and priority queues", "cs", /\bpriority queues?\b|\bbinary heap\b|\bheaps?\b/i, { query: "binary heap priority queue", tip: CS_TIP }),
  L("sorting", "Sorting algorithms", "cs", /\bsorting\b|\bmerge ?sort\b|\bquick ?sort\b/i, { query: "sorting algorithms compared", tip: CS_TIP }),
  L("recursion", "Recursion", "cs", /\brecursi(on|ve)\b/i, { query: "recursion explained", tip: CS_TIP }),

  // ---- Economics -----------------------------------------------------------------------------
  L("supply-demand", "Supply and demand", "economics", /\bsupply and demand\b|\bmarket equilibrium\b/i, { query: "supply and demand equilibrium", tip: MATH_TIP }),
  L("elasticity", "Elasticity", "economics", /\belasticit(y|ies)\b/i, { query: "price elasticity of demand total revenue", tip: MATH_TIP }),
  L("opportunity-cost", "Opportunity cost", "economics", /\bopportunity costs?\b/i, { query: "opportunity cost", tip: SCI_TIP }),
  L("comparative-advantage", "Comparative advantage", "economics", /\bcomparative advantage\b/i, { query: "comparative advantage and trade", tip: MATH_TIP }),
  L("consumer-choice", "Consumer choice and marginal utility", "economics", /\bconsumer choice\b|\bmarginal utility\b|\bbudget constraints?\b/i, { query: "marginal utility budget constraint consumer choice", tip: MATH_TIP }),
  L("costs", "Costs of production", "economics", /\bcosts? of production\b|\bmarginal cost\b|\bshort-run and long-run costs\b/i, { query: "costs of production marginal cost average total cost", tip: MATH_TIP }),
  L("perfect-competition", "Perfect competition and profit maximization", "economics", /\bperfect(ly)? competit(ion|ive)\b|\bprofit maximi[sz]ation\b|\bshutdown rule\b/i, { query: "perfect competition profit maximization", tip: MATH_TIP }),
  L("monopoly", "Monopoly and market power", "economics", /\bmonopol(y|ies)\b|\boligopoly\b|\bprice discrimination\b|\bmarket power\b/i, { query: "monopoly oligopoly market structures", tip: MATH_TIP }),
  L("externalities", "Externalities and market failures", "economics", /\bexternalit(y|ies)\b|\bpublic goods?\b|\bmarket failures?\b|\bprice controls?\b/i, { query: "externalities and market failure", tip: MATH_TIP }),

  // ---- Psychology ----------------------------------------------------------------------------
  L("research-methods", "Research methods and design", "psychology", /\bresearch methods?\b|\bindependent and dependent variables\b|\bconfounds?\b|\bsample and design\b|\bpeer-reviewed\b/i, { query: "psychology research methods variables confounds", tip: SCI_TIP }),
  L("piaget", "Piaget's stages of cognitive development", "psychology", /\bpiaget\b|\bcognitive development\b/i, { query: "Piaget stages of cognitive development", tip: SCI_TIP }),
  L("attachment", "Attachment and Erikson's stages", "psychology", /\battachment\b|\berikson\b|\bsocial development\b/i, { query: "attachment theory Erikson psychosocial stages", tip: SCI_TIP }),
  L("personality", "Personality theories (Big Five)", "psychology", /\bpersonality\b|\bbig five\b|\bpsychodynamic\b/i, { query: "Big Five personality traits psychodynamic theory", tip: SCI_TIP }),
  L("disorders", "Psychological disorders", "psychology", /\bdisorders?\b|\banxiety\b|\bmood disorders?\b/i, { query: "anxiety and mood disorders psychology", tip: SCI_TIP }),
  L("learning-memory", "Learning and memory", "psychology", /\bmemory\b|\bclassical conditioning\b|\boperant\b|\blearning theor/i, { query: "classical vs operant conditioning memory", tip: SCI_TIP }),
];

export function findLexicon(text: string): LexiconEntry[] {
  return LEXICON.filter((e) => e.pattern.test(text));
}

export function detectSubject(courseName: string, courseCode?: string | null): Subject {
  const t = `${courseName} ${courseCode ?? ""}`.toLowerCase();
  if (/\b(math|algebra|calculus|geometry|trig|statistic|stat)\w*/.test(t)) return "math";
  if (/\b(bio|chem|physics|science|sci)\w*/.test(t)) return "science";
  if (/\b(hist|government|civics|social studies)\w*/.test(t)) return "history";
  if (/\b(eng|literature|writing|composition|lang arts)\w*/.test(t)) return "english";
  if (/\b(cs|computer|programming|data structures|software)\b|\bcs\s?\d/.test(t)) return "cs";
  if (/\b(econ|microeconomics|macroeconomics)\w*/.test(t)) return "economics";
  if (/\b(psych)\w*/.test(t)) return "psychology";
  return "general";
}
