const HIRING_BLUEPRINTS = [
  {
    key: "fullstack",
    label: "Full-Stack Product Engineer",
    summary: "End-to-end web features, REST/WebSocket APIs, and responsive UI delivery.",
    recommendedSkills: ["React", "Node.js", "TypeScript", "MongoDB"],
    minProofScore: 20,
    minApprovedTasks: 1,
    minExperienceLevel: "Intermediate",
    requirePortfolio: true,
    screeningQuestions: [
      "Walk through one production bug across frontend + API state you debugged end-to-end.",
      "How would you prevent double submissions or race conditions when two users edit the same record?",
      "Share a repo or module you built and explain one tradeoff you would make differently today.",
    ],
    evaluationRubric: [
      "Has >= 1 verified approved task or real code edits on Forge",
      "Explains concrete state/API tradeoffs (not vague buzzwords)",
      "Can ship a clean PR within the 7-day trial window",
    ],
  },
  {
    key: "backend-systems",
    label: "Backend & Systems Engineer",
    summary: "APIs, concurrency control, data modeling, Java/C++/Node runtime correctness.",
    recommendedSkills: ["Node.js", "Java", "C++", "MongoDB"],
    minProofScore: 30,
    minApprovedTasks: 2,
    minExperienceLevel: "Intermediate",
    requirePortfolio: true,
    screeningQuestions: [
      "Describe how you index queries or design atomic updates to avoid race conditions at scale.",
      "Share an example of memory, latency, or throughput profiling you performed.",
      "How do you structure authentication boundaries and input validation for public APIs?",
    ],
    evaluationRubric: [
      "Demonstrates transactional/concurrency awareness",
      "Code edits show clean error handling and modular structure",
      "Meets minimum Proof Score & Task approval gate",
    ],
  },
  {
    key: "frontend-product",
    label: "Frontend & Interaction Craft",
    summary: "Accessible component systems, smooth state flows, and layout precision.",
    recommendedSkills: ["React", "TypeScript", "CSS", "Figma"],
    minProofScore: 15,
    minApprovedTasks: 1,
    minExperienceLevel: "Beginner",
    requirePortfolio: true,
    screeningQuestions: [
      "Share a UI interaction you built and how you handled loading, error, and empty states.",
      "How do you ensure keyboard accessibility and mobile responsiveness without layout shift?",
    ],
    evaluationRubric: [
      "Portfolio shows real deployed UI or interactive code",
      "Thoughtful handling of edge states and accessibility",
    ],
  },
  {
    key: "ai-ml",
    label: "AI & Applied ML Engineer",
    summary: "Model pipelines, evaluation harnesses, inference APIs, and data hygiene.",
    recommendedSkills: ["Python", "PyTorch", "FastAPI", "SQL"],
    minProofScore: 25,
    minApprovedTasks: 1,
    minExperienceLevel: "Intermediate",
    requirePortfolio: true,
    screeningQuestions: [
      "How did you evaluate model quality or catch silent data leakage in your last ML build?",
      "Describe how you kept inference latency and cost predictable under load.",
    ],
    evaluationRubric: [
      "Reproducible metrics/evals mindset rather than demo-only notebooks",
      "Strong Python + API integration track record",
    ],
  },
  {
    key: "security-devops",
    label: "Security & Infrastructure",
    summary: "RBAC hardening, CI/CD pipelines, rate-limiting, and observability.",
    recommendedSkills: ["Docker", "Linux", "C", "Node.js"],
    minProofScore: 35,
    minApprovedTasks: 2,
    minExperienceLevel: "Advanced",
    requirePortfolio: true,
    screeningQuestions: [
      "Which OWASP/authorization flaw have you found or fixed, and how did you verify the fix?",
      "How do you design least-privilege access across teams and audit sensitive actions?",
    ],
    evaluationRubric: [
      "Demonstrates security-first verification and clean audit practices",
      "High Forge proof score + code review track record",
    ],
  },
];

const EXP_RANK = {
  Any: 0,
  Beginner: 1,
  Intermediate: 2,
  Advanced: 3,
};

function computeCandidateReadiness({
  project,
  skillMatchScore = 100,
  proofSnapshot = {},
  experienceLevel = "Intermediate",
  portfolioUrl = "",
  screeningAnswers = [],
}) {
  const gate = project?.hiringGate || {};
  const minProofScore = Number(gate.minProofScore) || 0;
  const minApprovedTasks = Number(gate.minApprovedTasks) || 0;
  const minExp = gate.minExperienceLevel || "Any";
  const requirePortfolio = Boolean(gate.requirePortfolio);
  const questions = Array.isArray(gate.screeningQuestions) ? gate.screeningQuestions : [];

  const rep = Number(proofSnapshot.reputationScore) || 0;
  const approvedTasks = Number(proofSnapshot.approvedTasksCount) || 0;
  const codeEdits = Number(proofSnapshot.codeEditsCount) || 0;
  const hasPortfolio = Boolean(portfolioUrl && /^https?:\/\/\S+$/i.test(portfolioUrl.trim()));

  const answeredCount = Array.isArray(screeningAnswers)
    ? screeningAnswers.filter((a) => typeof a?.answer === "string" && a.answer.trim().length >= 15).length
    : 0;

  const gateChecks = [
    {
      key: "proofScore",
      label: `Proof Score >= ${minProofScore} pts`,
      required: minProofScore,
      actual: rep,
      passed: rep >= minProofScore,
    },
    {
      key: "approvedTasks",
      label: `Verified Tasks >= ${minApprovedTasks}`,
      required: minApprovedTasks,
      actual: approvedTasks,
      passed: approvedTasks >= minApprovedTasks,
    },
    {
      key: "experience",
      label: `Experience >= ${minExp}`,
      required: minExp,
      actual: experienceLevel,
      passed: (EXP_RANK[experienceLevel] || 1) >= (EXP_RANK[minExp] || 0),
    },
    {
      key: "portfolio",
      label: requirePortfolio ? "GitHub / Portfolio Link Required" : "Portfolio Link Optional",
      required: requirePortfolio,
      actual: hasPortfolio ? "Provided" : "Missing",
      passed: !requirePortfolio || hasPortfolio,
    },
  ];

  if (questions.length > 0) {
    gateChecks.push({
      key: "screening",
      label: `Screening Answers (${questions.length} prompts)`,
      required: questions.length,
      actual: answeredCount,
      passed: answeredCount >= questions.length,
    });
  }

  // Weighted readiness score (0–100) for fast zero-waste Startup sorting
  const skillComponent = Math.round((Math.min(100, skillMatchScore) / 100) * 40);
  const proofTarget = Math.max(minProofScore, 20);
  const taskTarget = Math.max(minApprovedTasks, 1);
  const proofRatio = Math.min(1, rep / proofTarget);
  const taskRatio = Math.min(1, approvedTasks / taskTarget);
  const editBonus = Math.min(5, codeEdits);
  const proofComponent = Math.round(proofRatio * 15 + taskRatio * 10 + editBonus);
  const expComponent = (EXP_RANK[experienceLevel] || 1) >= (EXP_RANK[minExp] || 0) ? 15 : 5;
  const portfolioComponent = hasPortfolio ? 8 : requirePortfolio ? 0 : 5;
  const answerComponent =
    questions.length > 0 ? Math.round((answeredCount / questions.length) * 7) : 7;

  const readinessScore = Math.min(
    100,
    skillComponent + proofComponent + expComponent + portfolioComponent + answerComponent
  );

  const failedHardGate =
    !gateChecks.find((g) => g.key === "proofScore")?.passed ||
    !gateChecks.find((g) => g.key === "approvedTasks")?.passed ||
    !gateChecks.find((g) => g.key === "experience")?.passed ||
    !gateChecks.find((g) => g.key === "portfolio")?.passed;

  let qualificationStatus = "QUALIFIED";
  if (failedHardGate) {
    qualificationStatus = "BELOW_GATE";
  } else if (readinessScore < 65 || (questions.length > 0 && answeredCount < questions.length)) {
    qualificationStatus = "NEEDS_REVIEW";
  }

  const passedReasons = gateChecks.filter((g) => g.passed).map((g) => `${g.label} (actual: ${g.actual})`);
  const failedReasons = gateChecks
    .filter((g) => !g.passed)
    .map((g) => `${g.label} — your current value is ${g.actual}`);

  return {
    gateChecks,
    readinessScore,
    passedReasons,
    failedReasons,
    qualificationStatus,
  };
}

module.exports = {
  HIRING_BLUEPRINTS,
  computeCandidateReadiness,
};
