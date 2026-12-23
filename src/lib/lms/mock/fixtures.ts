/**
 * Mock school data. Entirely fictional: no real student, teacher, school or course is represented.
 *
 * Dates are expressed as "days from today" so upcoming work stays upcoming whenever the app runs.
 * Two personas:
 *   - "high-school": Maya Rivera (fictional), 11th grade
 *   - "college":     Jordan Lee (fictional), sophomore
 *
 * Coverage: weighted course, points-based course, missing + excused work, upcoming finals (known weight
 * and one whose weight Canvas does not model), dropped scores, extra credit, incomplete/hidden data,
 * rubrics, modules and syllabus text with study topics.
 */

export type PersonaId = "high-school" | "college";

export interface FxAssignment {
  id: string;
  name: string;
  /** Group id. */
  g: string;
  pts: number;
  /** Due date in days from today (negative = past). `null` = undated. */
  due: number | null;
  /** Recorded score. `undefined`/`null` = not graded. */
  score?: number | null;
  submitted?: boolean;
  excused?: boolean;
  missing?: boolean;
  late?: boolean;
  ec?: boolean;
  html?: string;
  rubric?: [description: string, points: number, longDescription?: string][];
  types?: string[];
  omit?: boolean;
}

export interface FxCourse {
  id: string;
  name: string;
  code: string;
  term: string;
  scheme: "points" | "weighted";
  weightsKnown?: boolean;
  /** Official grade shown by the "school system". `"computed"` derives it from the scores; null = hidden. */
  official: "computed" | "hidden" | { score: number; grade: string };
  startDays: number;
  endDays: number;
  groups: { id: string; name: string; weight: number | null; dropLowest?: number; dropHighest?: number }[];
  assignments: FxAssignment[];
  modules: { id: string; name: string; items: [title: string, type: string, assignmentId?: string][] }[];
  syllabus: string | null;
}

export interface Persona {
  id: PersonaId;
  studentId: string;
  displayName: string;
  email: string;
  schoolLabel: string;
  courses: FxCourse[];
}

const quizNote = "<p><em>Closed-notes, in-class. Formula sheet provided.</em></p>";

// ---------------------------------------------------------------------------------------------
// High school: Maya Rivera
// ---------------------------------------------------------------------------------------------

const algebra2: FxCourse = {
  id: "alg2",
  name: "Algebra II",
  code: "MATH 301",
  term: "Fall Semester",
  scheme: "weighted",
  official: "computed",
  startDays: -75,
  endDays: 24,
  groups: [
    { id: "hw", name: "Homework", weight: 15 },
    { id: "quiz", name: "Quizzes", weight: 25, dropLowest: 1 },
    { id: "test", name: "Unit Tests", weight: 40 },
    { id: "final", name: "Final Exam", weight: 20 },
  ],
  assignments: [
    { id: "hw31", name: "HW 3.1: Systems of Equations", g: "hw", pts: 10, due: -60, score: 10 },
    { id: "hw33", name: "HW 3.3: Linear Inequalities", g: "hw", pts: 10, due: -54, score: 9 },
    { id: "hw41", name: "HW 4.1: Exponent Rules", g: "hw", pts: 10, due: -46, score: 10 },
    { id: "hw44", name: "HW 4.4: Logarithms", g: "hw", pts: 10, due: -38, score: 8 },
    { id: "hw51", name: "HW 5.1: Factoring Quadratics", g: "hw", pts: 10, due: -24, score: 9 },
    { id: "hw52", name: "HW 5.2: Graphing Parabolas", g: "hw", pts: 10, due: -18, score: 10 },
    { id: "hw54", name: "HW 5.4: The Quadratic Formula", g: "hw", pts: 10, due: -10, score: 7 },
    { id: "hw55", name: "HW 5.5: Completing the Square", g: "hw", pts: 10, due: -3, submitted: true },
    {
      id: "hw56",
      name: "HW 5.6: Complex Numbers",
      g: "hw",
      pts: 10,
      due: 4,
      html: "<p>Complete problems 1–20 in section 5.6.</p><h3>Objectives</h3><ul><li>Simplify expressions using the imaginary unit i</li><li>Add, subtract and multiply complex numbers</li><li>Find complex solutions when the discriminant is negative</li></ul>",
    },
    { id: "hw61", name: "HW 6.1: Polynomial Division", g: "hw", pts: 10, due: 11, html: "<p>Problems 1–15, section 6.1: long division and synthetic division of polynomials.</p>" },
    { id: "q3", name: "Quiz 3: Systems & Inequalities", g: "quiz", pts: 20, due: -58, score: 18, types: ["online_quiz"] },
    { id: "q4", name: "Quiz 4: Exponents & Logarithms", g: "quiz", pts: 20, due: -40, score: 12, types: ["online_quiz"] },
    { id: "q5a", name: "Quiz 5A: Factoring & Graphing Parabolas", g: "quiz", pts: 20, due: -16, score: 19, types: ["online_quiz"] },
    {
      id: "q5b",
      name: "Quiz 5B: Quadratic Formula & the Discriminant",
      g: "quiz",
      pts: 20,
      due: 6,
      types: ["online_quiz"],
      html: `<p>A 20-minute quiz on sections 5.4 and 5.5.</p>${quizNote}<h3>What is covered</h3><ul><li>Using the quadratic formula</li><li>What the discriminant tells you about the number of solutions</li><li>Completing the square</li></ul>`,
    },
    { id: "t3", name: "Unit 3 Test: Systems and Inequalities", g: "test", pts: 100, due: -50, score: 82 },
    { id: "t4", name: "Unit 4 Test: Exponents and Logarithms", g: "test", pts: 100, due: -28, score: 88 },
    {
      id: "t5",
      name: "Unit 5 Test: Quadratic Functions",
      g: "test",
      pts: 100,
      due: 9,
      html: `<p>In-class test covering Chapter 5.</p>${quizNote}<h3>Topics on the test</h3><ul><li>Solving quadratic equations by factoring</li><li>Using the quadratic formula and the discriminant</li><li>Completing the square and vertex form</li><li>Graphing parabolas: vertex, axis of symmetry, intercepts</li><li>Applications: projectile motion and maximizing area</li></ul>`,
    },
    {
      id: "final",
      name: "Semester Final Exam",
      g: "final",
      pts: 100,
      due: 21,
      html: "<p>Cumulative exam for Units 3–6. Bring a scientific calculator.</p><p>Use the Semester Review module to organize your studying. Review your past tests and quizzes for the topics you missed.</p>",
    },
  ],
  modules: [
    { id: "m3", name: "Unit 3: Systems & Inequalities", items: [["Solving systems by substitution and elimination", "page"], ["Graphing linear inequalities", "page"], ["HW 3.1: Systems of Equations", "assignment", "hw31"], ["HW 3.3: Linear Inequalities", "assignment", "hw33"], ["Quiz 3: Systems & Inequalities", "quiz", "q3"], ["Unit 3 Test: Systems and Inequalities", "assignment", "t3"]] },
    { id: "m4", name: "Unit 4: Exponents & Logarithms", items: [["Laws of exponents", "page"], ["Logarithms as inverse of exponentials", "page"], ["HW 4.1: Exponent Rules", "assignment", "hw41"], ["HW 4.4: Logarithms", "assignment", "hw44"], ["Quiz 4: Exponents & Logarithms", "quiz", "q4"], ["Unit 4 Test: Exponents and Logarithms", "assignment", "t4"]] },
    { id: "m5", name: "Unit 5: Quadratic Functions", items: [["Factoring quadratics", "page"], ["Graphing parabolas: vertex form", "page"], ["The quadratic formula and the discriminant", "page"], ["Completing the square", "page"], ["Complex numbers and the imaginary unit", "page"], ["Practice set (answers not included)", "file"], ["HW 5.1: Factoring Quadratics", "assignment", "hw51"], ["HW 5.2: Graphing Parabolas", "assignment", "hw52"], ["HW 5.4: The Quadratic Formula", "assignment", "hw54"], ["HW 5.5: Completing the Square", "assignment", "hw55"], ["HW 5.6: Complex Numbers", "assignment", "hw56"], ["Quiz 5A: Factoring & Graphing Parabolas", "quiz", "q5a"], ["Quiz 5B: Quadratic Formula & the Discriminant", "quiz", "q5b"], ["Unit 5 Test: Quadratic Functions", "assignment", "t5"]] },
    { id: "m6", name: "Unit 6: Polynomial Functions", items: [["Polynomial long division and synthetic division", "page"], ["HW 6.1: Polynomial Division", "assignment", "hw61"]] },
    { id: "mr", name: "Semester Review & Final", items: [["Review checklist by unit", "page"], ["Formula sheet (what will be provided)", "file"], ["Semester Final Exam", "assignment", "final"]] },
  ],
  syllabus:
    "<h2>Algebra II — Syllabus</h2><p>Grading: Homework 15%, Quizzes 25% (lowest quiz dropped), Unit Tests 40%, Final Exam 20%.</p><h3>Schedule</h3><ul><li>Weeks 1–3: Unit 3 — systems of equations and inequalities</li><li>Weeks 4–6: Unit 4 — exponents and logarithms</li><li>Weeks 7–10: Unit 5 — quadratic functions (factoring, the quadratic formula, completing the square, complex numbers)</li><li>Weeks 11–12: Unit 6 — polynomial division</li><li>Week 13: Semester review and final exam</li></ul><h3>Final exam</h3><p>The final is cumulative. Expect questions on quadratic functions, logarithms and exponents, systems of equations, and polynomial division.</p>",
};

const usHistory: FxCourse = {
  id: "ush",
  name: "US History (Period 3)",
  code: "HIST 311",
  term: "Fall Semester",
  scheme: "points",
  // The "school" applies a policy the app can't see, so the official grade differs from the estimate.
  official: { score: 87.4, grade: "B+" },
  startDays: -75,
  endDays: 24,
  groups: [
    { id: "read", name: "Readings & Responses", weight: null },
    { id: "src", name: "Primary Sources", weight: null },
    { id: "assess", name: "Tests & Essays", weight: null },
  ],
  assignments: [
    { id: "rr1", name: "Reading Response 1: Colonial Life", g: "read", pts: 10, due: -62, score: 9 },
    { id: "rr2", name: "Reading Response 2: The Road to Revolution", g: "read", pts: 10, due: -50, score: 10 },
    { id: "rr3", name: "Reading Response 3: The Declaration of Independence", g: "read", pts: 10, due: -36, score: 8 },
    { id: "rr4", name: "Reading Response 4: The Articles of Confederation", g: "read", pts: 10, due: -12, missing: true },
    {
      id: "rr5",
      name: "Reading Response 5: Federalists and Anti-Federalists",
      g: "read",
      pts: 10,
      due: 3,
      // Intentionally hostile markup, used to verify sanitization end-to-end (see tests/e2e).
      html: '<p>Read chapter 9 and answer the two prompts.</p><img src="x" onerror="window.__xss_from_lms=1"><script>window.__xss_from_lms=1</script><a href="javascript:window.__xss_from_lms=1">open the chapter</a><ul><li>Explain why Federalists supported a strong national government</li><li>Explain why Anti-Federalists demanded a Bill of Rights</li></ul>',
    },
    { id: "trip", name: "Field Trip Reflection (Museum Visit)", g: "read", pts: 20, due: -20, excused: true },
    { id: "psa1", name: "Primary Source Analysis 1: Mayflower Compact", g: "src", pts: 25, due: -40, score: 22 },
    { id: "psa2", name: "Primary Source Analysis 2: Common Sense", g: "src", pts: 25, due: -25, score: 20 },
    {
      id: "psa3",
      name: "Primary Source Analysis 3: The Federalist Papers",
      g: "src",
      pts: 25,
      due: 10,
      html: "<p>Analyze one excerpt from <em>The Federalist Papers</em> (No. 10 or No. 51).</p><ul><li>Identify the author's argument and intended audience</li><li>Explain the historical context</li><li>Evaluate the source's reliability and point of view</li></ul>",
      rubric: [["Sourcing & context", 8, "Identifies author, date, audience and purpose"], ["Argument analysis", 9, "Explains the main claim and the evidence used"], ["Evaluation", 8, "Judges reliability and point of view"]],
    },
    { id: "u2", name: "Unit 2 Test: Revolution to Constitution", g: "assess", pts: 100, due: -30, score: 84 },
    {
      id: "dbq",
      name: "DBQ Essay: Causes of the Market Revolution",
      g: "assess",
      pts: 100,
      due: 8,
      types: ["online_upload"],
      html: "<p>Write a document-based essay in response to the prompt provided in class. Use at least four of the seven documents.</p><h3>Requirements</h3><ul><li>A defensible thesis that responds to the prompt</li><li>Use of evidence from at least four documents</li><li>Outside evidence not found in the documents</li><li>Historical context and sourcing for at least two documents</li></ul>",
      rubric: [["Thesis", 15, "Makes a historically defensible claim that responds to the prompt"], ["Use of documents", 30, "Supports argument with evidence from at least four documents"], ["Outside evidence", 15], ["Sourcing and context", 20], ["Organization & writing", 20]],
    },
    { id: "u3", name: "Unit 3 Test: The Early Republic", g: "assess", pts: 100, due: 14, html: "<p>Covers chapters 8–11: the Constitution, the Bill of Rights, Hamilton and Jefferson, the Louisiana Purchase and the War of 1812.</p>" },
  ],
  modules: [
    { id: "hm2", name: "Unit 2: Revolution to Constitution", items: [["Chapter 7: The Road to Independence", "page"], ["The Declaration of Independence (primary source)", "external-url"], ["Reading Response 3: The Declaration of Independence", "assignment", "rr3"], ["Unit 2 Test: Revolution to Constitution", "assignment", "u2"]] },
    { id: "hm3", name: "Unit 3: The Early Republic", items: [["Chapter 9: Making the Constitution", "page"], ["Federalist No. 10 and No. 51 (excerpts)", "file"], ["Reading Response 5: Federalists and Anti-Federalists", "assignment", "rr5"], ["Primary Source Analysis 3: The Federalist Papers", "assignment", "psa3"], ["Chapter 10: The Bill of Rights", "page"], ["Chapter 11: Hamilton, Jefferson and the New Nation", "page"], ["DBQ Essay: Causes of the Market Revolution", "assignment", "dbq"], ["Unit 3 Test: The Early Republic", "assignment", "u3"]] },
  ],
  syllabus:
    "<h2>US History — Syllabus</h2><p>This course is graded on total points. Late work loses 10% per day, up to 50%.</p><h3>Units</h3><ul><li>Unit 1: Colonial America</li><li>Unit 2: Revolution to Constitution</li><li>Unit 3: The Early Republic — the Constitution, the Bill of Rights, Federalists and Anti-Federalists, Hamilton and Jefferson, the Louisiana Purchase</li></ul><h3>Skills</h3><p>Students practice sourcing documents, writing a thesis, and building an evidence-based argument (DBQ).</p>",
};

const biology: FxCourse = {
  id: "bio",
  name: "Biology (Honors)",
  code: "SCI 320",
  term: "Fall Semester",
  scheme: "weighted",
  official: "computed",
  startDays: -75,
  endDays: 24,
  groups: [
    { id: "lab", name: "Lab Reports", weight: 30 },
    { id: "quiz", name: "Quizzes", weight: 15, dropLowest: 1 },
    { id: "test", name: "Tests", weight: 35 },
    { id: "hw", name: "Homework", weight: 20 },
  ],
  assignments: [
    { id: "lab1", name: "Lab 1: Microscopy Report", g: "lab", pts: 50, due: -55, score: 44 },
    { id: "lab2", name: "Lab 2: Osmosis and Diffusion Report", g: "lab", pts: 50, due: -35, score: 41 },
    {
      id: "lab3",
      name: "Lab 3: Enzyme Activity (Catalase) Report",
      g: "lab",
      pts: 50,
      due: 5,
      types: ["online_upload"],
      html: "<p>Write a lab report on the catalase experiment you performed in class.</p><h3>Your report must include</h3><ul><li>A testable hypothesis and identified independent and dependent variables</li><li>Data table and a graph of reaction rate vs. temperature</li><li>Explanation of how temperature and pH affect enzyme activity</li><li>Sources of error and how to improve the experiment</li></ul>",
      rubric: [["Hypothesis & variables", 10, "Clear, testable hypothesis; variables and controls identified"], ["Data & graph", 15, "Accurate table and a properly labeled graph"], ["Analysis: enzymes", 15, "Explains enzyme activity, active site and denaturation"], ["Error analysis", 10]],
    },
    { id: "bq1", name: "Quiz: Cell Structure", g: "quiz", pts: 20, due: -50, score: 17, types: ["online_quiz"] },
    { id: "bq2", name: "Quiz: Membranes & Transport", g: "quiz", pts: 20, due: -30, score: 16, types: ["online_quiz"] },
    { id: "bq3", name: "Quiz: Photosynthesis", g: "quiz", pts: 20, due: 3, types: ["online_quiz"], html: "<p>Short quiz on the light-dependent reactions and the Calvin cycle.</p>" },
    { id: "bt1", name: "Unit 1 Test: Cells", g: "test", pts: 100, due: -45, score: 78 },
    {
      id: "bt2",
      name: "Unit 2 Test: Cell Energy — Photosynthesis & Cellular Respiration",
      g: "test",
      pts: 100,
      due: 12,
      html: "<p>Covers chapters 4 and 5.</p><h3>Study guide</h3><ul><li>Photosynthesis: light reactions, Calvin cycle, chloroplast structure</li><li>Cellular respiration: glycolysis, Krebs cycle, electron transport chain</li><li>ATP and energy transfer</li><li>Compare photosynthesis and cellular respiration</li></ul>",
    },
    { id: "bh1", name: "Vocabulary: Cell Organelles", g: "hw", pts: 10, due: -52, score: 10 },
    { id: "bh2", name: "Worksheet: Osmosis", g: "hw", pts: 10, due: -34, score: 8 },
    { id: "bh3", name: "Worksheet: Enzymes", g: "hw", pts: 10, due: -6, score: 9 },
    { id: "bh4", name: "Reading Guide: Photosynthesis", g: "hw", pts: 10, due: 2 },
  ],
  modules: [
    { id: "bm1", name: "Unit 1: Cells", items: [["Cell structure and organelles", "page"], ["Microscopy techniques", "page"], ["Lab 1: Microscopy Report", "assignment", "lab1"], ["Unit 1 Test: Cells", "assignment", "bt1"]] },
    { id: "bm2", name: "Unit 2: Cell Energy", items: [["Membranes, osmosis and diffusion", "page"], ["Enzymes and activation energy", "page"], ["Lab 2: Osmosis and Diffusion Report", "assignment", "lab2"], ["Lab 3: Enzyme Activity (Catalase) Report", "assignment", "lab3"], ["Photosynthesis: light reactions and the Calvin cycle", "page"], ["Reading Guide: Photosynthesis", "assignment", "bh4"], ["Quiz: Photosynthesis", "quiz", "bq3"], ["Cellular respiration: glycolysis, Krebs cycle and electron transport", "page"], ["Unit 2 Test: Cell Energy — Photosynthesis & Cellular Respiration", "assignment", "bt2"]] },
  ],
  syllabus:
    "<h2>Honors Biology</h2><p>Grading: Labs 30%, Tests 35%, Homework 20%, Quizzes 15% (lowest quiz dropped).</p><h3>Lab report expectations</h3><p>Reports follow the scientific method: hypothesis, variables, data, analysis and conclusions.</p><h3>Semester topics</h3><ul><li>Cell structure and function</li><li>Membranes and transport</li><li>Enzymes</li><li>Photosynthesis and cellular respiration</li></ul>",
};

const english: FxCourse = {
  id: "eng",
  name: "English 11: American Literature",
  code: "ENG 311",
  term: "Fall Semester",
  scheme: "weighted",
  weightsKnown: false, // the school's Canvas does not expose group weights
  official: "hidden", // and hides the running grade from students
  startDays: -75,
  endDays: 24,
  groups: [
    { id: "essay", name: "Essays", weight: null },
    { id: "read", name: "Reading Checks", weight: null },
    { id: "part", name: "Participation", weight: null },
  ],
  assignments: [
    {
      id: "e1",
      name: "Essay 1: Rhetorical Analysis",
      g: "essay",
      pts: 100,
      due: -40,
      score: 88,
      rubric: [["Claim", 25], ["Analysis of rhetorical strategies", 40], ["Organization", 20], ["Conventions", 15]],
    },
    { id: "rc1", name: "Reading Check: The Great Gatsby, Chapters 1–3", g: "read", pts: 10, due: -20, score: 8 },
    { id: "rc2", name: "Reading Check: The Great Gatsby, Chapters 4–6", g: "read", pts: 10, due: -6, score: 9 },
    { id: "p1", name: "Seminar Participation, Weeks 1–6", g: "part", pts: 30, due: -15, score: 27 },
    {
      id: "e2",
      name: "Essay 2: Literary Analysis of The Great Gatsby",
      g: "essay",
      pts: 100,
      due: 9,
      types: ["online_upload"],
      html: "<p>Write a 4–5 page literary analysis arguing how Fitzgerald develops a theme in <em>The Great Gatsby</em>.</p><h3>Requirements</h3><ul><li>A thesis that makes an arguable claim about a theme</li><li>At least three quotations analyzed with close reading</li><li>Discussion of symbolism, narrator reliability or the American Dream</li><li>MLA formatting and works cited</li></ul>",
      rubric: [["Thesis and claim", 20], ["Textual evidence and close reading", 35], ["Analysis of theme and symbolism", 25], ["Organization and MLA formatting", 20]],
    },
    { id: "rc3", name: "Reading Check: The Great Gatsby, Chapters 7–9", g: "read", pts: 10, due: 6 },
  ],
  modules: [
    { id: "em1", name: "The Great Gatsby", items: [["Historical context: the Jazz Age", "page"], ["Symbolism and motifs handout", "file"], ["Reading Check: The Great Gatsby, Chapters 1–3", "assignment", "rc1"], ["Reading Check: The Great Gatsby, Chapters 4–6", "assignment", "rc2"], ["Reading Check: The Great Gatsby, Chapters 7–9", "assignment", "rc3"], ["Essay 2: Literary Analysis of The Great Gatsby", "assignment", "e2"]] },
  ],
  syllabus: "<h2>English 11</h2><p>Students read and write about major works of American literature. Essays are graded with a rubric. Weighting is described in class.</p>",
};

// ---------------------------------------------------------------------------------------------
// College: Jordan Lee
// ---------------------------------------------------------------------------------------------

const cs201: FxCourse = {
  id: "cs201",
  name: "Data Structures",
  code: "CS 201",
  term: "Fall Term",
  scheme: "weighted",
  official: "computed",
  startDays: -60,
  endDays: 30,
  groups: [
    { id: "hw", name: "Homework", weight: 20, dropLowest: 1 },
    { id: "proj", name: "Programming Projects", weight: 30 },
    { id: "mid", name: "Midterm", weight: 20 },
    { id: "final", name: "Final Exam", weight: 25 },
    { id: "part", name: "Participation", weight: 5 },
  ],
  assignments: [
    { id: "ch1", name: "HW 1: Big-O and Algorithm Analysis", g: "hw", pts: 20, due: -52, score: 18 },
    { id: "ch2", name: "HW 2: Linked Lists", g: "hw", pts: 20, due: -42, score: 20 },
    { id: "ch3", name: "HW 3: Stacks and Queues", g: "hw", pts: 20, due: -33, score: 12 },
    { id: "ch4", name: "HW 4: Binary Search Trees", g: "hw", pts: 20, due: -14, score: 17 },
    { id: "ch5", name: "HW 5: Hash Tables and Collision Handling", g: "hw", pts: 20, due: 5, html: "<p>Problems on hash functions, load factor, chaining and open addressing.</p>" },
    { id: "ch6", name: "HW 6: Graph Traversal (BFS and DFS)", g: "hw", pts: 20, due: 12 },
    { id: "cp1", name: "Project 1: Dynamic Array", g: "proj", pts: 100, due: -35, score: 92 },
    { id: "cp2", name: "Project 2: BST Dictionary", g: "proj", pts: 100, due: -8, score: 86 },
    {
      id: "cp3",
      name: "Project 3: Graph Route Planner",
      g: "proj",
      pts: 100,
      due: 16,
      types: ["online_upload"],
      html: "<p>Implement a route planner using Dijkstra's shortest-path algorithm on a weighted graph.</p><h3>Learning goals</h3><ul><li>Represent a graph with an adjacency list</li><li>Implement a priority queue (binary heap)</li><li>Analyze the time complexity of your solution</li></ul><p>Academic integrity: you must write your own code. Collaboration is limited to discussing ideas.</p>",
      rubric: [["Correctness (autograder)", 50], ["Design and data structures", 20], ["Complexity analysis write-up", 15], ["Code quality and tests", 15]],
    },
    { id: "cec", name: "Extra Credit: Benchmark Report", g: "proj", pts: 10, due: 14, ec: true, html: "<p>Optional: benchmark your hash table against the built-in dictionary and report the results.</p>" },
    { id: "cmid", name: "Midterm Exam", g: "mid", pts: 100, due: -20, score: 81 },
    { id: "cfin", name: "Final Exam (Comprehensive)", g: "final", pts: 100, due: 26, html: "<p>Comprehensive. Covers arrays and linked lists, stacks and queues, trees, hash tables, graphs, sorting and Big-O analysis.</p>" },
    { id: "cpart", name: "Lecture Participation (Clicker Points)", g: "part", pts: 100, due: -1, score: 95 },
  ],
  modules: [
    { id: "cm1", name: "Weeks 1–3: Analysis, Lists, Stacks and Queues", items: [["Big-O notation and algorithm analysis", "page"], ["Linked lists: singly and doubly linked", "page"], ["HW 1: Big-O and Algorithm Analysis", "assignment", "ch1"], ["HW 2: Linked Lists", "assignment", "ch2"], ["HW 3: Stacks and Queues", "assignment", "ch3"], ["Project 1: Dynamic Array", "assignment", "cp1"]] },
    { id: "cm2", name: "Weeks 4–7: Trees and Hashing", items: [["Binary search trees and tree traversals", "page"], ["Hash tables, hash functions and collisions", "page"], ["HW 4: Binary Search Trees", "assignment", "ch4"], ["HW 5: Hash Tables and Collision Handling", "assignment", "ch5"], ["Project 2: BST Dictionary", "assignment", "cp2"], ["Midterm Exam", "assignment", "cmid"], ["Extra Credit: Benchmark Report", "assignment", "cec"]] },
    { id: "cm3", name: "Weeks 8–11: Graphs and Shortest Paths", items: [["Graph representations and traversals (BFS/DFS)", "page"], ["Dijkstra's algorithm and priority queues", "page"], ["HW 6: Graph Traversal (BFS and DFS)", "assignment", "ch6"], ["Project 3: Graph Route Planner", "assignment", "cp3"], ["Final Exam (Comprehensive)", "assignment", "cfin"]] },
  ],
  syllabus: "<h2>CS 201 — Data Structures</h2><p>Grading: Homework 20% (lowest dropped), Projects 30%, Midterm 20%, Final 25%, Participation 5%.</p><h3>Course outline</h3><ul><li>Algorithm analysis and Big-O</li><li>Arrays, linked lists, stacks and queues</li><li>Binary search trees</li><li>Hash tables</li><li>Graphs, BFS/DFS, shortest paths</li><li>Sorting algorithms</li></ul><p>Academic integrity policy: submitted code must be your own.</p>",
};

const econ101: FxCourse = {
  id: "econ101",
  name: "Principles of Microeconomics",
  code: "ECON 101",
  term: "Fall Term",
  scheme: "points",
  official: "computed",
  startDays: -60,
  endDays: 30,
  groups: [
    { id: "ps", name: "Problem Sets", weight: null },
    { id: "ex", name: "Exams", weight: null },
    { id: "disc", name: "Discussion Posts", weight: null },
  ],
  assignments: [
    { id: "ps1", name: "Problem Set 1: Supply and Demand", g: "ps", pts: 50, due: -50, score: 44 },
    { id: "ps2", name: "Problem Set 2: Elasticity", g: "ps", pts: 50, due: -40, score: 41 },
    { id: "ps3", name: "Problem Set 3: Consumer Choice", g: "ps", pts: 50, due: -24, score: 47 },
    { id: "ps4", name: "Problem Set 4: Costs of Production", g: "ps", pts: 50, due: -6, score: 39 },
    { id: "ps5", name: "Problem Set 5: Perfect Competition", g: "ps", pts: 50, due: 6, html: "<p>Problems on profit maximization, marginal cost and the shutdown rule.</p>" },
    { id: "em1", name: "Midterm Exam 1", g: "ex", pts: 100, due: -30, score: 88 },
    { id: "em2", name: "Midterm Exam 2", g: "ex", pts: 100, due: 7, html: "<p>Covers consumer choice, costs of production and perfect competition.</p><ul><li>Elasticity and total revenue</li><li>Marginal utility and budget constraints</li><li>Short-run and long-run costs</li><li>Profit maximization under perfect competition</li></ul>" },
    { id: "efin", name: "Final Exam", g: "ex", pts: 150, due: 21, html: "<p>Cumulative. Includes monopoly, oligopoly and externalities in addition to earlier topics.</p>" },
    { id: "d1", name: "Discussion 1: Opportunity Cost", g: "disc", pts: 10, due: -55, score: 10 },
    { id: "d2", name: "Discussion 2: Price Controls", g: "disc", pts: 10, due: -35, score: 10 },
    { id: "d3", name: "Discussion 3: Comparative Advantage", g: "disc", pts: 10, due: -15, missing: true },
    { id: "d4", name: "Discussion 4: Market Failures", g: "disc", pts: 10, due: -2, score: 9 },
  ],
  modules: [
    { id: "em", name: "Part 1: Markets", items: [["Supply and demand", "page"], ["Elasticity", "page"], ["Problem Set 1: Supply and Demand", "assignment", "ps1"], ["Midterm Exam 1", "assignment", "em1"]] },
    { id: "em2m", name: "Part 2: Firms and Costs", items: [["Consumer choice and marginal utility", "page"], ["Costs of production", "page"], ["Perfect competition and profit maximization", "page"], ["Problem Set 5: Perfect Competition", "assignment", "ps5"], ["Midterm Exam 2", "assignment", "em2"]] },
    { id: "em3", name: "Part 3: Market Power", items: [["Monopoly and price discrimination", "page"], ["Externalities and public goods", "page"], ["Final Exam", "assignment", "efin"]] },
  ],
  syllabus: "<h2>ECON 101 — Microeconomics</h2><p>Grading is by total points across problem sets, two midterms, a final and discussion posts.</p><h3>Topics</h3><ul><li>Supply and demand and elasticity</li><li>Consumer choice</li><li>Costs of production</li><li>Perfect competition, monopoly, oligopoly</li><li>Externalities and public goods</li></ul>",
};

const stat200: FxCourse = {
  id: "stat200",
  name: "Introductory Statistics",
  code: "STAT 200",
  term: "Fall Term",
  scheme: "weighted",
  official: "computed",
  startDays: -60,
  endDays: 30,
  // Canvas only models 60% of the grade; the syllabus says the final is the other 40%.
  groups: [
    { id: "hw", name: "Homework", weight: 30 },
    { id: "mid", name: "Midterm", weight: 30 },
  ],
  assignments: [
    { id: "s1", name: "Homework 1: Descriptive Statistics", g: "hw", pts: 20, due: -50, score: 19 },
    { id: "s2", name: "Homework 2: Probability", g: "hw", pts: 20, due: -38, score: 17 },
    { id: "s3", name: "Homework 3: Normal Distribution", g: "hw", pts: 20, due: -22, score: 18 },
    { id: "s4", name: "Homework 4: Confidence Intervals", g: "hw", pts: 20, due: -6, score: 15 },
    { id: "s5", name: "Homework 5: Hypothesis Testing", g: "hw", pts: 20, due: 8, html: "<p>Problems on null and alternative hypotheses, p-values and Type I/Type II errors.</p>" },
    { id: "smid", name: "Midterm", g: "mid", pts: 100, due: -28, score: 79 },
  ],
  modules: [
    { id: "sm1", name: "Inference", items: [["Confidence intervals for means", "page"], ["Hypothesis testing and p-values", "page"], ["Homework 5: Hypothesis Testing", "assignment", "s5"]] },
  ],
  syllabus: "<h2>STAT 200 — Introductory Statistics</h2><p>Grading: Homework 30%, Midterm 30%, <strong>Final Exam 40%</strong>. The final exam is administered in the testing center and is not entered in Canvas.</p><h3>Topics</h3><ul><li>Descriptive statistics</li><li>Probability and the normal distribution</li><li>Confidence intervals</li><li>Hypothesis testing</li><li>Regression and correlation (final only)</li></ul>",
};

const psyc110: FxCourse = {
  id: "psyc110",
  name: "Introduction to Psychology",
  code: "PSYC 110",
  term: "Fall Term",
  scheme: "weighted",
  official: "computed",
  startDays: -60,
  endDays: 30,
  groups: [
    { id: "exam", name: "Exams", weight: 60 },
    { id: "quiz", name: "Chapter Quizzes", weight: 20, dropLowest: 2 },
    { id: "write", name: "Writing", weight: 20 },
  ],
  assignments: [
    { id: "px1", name: "Exam 1: Foundations and Research Methods", g: "exam", pts: 100, due: -40, score: 74 },
    { id: "px2", name: "Exam 2: Learning, Memory and Cognition", g: "exam", pts: 100, due: -12, score: 82 },
    {
      id: "px3",
      name: "Exam 3: Development, Personality and Disorders",
      g: "exam",
      pts: 100,
      due: 10,
      html: "<p>Covers chapters 9–12.</p><ul><li>Piaget's stages of cognitive development</li><li>Attachment theory and Erikson's stages</li><li>Personality: the Big Five and psychodynamic theories</li><li>Anxiety and mood disorders</li></ul>",
    },
    ...[
      ["Chapter 1 Quiz", -56, 9],
      ["Chapter 2 Quiz", -49, 6],
      ["Chapter 3 Quiz", -42, 8],
      ["Chapter 4 Quiz", -35, 10],
      ["Chapter 5 Quiz", -28, 5],
      ["Chapter 6 Quiz", -21, 9],
      ["Chapter 7 Quiz", -14, 8],
    ].map(([name, due, score], i): FxAssignment => ({ id: `pq${i + 1}`, name: String(name), g: "quiz", pts: 10, due: Number(due), score: Number(score), types: ["online_quiz"] })),
    { id: "pq8", name: "Chapter 9 Quiz", g: "quiz", pts: 10, due: 4, types: ["online_quiz"] },
    {
      id: "pw1",
      name: "Article Review: A Psychology Study",
      g: "write",
      pts: 100,
      due: 6,
      types: ["online_upload"],
      html: "<p>Summarize and critique a peer-reviewed psychology study from the approved list.</p><h3>Include</h3><ul><li>Research question, hypothesis and method</li><li>Independent and dependent variables, sample and design</li><li>Strengths, limitations and possible confounds</li><li>APA-style citation</li></ul>",
      rubric: [["Summary of the study", 30], ["Critique and limitations", 40], ["APA formatting and writing", 30]],
    },
    { id: "pw0", name: "Reflection Paper 1", g: "write", pts: 50, due: -25, score: 43 },
  ],
  modules: [
    { id: "pm1", name: "Development, Personality and Disorders", items: [["Cognitive development: Piaget", "page"], ["Attachment and social development", "page"], ["Personality theories", "page"], ["Psychological disorders", "page"], ["Exam 3: Development, Personality and Disorders", "assignment", "px3"], ["Article Review: A Psychology Study", "assignment", "pw1"]] },
  ],
  syllabus: "<h2>PSYC 110</h2><p>Grading: Exams 60%, Chapter quizzes 20% (two lowest dropped), Writing 20%.</p><h3>Topics</h3><ul><li>Research methods</li><li>Learning and memory</li><li>Cognitive and personality development</li><li>Disorders and treatment</li></ul>",
};

export const PERSONAS: Record<PersonaId, Persona> = {
  "high-school": {
    id: "high-school",
    studentId: "sample-hs-001",
    displayName: "Maya Rivera (sample)",
    email: "maya.sample@example.test",
    schoolLabel: "Sample High School (demo data)",
    courses: [algebra2, usHistory, biology, english],
  },
  college: {
    id: "college",
    studentId: "sample-col-001",
    displayName: "Jordan Lee (sample)",
    email: "jordan.sample@example.test",
    schoolLabel: "Sample University (demo data)",
    courses: [cs201, econ101, stat200, psyc110],
  },
};
