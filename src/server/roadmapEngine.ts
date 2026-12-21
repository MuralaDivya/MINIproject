import { calculateDetailedSkillGap } from './careerMatchingEngine.js';
import { getLearningProgressMap } from './db.js';
import { canonicalizeSkill, areSkillsEquivalent } from './skillNormalizer.js';
import { SKILL_PREREQUISITE_DAG } from './knowledgeGraphEngine.js';
import { LearningResourceLink, LearningRoadmapItem, LearningRoadmapResponse, UserProfile } from '../types/index.js';

interface SkillMetadata {
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  prerequisites: string[];
  estimatedHours: number;
  whyItMatters: string;
  resources: LearningResourceLink[];
}

const VERIFIED_SKILL_RESOURCES: Array<{ match: RegExp; meta: SkillMetadata }> = [
  {
    match: /\bpython\b/i,
    meta: {
      difficulty: 'Beginner',
      prerequisites: ['Basic computer literacy'],
      estimatedHours: 24,
      whyItMatters: 'Python is a primary language for data analysis, automation, and machine learning.',
      resources: [
        { title: 'Official Python Tutorial', provider: 'Python.org', url: 'https://docs.python.org/3/tutorial/', verified: true },
        { title: 'Scientific Computing with Python', provider: 'freeCodeCamp', url: 'https://www.freecodecamp.org/learn/scientific-computing-with-python/', verified: true }
      ]
    }
  },
  {
    match: /\b(sql|postgres|postgresql|mysql|database|sqlite)\b/i,
    meta: {
      difficulty: 'Beginner',
      prerequisites: ['Spreadsheet or tabular data familiarity'],
      estimatedHours: 16,
      whyItMatters: 'SQL lets you query, filter, and summarize structured data stored in databases.',
      resources: [
        { title: 'SQLBolt Interactive Lessons', provider: 'SQLBolt', url: 'https://sqlbolt.com/', verified: true },
        { title: 'PostgreSQL Tutorial', provider: 'PostgreSQL Docs', url: 'https://www.postgresql.org/docs/current/tutorial.html', verified: true }
      ]
    }
  },
  {
    match: /\b(tableau|power bi|visualization|matplotlib|looker)\b/i,
    meta: {
      difficulty: 'Beginner',
      prerequisites: ['SQL', 'Statistics'],
      estimatedHours: 14,
      whyItMatters: 'Charts and dashboards help teams understand trends and make decisions quickly.',
      resources: [
        { title: 'Tableau Free Training Videos', provider: 'Tableau', url: 'https://www.tableau.com/learn/training', verified: true },
        { title: 'Power BI Learning Path', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/training/powerplatform/power-bi', verified: true }
      ]
    }
  },
  {
    match: /\b(pandas|numpy|data analysis|statistics|statistical|r)\b/i,
    meta: {
      difficulty: 'Intermediate',
      prerequisites: ['Python', 'Statistics'],
      estimatedHours: 20,
      whyItMatters: 'Data cleaning and statistical analysis turn raw records into reliable insights.',
      resources: [
        { title: 'Pandas Getting Started Guides', provider: 'Pandas Docs', url: 'https://pandas.pydata.org/docs/getting_started/index.html', verified: true },
        { title: 'Statistics and Probability', provider: 'Khan Academy', url: 'https://www.khanacademy.org/math/statistics-probability', verified: true }
      ]
    }
  },
  {
    match: /\b(machine learning|scikit|tensorflow|pytorch|deep learning|ai)\b/i,
    meta: {
      difficulty: 'Intermediate',
      prerequisites: ['Python', 'Statistics', 'NumPy'],
      estimatedHours: 30,
      whyItMatters: 'Machine learning models detect patterns and forecast outcomes from historical data.',
      resources: [
        { title: 'Scikit-Learn Tutorials', provider: 'Scikit-Learn Docs', url: 'https://scikit-learn.org/stable/tutorial/index.html', verified: true },
        { title: 'Machine Learning Crash Course', provider: 'Google Developers', url: 'https://developers.google.com/machine-learning/crash-course', verified: true }
      ]
    }
  },
  {
    match: /\b(javascript|typescript|react|html|css|web)\b/i,
    meta: {
      difficulty: 'Beginner',
      prerequisites: ['HTML', 'JavaScript'],
      estimatedHours: 24,
      whyItMatters: 'Modern web technologies are essential for building interactive user interfaces and web applications.',
      resources: [
        { title: 'MDN Web Docs: Learn Web Development', provider: 'MDN', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development', verified: true },
        { title: 'React Official Learn Guide', provider: 'React.dev', url: 'https://react.dev/learn', verified: true }
      ]
    }
  },
  {
    match: /\b(docker|kubernetes|aws|azure|gcp|cloud)\b/i,
    meta: {
      difficulty: 'Intermediate',
      prerequisites: ['Docker', 'Command line basics'],
      estimatedHours: 20,
      whyItMatters: 'Cloud and container skills allow software and data pipelines to run reliably at scale.',
      resources: [
        { title: 'Docker Getting Started', provider: 'Docker Docs', url: 'https://docs.docker.com/get-started/', verified: true },
        { title: 'Cloud Computing Training', provider: 'Google Cloud Skills Boost', url: 'https://www.cloudskillsboost.google/', verified: true }
      ]
    }
  },
  {
    match: /\b(git|github|version control)\b/i,
    meta: {
      difficulty: 'Beginner',
      prerequisites: ['Command line basics'],
      estimatedHours: 6,
      whyItMatters: 'Version control tracks code changes safely and is required for team software collaboration.',
      resources: [
        { title: 'Pro Git Book (Free)', provider: 'Git SCM', url: 'https://git-scm.com/book/en/v2', verified: true }
      ]
    }
  },
  {
    match: /\b(excel|spreadsheet)\b/i,
    meta: {
      difficulty: 'Beginner',
      prerequisites: ['Basic spreadsheet familiarity'],
      estimatedHours: 10,
      whyItMatters: 'Spreadsheets remain one of the fastest ways to inspect, clean, and summarize business datasets.',
      resources: [
        { title: 'Excel Video Training', provider: 'Microsoft Support', url: 'https://support.microsoft.com/en-us/excel', verified: true }
      ]
    }
  }
];

function lookupSkillMetadata(skillName: string, importance: 'critical' | 'high' | 'medium', targetRoleTitle: string): SkillMetadata {
  const canon = canonicalizeSkill(skillName);
  const dagPrereqs = SKILL_PREREQUISITE_DAG
    .filter((e) => e.target === canon)
    .map((e) => e.prereq.replace(/\b\w/g, (c) => c.toUpperCase()));

  for (const entry of VERIFIED_SKILL_RESOURCES) {
    if (entry.match.test(skillName)) {
      return {
        ...entry.meta,
        prerequisites: dagPrereqs.length > 0 ? dagPrereqs : entry.meta.prerequisites
      };
    }
  }

  return {
    difficulty: importance === 'critical' ? 'Beginner' : importance === 'high' ? 'Intermediate' : 'Advanced',
    prerequisites: dagPrereqs.length > 0 ? dagPrereqs : [`Fundamentals of ${targetRoleTitle}`],
    estimatedHours: importance === 'critical' ? 14 : 10,
    whyItMatters: `${skillName} is listed among the occupational requirements for ${targetRoleTitle} and helps close a direct skill gap.`,
    resources: [
      {
        title: `Explore ${skillName} on O*NET OnLine`,
        provider: 'O*NET OnLine',
        url: `https://www.onetonline.org/find/result?s=${encodeURIComponent(skillName)}`,
        verified: true
      },
      {
        title: `freeCodeCamp Learning Curriculum`,
        provider: 'freeCodeCamp',
        url: 'https://www.freecodecamp.org/learn/',
        verified: true
      }
    ]
  };
}

export async function generateLearningRoadmap(
  profile: UserProfile,
  targetOccupation?: string
): Promise<LearningRoadmapResponse> {
  const target = (targetOccupation || profile.targetCareer || '15-2051.01').trim();
  const gap = await calculateDetailedSkillGap(profile, target);
  const progressMap = await getLearningProgressMap(profile.id);

  const priorityOrder = { critical: 0, high: 1, medium: 2 };
  const sortedMissing = [...gap.missingSkills].sort(
    (a, b) => priorityOrder[a.importance] - priorityOrder[b.importance]
  );

  const combinedQueue = [
    ...sortedMissing.slice(0, 8),
    ...gap.moderateSkills.slice(0, Math.max(0, 8 - sortedMissing.length))
  ];

  // Build prerequisite-aware DAG ordering over the queue
  const queueCanons = new Set(combinedQueue.map((q) => canonicalizeSkill(q.skillName)));
  const orderedQueue: typeof combinedQueue = [];
  const placed = new Set<string>();

  const placeItem = (item: (typeof combinedQueue)[0]) => {
    const canon = canonicalizeSkill(item.skillName);
    if (placed.has(canon)) return;
    // Place any in-queue DAG prerequisites first!
    for (const edge of SKILL_PREREQUISITE_DAG) {
      if (edge.target === canon && queueCanons.has(edge.prereq) && !placed.has(edge.prereq)) {
        const prereqItem = combinedQueue.find((q) => canonicalizeSkill(q.skillName) === edge.prereq);
        if (prereqItem) placeItem(prereqItem);
      }
    }
    placed.add(canon);
    orderedQueue.push(item);
  };

  for (const item of combinedQueue) {
    placeItem(item);
  }

  const userKnownSkills = [...(profile.technicalSkills || []), ...(profile.softSkills || [])];

  const items: LearningRoadmapItem[] = orderedQueue.map((skillItem, idx) => {
    const meta = lookupSkillMetadata(skillItem.skillName, skillItem.importance, gap.occupation.title);
    const savedProgress = progressMap.get(skillItem.skillName.toLowerCase().trim());

    const unmetPrerequisites = meta.prerequisites.filter((p) => {
      const pLower = p.toLowerCase();
      if (pLower.includes('basic') || pLower.includes('none') || pLower.includes('fundamentals')) return false;
      const alreadyOnProfile = userKnownSkills.some((u) => areSkillsEquivalent(u, p));
      const completedInRoadmap = progressMap.get(pLower)?.completed || false;
      return !alreadyOnProfile && !completedInRoadmap;
    });

    return {
      id: `rm_${idx}_${skillItem.skillName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      order: idx + 1,
      skillName: skillItem.skillName,
      importance: skillItem.importance,
      difficulty: meta.difficulty,
      whyItMatters: meta.whyItMatters,
      prerequisites: meta.prerequisites,
      unmetPrerequisites,
      estimatedHours: meta.estimatedHours,
      resources: meta.resources,
      completed: savedProgress?.completed || false,
      completedAt: savedProgress?.completedAt
    };
  });

  const completedCount = items.filter((i) => i.completed).length;

  return {
    targetOccupation: {
      code: gap.occupation.code,
      title: gap.occupation.title,
      datasetSource: gap.occupation.datasetSource
    },
    totalItems: items.length,
    completedCount,
    items
  };
}
