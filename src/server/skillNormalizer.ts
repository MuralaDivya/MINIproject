/**
 * Canonical Skill Normalization & Boundary-Safe Equivalence Engine.
 * Eliminates substring collision defects (e.g. "java" vs "javascript", "c" vs "css")
 * and maps industry/academic synonyms to unified canonical tokens.
 */

const SKILL_SYNONYM_MAP: Record<string, string> = {
  'js': 'javascript',
  'ecmascript': 'javascript',
  'es6': 'javascript',
  'ts': 'typescript',
  'py': 'python',
  'python3': 'python',
  'sklearn': 'scikit-learn',
  'scikit learn': 'scikit-learn',
  'postgres': 'postgresql',
  'psql': 'postgresql',
  'mysql workbench': 'mysql',
  'ms sql': 'microsoft sql server',
  'mssql': 'microsoft sql server',
  't-sql': 'sql',
  'pl/sql': 'sql',
  'structured query language': 'sql',
  'reactjs': 'react',
  'react.js': 'react',
  'nextjs': 'next.js',
  'nodejs': 'node.js',
  'node': 'node.js',
  'expressjs': 'express',
  'express.js': 'express',
  'vuejs': 'vue.js',
  'angularjs': 'angular',
  'ml': 'machine learning',
  'dl': 'deep learning',
  'ai': 'artificial intelligence',
  'genai': 'generative ai',
  'llm': 'large language models',
  'llms': 'large language models',
  'nlp': 'natural language processing',
  'cv': 'computer vision',
  'eda': 'exploratory data analysis',
  'powerbi': 'power bi',
  'microsoft power bi': 'power bi',
  'excel': 'microsoft excel',
  'ms excel': 'microsoft excel',
  'aws': 'amazon web services',
  'amazon web service': 'amazon web services',
  'gcp': 'google cloud platform',
  'google cloud': 'google cloud platform',
  'azure': 'microsoft azure',
  'k8s': 'kubernetes',
  'docker container': 'docker',
  'tf': 'tensorflow',
  'torch': 'pytorch',
  'np': 'numpy',
  'pd': 'pandas',
  'dsa': 'data structures and algorithms',
  'data structures': 'data structures and algorithms',
  'oops': 'object oriented programming',
  'oop': 'object oriented programming',
  'ci/cd': 'continuous integration',
  'cicd': 'continuous integration',
  'rest api': 'restful apis',
  'rest apis': 'restful apis',
  'restful api': 'restful apis',
  'html5': 'html',
  'css3': 'css',
  'html/css': 'html',
  'tailwind': 'tailwind css',
  'tailwindcss': 'tailwind css',
  'git/github': 'git',
  'github': 'git',
  'stats': 'statistics',
  'statistical analysis': 'statistics',
  'data viz': 'data visualization',
  'dataviz': 'data visualization',
  'bi': 'business intelligence',
  'cpp': 'c++',
  'csharp': 'c#'
};

const STOP_TOKENS = new Set([
  'and', 'or', 'of', 'the', 'in', 'for', 'to', 'with', 'a', 'an', 'using', 'software', 'tools', 'system', 'systems'
]);

export function canonicalizeSkill(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';
  if (SKILL_SYNONYM_MAP[cleaned]) {
    return SKILL_SYNONYM_MAP[cleaned];
  }
  return cleaned;
}

export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#./-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_TOKENS.has(t));
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const regexCache = new Map<string, RegExp>();

function getBoundaryRegex(term: string): RegExp {
  let cached = regexCache.get(term);
  if (!cached) {
    cached = new RegExp(`(^|[^a-z0-9+#])${escapeRegExp(term)}($|[^a-z0-9+#])`, 'i');
    if (regexCache.size < 5000) {
      regexCache.set(term, cached);
    }
  }
  return cached;
}

/**
 * Checks whether a needle skill appears as a standalone phrase/token inside a haystack text,
 * preventing false positives such as "java" inside "javascript" or "c" inside "css".
 */
export function containsSkillPhrase(haystackText: string, skill: string): boolean {
  const canonicalNeedle = canonicalizeSkill(skill);
  if (!canonicalNeedle || canonicalNeedle.length < 2) return false;

  const normalizedHaystack = haystackText.toLowerCase();
  if (normalizedHaystack === canonicalNeedle) return true;

  if (normalizedHaystack.includes(canonicalNeedle)) {
    if (getBoundaryRegex(canonicalNeedle).test(normalizedHaystack)) return true;
  }

  // Also check raw skill form if synonym mapped
  const rawLower = skill.toLowerCase().trim();
  if (rawLower !== canonicalNeedle && rawLower.length >= 2 && normalizedHaystack.includes(rawLower)) {
    if (getBoundaryRegex(rawLower).test(normalizedHaystack)) return true;
  }

  return false;
}

/**
 * Boundary-safe semantic/lexical equivalence between two skill strings.
 */
export function areSkillsEquivalent(skillA: string, skillB: string): boolean {
  const a = canonicalizeSkill(skillA);
  const b = canonicalizeSkill(skillB);
  if (!a || !b) return false;
  if (a === b) return true;

  // Explicit guard against classic substring traps
  if ((a === 'java' && b === 'javascript') || (a === 'javascript' && b === 'java')) return false;
  if ((a === 'sql' && b === 'nosql') || (a === 'nosql' && b === 'sql')) return false;
  if ((a === 'c' && (b === 'c++' || b === 'c#' || b === 'css')) || (b === 'c' && (a === 'c++' || a === 'c#' || a === 'css'))) {
    return false;
  }

  // Exact multi-word phrase boundary containment (e.g., "python" in "python programming")
  if (a.length >= 4 && b.includes(a) && containsSkillPhrase(b, a)) return true;
  if (b.length >= 4 && a.includes(b) && containsSkillPhrase(a, b)) return true;

  // Token Jaccard overlap for compound O*NET/ESCO skills (e.g., "Database Management System Software" vs "Database Management")
  if (a.includes(' ') && b.includes(' ')) {
    const tokensA = new Set(tokenizeText(a));
    const tokensB = new Set(tokenizeText(b));
    if (tokensA.size >= 2 && tokensB.size >= 2) {
      let intersection = 0;
      for (const t of tokensA) {
        if (tokensB.has(t)) intersection++;
      }
      const minLen = Math.min(tokensA.size, tokensB.size);
      if (intersection >= 2 && intersection / minLen >= 0.75) {
        return true;
      }
    }
  }

  return false;
}
