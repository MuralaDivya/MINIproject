import { AptitudeResult } from '../types/index.js';
export type { AptitudeResult };

export interface AptitudeQuestion {
  id: string;
  category: 'quantitative' | 'logical' | 'verbal' | 'data_interpretation';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export const REAL_APTITUDE_QUESTION_BANK: AptitudeQuestion[] = [
  // 1. Quantitative Reasoning
  {
    id: 'quant_01',
    category: 'quantitative',
    question: 'A machine produces 240 units in 4 hours. If two identical machines work together at the same constant rate, how many units will they produce in 7 hours?',
    options: ['420 units', '840 units', '680 units', '720 units'],
    correctIndex: 1,
    explanation: 'One machine rate = 60 units/hr. Two machines = 120 units/hr. In 7 hours: 120 × 7 = 840 units.',
    difficulty: 'easy'
  },
  {
    id: 'quant_02',
    category: 'quantitative',
    question: 'An investment portfolio increases in value by 20% in the first year and then decreases by 10% in the second year. What is the net overall percentage change over the two-year period?',
    options: ['+10% net gain', '+8% net gain', '+5% net gain', '+12% net gain'],
    correctIndex: 1,
    explanation: '100 × 1.20 = 120; 120 × 0.90 = 108. Net overall change = +8%.',
    difficulty: 'medium'
  },
  {
    id: 'quant_03',
    category: 'quantitative',
    question: 'If a project team of 6 engineers completes a data pipeline in 15 days, how many engineers at the same pace are needed to complete the identical pipeline in 10 days?',
    options: ['8 engineers', '9 engineers', '10 engineers', '12 engineers'],
    correctIndex: 1,
    explanation: 'Total effort = 6 × 15 = 90 engineer-days. 90 / 10 = 9 engineers.',
    difficulty: 'easy'
  },
  {
    id: 'quant_04',
    category: 'quantitative',
    question: 'A bag contains 5 blue marbles, 4 green marbles, and 3 red marbles. If two marbles are drawn at random without replacement, what is the probability both are blue?',
    options: ['5/33', '10/66', '5/18', '25/144'],
    correctIndex: 0,
    explanation: '(5/12) × (4/11) = 20/132 = 5/33.',
    difficulty: 'medium'
  },
  {
    id: 'quant_05',
    category: 'quantitative',
    question: 'A cloud server processes requests at ₹0.04 per 1,000 calls. If daily traffic grows from 250,000 calls to 400,000 calls, what is the additional monthly (30-day) compute cost?',
    options: ['₹120', '₹180', '₹240', '₹300'],
    correctIndex: 1,
    explanation: 'Extra calls/day = 150,000 = 150 blocks of 1,000. Daily extra cost = 150 × ₹0.04 = ₹6/day. Over 30 days = 6 × 30 = ₹180.',
    difficulty: 'hard'
  },
  {
    id: 'quant_06',
    category: 'quantitative',
    question: 'Two trains travel toward each other from cities 540 km apart at speeds of 70 km/h and 80 km/h. After how many hours will they meet?',
    options: ['3.2 hours', '3.6 hours', '4.0 hours', '4.5 hours'],
    correctIndex: 1,
    explanation: 'Relative speed = 70 + 80 = 150 km/h. Time = 540 / 150 = 3.6 hours.',
    difficulty: 'medium'
  },

  // 2. Logical Reasoning
  {
    id: 'logic_01',
    category: 'logical',
    question: 'Consider the statements: 1. All algorithms require finite steps. 2. Some finite procedures are deterministic. Which conclusion strictly follows?',
    options: [
      'All algorithms are deterministic.',
      'Some procedures that require finite steps are deterministic.',
      'No deterministic procedures are algorithms.',
      'All deterministic procedures are algorithms.'
    ],
    correctIndex: 1,
    explanation: 'Statement 2 directly implies some finite procedures are deterministic; since algorithms require finite steps, option B is strictly valid.',
    difficulty: 'medium'
  },
  {
    id: 'logic_02',
    category: 'logical',
    question: 'Number sequence: 4, 9, 19, 39, 79, ___. Which number completes the pattern?',
    options: ['119', '149', '159', '169'],
    correctIndex: 2,
    explanation: 'Pattern is (Previous × 2) + 1: (79 × 2) + 1 = 159.',
    difficulty: 'easy'
  },
  {
    id: 'logic_03',
    category: 'logical',
    question: 'Five microservices (A, B, C, D, E): B deploys only after A. C must deploy before A. E depends on D, and D depends on B. Which service deploys first?',
    options: ['Service A', 'Service B', 'Service C', 'Service D'],
    correctIndex: 2,
    explanation: 'Dependency chain is C -> A -> B -> D -> E, so C deploys first.',
    difficulty: 'medium'
  },
  {
    id: 'logic_04',
    category: 'logical',
    question: 'If "DATA" is encoded as "EBUB" and "QUERY" as "RVFSZ", how is "STACK" encoded?',
    options: ['TUBDL', 'TUADK', 'RUBCL', 'SUBDL'],
    correctIndex: 0,
    explanation: 'Each letter shifts +1: S->T, T->U, A->B, C->D, K->L = TUBDL.',
    difficulty: 'easy'
  },
  {
    id: 'logic_05',
    category: 'logical',
    question: 'If it rains on Tuesday, the deployment is postponed. The deployment was NOT postponed on Tuesday. What must be true?',
    options: [
      'It rained heavily on Tuesday.',
      'It did not rain on Tuesday.',
      'The deployment happened on Wednesday.',
      'None of the statements can be concluded.'
    ],
    correctIndex: 1,
    explanation: 'By modus tollens (if P -> Q, and not Q, then not P): since deployment was not postponed, it did not rain on Tuesday.',
    difficulty: 'hard'
  },
  {
    id: 'logic_06',
    category: 'logical',
    question: 'In a row of 40 applicants, Priya is 14th from the front and Arjun is 19th from the back. How many applicants sit strictly between them?',
    options: ['6 applicants', '7 applicants', '8 applicants', '9 applicants'],
    correctIndex: 1,
    explanation: 'Arjun position from front = 40 - 19 + 1 = 22nd. Strictly between 14th and 22nd: 22 - 14 - 1 = 7 applicants.',
    difficulty: 'hard'
  },

  // 3. Verbal Ability
  {
    id: 'verbal_01',
    category: 'verbal',
    question: 'Choose the best word: "The engineering team adopted an ________ architecture so individual node failures would not crash the whole system."',
    options: ['ambiguous', 'ephemeral', 'resilient', 'archaic'],
    correctIndex: 2,
    explanation: '"Resilient" means able to recover quickly or withstand failures without collapsing.',
    difficulty: 'easy'
  },
  {
    id: 'verbal_02',
    category: 'verbal',
    question: 'Read: "While automated regression tests detect execution bugs, they cannot verify whether product requirements satisfy real customer needs." What is the main implication?',
    options: [
      'Automated regression testing is unnecessary.',
      'Automated testing should be paired with user acceptance and requirements validation.',
      'Customer expectations are always execution bugs.',
      'Syntax bugs are the only metric worth tracking.'
    ],
    correctIndex: 1,
    explanation: 'Automated tests cover technical execution, so product validation requires complementary user/requirements review.',
    difficulty: 'medium'
  },
  {
    id: 'verbal_03',
    category: 'verbal',
    question: 'Select the sentence with correct subject-verb agreement:',
    options: [
      'Each of the candidate algorithms have demonstrated linear complexity.',
      'Each of the candidate algorithms has demonstrated linear complexity.',
      'Each of the candidate algorithms are demonstrating linear complexity.',
      'Each of the candidate algorithms were demonstrated linear complexity.'
    ],
    correctIndex: 1,
    explanation: '"Each" is singular and takes the singular auxiliary verb "has".',
    difficulty: 'medium'
  },
  {
    id: 'verbal_04',
    category: 'verbal',
    question: 'Which word is an antonym of "OBSOLETE"?',
    options: ['Redundant', 'Contemporary', 'Desolate', 'Incongruous'],
    correctIndex: 1,
    explanation: '"Obsolete" means outdated; "Contemporary" means modern or current.',
    difficulty: 'easy'
  },
  {
    id: 'verbal_05',
    category: 'verbal',
    question: 'Select the word closest in meaning to "MITIGATE":',
    options: ['Aggravate', 'Alleviate', 'Fabricate', 'Negate'],
    correctIndex: 1,
    explanation: '"Mitigate" means to make less severe or serious, synonymous with "Alleviate".',
    difficulty: 'medium'
  },
  {
    id: 'verbal_06',
    category: 'verbal',
    question: 'Complete the analogy: DOCUMENTATION : MAINTAINABILITY :: BENCHMARK : ________',
    options: ['VERIFICATION', 'DEPRECATION', 'OBFUSCATION', 'OVERFITTING'],
    correctIndex: 0,
    explanation: 'Documentation supports maintainability just as a benchmark supports empirical verification.',
    difficulty: 'hard'
  },

  // 4. Data Interpretation
  {
    id: 'data_01',
    category: 'data_interpretation',
    question: 'A SaaS platform logs active users across 4 quarters: Q1: 40,000; Q2: 52,000; Q3: 65,000; Q4: 78,000. What is the percentage increase from Q1 to Q4?',
    options: ['80%', '95%', '90%', '75%'],
    correctIndex: 1,
    explanation: '((78,000 - 40,000) / 40,000) × 100 = 95%.',
    difficulty: 'easy'
  },
  {
    id: 'data_02',
    category: 'data_interpretation',
    question: 'In a log of 1,200 support tickets, 35% are network issues, 45% are software bugs, and the rest are hardware failures. How many hardware failure tickets are there?',
    options: ['200 tickets', '240 tickets', '280 tickets', '180 tickets'],
    correctIndex: 1,
    explanation: 'Hardware % = 100 - (35 + 45) = 20%. 20% of 1,200 = 240.',
    difficulty: 'easy'
  },
  {
    id: 'data_03',
    category: 'data_interpretation',
    question: 'Server A serves 500 req/s at 20 ms latency; Server B serves 800 req/s at 30 ms. What is the weighted mean latency across both servers?',
    options: ['25.0 ms', '26.15 ms', '27.42 ms', '28.0 ms'],
    correctIndex: 1,
    explanation: '(500×20 + 800×30) / (500 + 800) = 34,000 / 1,300 ≈ 26.15 ms.',
    difficulty: 'medium'
  },
  {
    id: 'data_04',
    category: 'data_interpretation',
    question: 'A classifier outputs 160 True Positives, 40 False Positives, 700 True Negatives, and 100 False Negatives. What is its Precision?',
    options: ['80%', '61.5%', '70%', '85%'],
    correctIndex: 0,
    explanation: 'Precision = TP / (TP + FP) = 160 / (160 + 40) = 80%.',
    difficulty: 'medium'
  },
  {
    id: 'data_05',
    category: 'data_interpretation',
    question: 'From the same confusion matrix (TP=160, FP=40, TN=700, FN=100), what is the Recall (Sensitivity)?',
    options: ['80.0%', '61.5%', '72.4%', '87.5%'],
    correctIndex: 1,
    explanation: 'Recall = TP / (TP + FN) = 160 / (160 + 100) = 160 / 260 ≈ 61.5%.',
    difficulty: 'hard'
  },
  {
    id: 'data_06',
    category: 'data_interpretation',
    question: 'A SQL query takes 4.0 seconds before indexing. Adding a B-tree index reduces execution time by 87.5%. What is the new query time in milliseconds?',
    options: ['400 ms', '500 ms', '600 ms', '350 ms'],
    correctIndex: 1,
    explanation: 'Remaining time = 12.5% of 4.0s = 0.5 seconds = 500 ms.',
    difficulty: 'hard'
  }
];

export function getSampledAptitudeQuestions(options?: {
  count?: number;
  category?: string;
  difficulty?: string;
}): AptitudeQuestion[] {
  let pool = [...REAL_APTITUDE_QUESTION_BANK];
  if (options?.category && options.category !== 'all') {
    pool = pool.filter((q) => q.category === options.category);
  }
  if (options?.difficulty && options.difficulty !== 'all') {
    pool = pool.filter((q) => q.difficulty === options.difficulty);
  }

  // Fisher-Yates shuffle per session so repeated attempts draw balanced random subsets
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const count = Math.min(pool.length, Math.max(4, options?.count || 12));
  return pool.slice(0, count);
}

export interface AptitudeSubmission {
  answers: Record<string, number>;
  questionIds?: string[];
  timeSpentSeconds: number;
}

export function evaluateAptitudeSubmission(submission: AptitudeSubmission): AptitudeResult {
  const { answers, timeSpentSeconds, questionIds } = submission;
  const answerKeys = Object.keys(answers);
  const targetQuestions =
    questionIds && questionIds.length > 0
      ? REAL_APTITUDE_QUESTION_BANK.filter((q) => questionIds.includes(q.id))
      : answerKeys.length > 0
      ? REAL_APTITUDE_QUESTION_BANK.filter((q) => answerKeys.includes(q.id))
      : REAL_APTITUDE_QUESTION_BANK;

  const evaluatedSet = targetQuestions.length > 0 ? targetQuestions : REAL_APTITUDE_QUESTION_BANK;

  let correctCount = 0;
  const categoryStats: Record<string, { total: number; correct: number }> = {};

  const itemReview = evaluatedSet.map((q) => {
    const selected = answers[q.id] !== undefined ? answers[q.id] : null;
    const isCorrect = selected === q.correctIndex;

    if (!categoryStats[q.category]) {
      categoryStats[q.category] = { total: 0, correct: 0 };
    }
    categoryStats[q.category].total++;
    if (isCorrect) {
      categoryStats[q.category].correct++;
      correctCount++;
    }

    return {
      id: q.id,
      category: q.category,
      difficulty: q.difficulty,
      question: q.question,
      options: q.options,
      selectedAnswerIndex: selected,
      correctAnswerIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation
    };
  });

  const totalQuestions = evaluatedSet.length;
  const accuracyPercentage = Math.round((correctCount / Math.max(1, totalQuestions)) * 100);

  const categoryBreakdown: Record<string, any> = {};
  const strengths: string[] = [];
  const weaknesses: string[] = [];

  for (const [cat, stats] of Object.entries(categoryStats)) {
    const acc = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
    const status = acc >= 75 ? 'strong' : acc >= 50 ? 'moderate' : 'needs_work';

    categoryBreakdown[cat] = {
      total: stats.total,
      correct: stats.correct,
      accuracy: acc,
      status
    };

    const formattedName = cat.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase());
    if (acc >= 75) {
      strengths.push(`${formattedName} (${acc}% accuracy)`);
    } else {
      weaknesses.push(`${formattedName} (${acc}% accuracy - targeted practice recommended)`);
    }
  }

  return {
    overallScore: accuracyPercentage,
    totalQuestions,
    correctCount,
    accuracyPercentage,
    timeSpentSeconds,
    categoryBreakdown,
    strengths,
    weaknesses,
    itemReview
  };
}
