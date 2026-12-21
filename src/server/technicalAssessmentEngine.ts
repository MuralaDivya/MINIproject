import { TechnicalAssessmentResult } from '../types/index.js';
export type { TechnicalAssessmentResult };

export type TechnicalDomain = 'data_ml' | 'fullstack_web' | 'cloud_devops' | 'core_it_db';

export interface TechnicalQuestion {
  id: string;
  domain: TechnicalDomain;
  skillTag: string;
  question: string;
  codeSnippet?: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'intermediate' | 'advanced';
}

export const TECHNICAL_QUESTION_BANK: TechnicalQuestion[] = [
  // Domain 1: Data & Machine Learning
  {
    id: 'tech_sql_01',
    domain: 'data_ml',
    skillTag: 'SQL',
    question: 'In PostgreSQL, which window function calculates the cumulative running sum of the "revenue" column ordered by "transaction_date"?',
    codeSnippet: 'SELECT transaction_date, revenue,\n  ____(revenue) OVER (ORDER BY transaction_date) AS running_total\nFROM transactions;',
    options: ['SUM', 'ROW_NUMBER', 'CUME_DIST', 'LAG'],
    correctIndex: 0,
    explanation: 'SUM() combined with OVER (ORDER BY ...) computes cumulative running totals across rows.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_pandas_01',
    domain: 'data_ml',
    skillTag: 'Pandas',
    question: 'In Pandas, which method imputes missing NaN values in a DataFrame column with the column median?',
    codeSnippet: 'df["income"] = df["income"].____(df["income"].median())',
    options: ['dropna', 'fillna', 'replace_null', 'interpolate_median'],
    correctIndex: 1,
    explanation: 'Series.fillna(value) replaces NaN entries with the supplied scalar or series.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_pandas_02',
    domain: 'data_ml',
    skillTag: 'Pandas',
    question: 'To retain all rows from DataFrame A and only matching rows from DataFrame B, which join type is used in pd.merge()?',
    options: ['how="inner"', 'how="left"', 'how="outer"', 'how="cross"'],
    correctIndex: 1,
    explanation: 'how="left" keeps all rows from the left DataFrame and aligns matches from the right DataFrame.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_ml_01',
    domain: 'data_ml',
    skillTag: 'Machine Learning',
    question: 'When evaluating a fraud detector with 99.8% non-fraud and 0.2% fraud cases, which metric is LEAST informative?',
    options: ['Precision-Recall AUC', 'F1-Score', 'Raw Accuracy', 'ROC-AUC'],
    correctIndex: 2,
    explanation: 'A trivial classifier predicting 100% negative hits 99.8% accuracy with zero fraud recall.',
    difficulty: 'advanced'
  },
  {
    id: 'tech_ml_02',
    domain: 'data_ml',
    skillTag: 'Scikit-Learn',
    question: 'Why must TF-IDF vocabulary or feature scalers be fitted exclusively on the training fold inside k-fold cross-validation?',
    options: [
      'To speed up GPU tensor allocation.',
      'To prevent data leakage from validation/test distributions into training statistics.',
      'Because StandardScaler cannot transform validation arrays.',
      'To increase regularization penalty automatically.'
    ],
    correctIndex: 1,
    explanation: 'Fitting preprocessing transformers on validation/test samples leaks target distribution information and inflates evaluation scores.',
    difficulty: 'advanced'
  },
  {
    id: 'tech_py_01',
    domain: 'data_ml',
    skillTag: 'Python',
    question: 'What is the average time complexity of key lookup in a Python built-in dict?',
    options: ['O(n)', 'O(log n)', 'O(1)', 'O(n log n)'],
    correctIndex: 2,
    explanation: 'Python dictionaries use hash tables yielding O(1) average lookup.',
    difficulty: 'intermediate'
  },

  // Domain 2: Full-Stack Software Engineering
  {
    id: 'tech_js_01',
    domain: 'fullstack_web',
    skillTag: 'JavaScript',
    question: 'What does console.log(typeof null) evaluate to in standard ECMAScript?',
    options: ['"null"', '"undefined"', '"object"', '"boolean"'],
    correctIndex: 2,
    explanation: 'Due to a legacy tag bit representation in the first JS engine, typeof null returns "object".',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_react_01',
    domain: 'fullstack_web',
    skillTag: 'React',
    question: 'What is the primary purpose of providing a unique, stable "key" prop when rendering lists in React?',
    options: [
      'To encrypt props passed to child components.',
      'To help React reconciliation identify which items changed, added, or removed without unnecessary DOM remounts.',
      'To automatically sort list items alphabetically.',
      'To share state across sibling hooks.'
    ],
    correctIndex: 1,
    explanation: 'Stable keys let React Fiber diff list elements accurately across renders.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_ts_01',
    domain: 'fullstack_web',
    skillTag: 'TypeScript',
    question: 'Which TypeScript utility type constructs a new type with all properties of UserProfile set to optional?',
    options: ['Required<UserProfile>', 'Partial<UserProfile>', 'Readonly<UserProfile>', 'Pick<UserProfile>'],
    correctIndex: 1,
    explanation: 'Partial<T> marks every top-level property on T as optional.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_api_01',
    domain: 'fullstack_web',
    skillTag: 'RESTful APIs',
    question: 'Which HTTP status code is most appropriate when an authenticated user lacks role permission to access an Admin endpoint?',
    options: ['401 Unauthorized', '403 Forbidden', '404 Not Found', '422 Unprocessable Entity'],
    correctIndex: 1,
    explanation: '401 indicates missing/invalid credentials; 403 indicates valid authentication without required authorization.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_git_01',
    domain: 'fullstack_web',
    skillTag: 'Git',
    question: 'Which Git command stages all modified, deleted, and untracked files inside the current directory tree?',
    options: ['git commit -a', 'git add .', 'git push --all', 'git merge --stage'],
    correctIndex: 1,
    explanation: 'git add . updates the staging index with new, modified, and deleted paths.',
    difficulty: 'intermediate'
  },

  // Domain 3: Cloud & DevOps
  {
    id: 'tech_docker_01',
    domain: 'cloud_devops',
    skillTag: 'Docker',
    question: 'In a Dockerfile, why is copying package.json and running npm install BEFORE copying src/ recommended?',
    options: [
      'Because npm install deletes source files.',
      'To maximize Docker layer caching so dependencies only reinstall when package manifests change.',
      'Docker requires dependencies in a separate OS user.',
      'It reduces runtime container memory limit by half.'
    ],
    correctIndex: 1,
    explanation: 'Docker caches unchanged layers; isolating dependency installation avoids rebuilding dependencies on every code edit.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_k8s_01',
    domain: 'cloud_devops',
    skillTag: 'Kubernetes',
    question: 'Which Kubernetes resource ensures a specified number of identical Pod replicas stay running and supports rolling updates?',
    options: ['ConfigMap', 'Deployment', 'Ingress', 'PersistentVolumeClaim'],
    correctIndex: 1,
    explanation: 'A Deployment manages ReplicaSets to keep desired pod counts alive and orchestrates zero-downtime rollouts.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_cicd_01',
    domain: 'cloud_devops',
    skillTag: 'Continuous Integration',
    question: 'What is the primary goal of running deterministic linting and unit tests in a CI pipeline before merging a pull request?',
    options: [
      'To bypass manual peer code reviews completely.',
      'To catch regressions, syntax errors, and broken contracts early before deployment.',
      'To automatically push database credentials into Git.',
      'To convert TypeScript directly into SQL.'
    ],
    correctIndex: 1,
    explanation: 'CI checks act as an automated quality gate catching integration regressions prior to merge.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_sec_01',
    domain: 'cloud_devops',
    skillTag: 'Security',
    question: 'Why should JWT signing secrets and database passwords NEVER be prefixed with VITE_ in a Vite + React application?',
    options: [
      'Vite refuses to boot if secrets start with VITE_.',
      'Variables starting with VITE_ are embedded into the public client JS bundle visible to any browser user.',
      'VITE_ variables expire every 15 minutes.',
      'Express cannot read VITE_ variables.'
    ],
    correctIndex: 1,
    explanation: 'Vite inlines VITE_* environment variables into client browser bundles, exposing any secret placed there.',
    difficulty: 'advanced'
  },

  // Domain 4: Core IT & Databases
  {
    id: 'tech_sql_02',
    domain: 'core_it_db',
    skillTag: 'SQL',
    question: 'What is the difference between WHERE and HAVING clauses in a SQL query?',
    options: [
      'WHERE filters rows after aggregation; HAVING filters before aggregation.',
      'WHERE filters individual rows before GROUP BY; HAVING filters aggregated groups afterward.',
      'WHERE and HAVING are exact aliases.',
      'HAVING only works on primary keys.'
    ],
    correctIndex: 1,
    explanation: 'WHERE filters pre-aggregation rows; HAVING applies predicates after GROUP BY.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_db_01',
    domain: 'core_it_db',
    skillTag: 'Database Systems',
    question: 'Which ACID property guarantees that a partially completed transaction is rolled back if an error or crash occurs?',
    options: ['Atomicity', 'Consistency', 'Isolation', 'Durability'],
    correctIndex: 0,
    explanation: 'Atomicity enforces all-or-nothing transaction commits.',
    difficulty: 'intermediate'
  },
  {
    id: 'tech_data_01',
    domain: 'core_it_db',
    skillTag: 'Data Architecture',
    question: 'What distinguishes ELT from traditional ETL in modern cloud analytics?',
    options: [
      'ELT loads raw data directly into the cloud warehouse and runs transformations inside the warehouse.',
      'ETL transforms data after loading into object storage.',
      'ELT cannot process SQL queries.',
      'ETL never requires extraction.'
    ],
    correctIndex: 0,
    explanation: 'ELT leverages scalable cloud warehouse engines (BigQuery, Snowflake) to transform raw loaded tables in place.',
    difficulty: 'advanced'
  },
  {
    id: 'tech_db_02',
    domain: 'core_it_db',
    skillTag: 'SQL Security',
    question: 'What is the primary defense against SQL Injection vulnerabilities in Node.js database queries?',
    options: [
      'Trimming leading spaces from user strings.',
      'Using parameterized queries / prepared statements rather than string concatenation.',
      'Base64-encoding the entire SQL command.',
      'Renaming database tables to random UUIDs.'
    ],
    correctIndex: 1,
    explanation: 'Parameterized bindings isolate SQL syntax from untrusted parameter values.',
    difficulty: 'intermediate'
  }
];

export const DATA_AND_SOFTWARE_QUESTION_BANK = TECHNICAL_QUESTION_BANK;

export function inferDomainFromCareer(career?: string): TechnicalDomain | 'all' {
  const c = (career || '').toLowerCase();
  if (!c) return 'all';
  if (/(data|machine learning|ml|ai|analyst|scientist|analytics)/i.test(c)) return 'data_ml';
  if (/(cloud|devops|sre|infrastructure|kubernetes|docker|platform|security)/i.test(c)) return 'cloud_devops';
  if (/(database|dba|systems|network|support|architect)/i.test(c)) return 'core_it_db';
  if (/(software|developer|frontend|backend|full.?stack|web|engineer|react|javascript)/i.test(c)) return 'fullstack_web';
  return 'all';
}

export function getTechnicalQuestionsForDomain(domain?: string, targetCareer?: string): TechnicalQuestion[] {
  const chosenDomain =
    domain && domain !== 'auto'
      ? (domain as TechnicalDomain | 'all')
      : inferDomainFromCareer(targetCareer);

  if (chosenDomain === 'all') {
    return TECHNICAL_QUESTION_BANK.slice(0, 10);
  }
  const primary = TECHNICAL_QUESTION_BANK.filter((q) => q.domain === chosenDomain);
  const supplementary = TECHNICAL_QUESTION_BANK.filter((q) => q.domain !== chosenDomain);
  // Return domain-matched questions first plus core SQL/Git bridge items up to 8 questions
  return [...primary, ...supplementary].slice(0, 8);
}

export interface TechnicalSubmission {
  answers: Record<string, number>;
  questionIds?: string[];
  domain?: string;
  timeSpentSeconds: number;
}

export function evaluateTechnicalSubmission(submission: TechnicalSubmission): TechnicalAssessmentResult {
  const { answers, timeSpentSeconds, questionIds, domain } = submission;
  const answerKeys = Object.keys(answers);

  const selectedBank =
    questionIds && questionIds.length > 0
      ? TECHNICAL_QUESTION_BANK.filter((q) => questionIds.includes(q.id))
      : answerKeys.length > 0
      ? TECHNICAL_QUESTION_BANK.filter((q) => answerKeys.includes(q.id))
      : TECHNICAL_QUESTION_BANK.slice(0, 10);

  const evaluatedSet = selectedBank.length > 0 ? selectedBank : TECHNICAL_QUESTION_BANK.slice(0, 10);

  let correctCount = 0;
  const skillStats: Record<string, { total: number; correct: number }> = {};

  const itemReview = evaluatedSet.map((q) => {
    const selected = answers[q.id] !== undefined ? answers[q.id] : null;
    const isCorrect = selected === q.correctIndex;

    if (!skillStats[q.skillTag]) {
      skillStats[q.skillTag] = { total: 0, correct: 0 };
    }
    skillStats[q.skillTag].total++;
    if (isCorrect) {
      skillStats[q.skillTag].correct++;
      correctCount++;
    }

    return {
      id: q.id,
      skillTag: q.skillTag,
      question: q.question,
      codeSnippet: q.codeSnippet,
      options: q.options,
      selectedAnswerIndex: selected,
      correctAnswerIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation
    };
  });

  const totalQuestions = evaluatedSet.length;
  const accuracyPercentage = Math.round((correctCount / Math.max(1, totalQuestions)) * 100);

  const skillMastery: Record<string, any> = {};
  const strengths: string[] = [];
  const weaknesses: string[] = [];

  for (const [skill, stats] of Object.entries(skillStats)) {
    const pct = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
    const status = pct >= 70 ? 'proficient' : 'review_recommended';

    skillMastery[skill] = {
      total: stats.total,
      correct: stats.correct,
      percentage: pct,
      status
    };

    if (pct >= 70) {
      strengths.push(`${skill} (${pct}% mastery)`);
    } else {
      weaknesses.push(`${skill} (${pct}% mastery - review recommended)`);
    }
  }

  return {
    overallScore: accuracyPercentage,
    domain: domain || 'general',
    totalQuestions,
    correctCount,
    accuracyPercentage,
    timeSpentSeconds,
    skillMastery,
    strengths,
    weaknesses,
    itemReview
  };
}
