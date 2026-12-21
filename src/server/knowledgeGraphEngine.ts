import { getDatabase, saveDatabaseToDisk } from './db.js';
import { canonicalizeSkill, tokenizeText } from './skillNormalizer.js';
import { KnowledgeGraphStats } from '../types/index.js';

// Verified directed skill prerequisite edges (source prerequisite -> target skill, strictly acyclic DAG)
export const SKILL_PREREQUISITE_DAG: Array<{ prereq: string; target: string }> = [
  { prereq: 'statistics', target: 'data analysis' },
  { prereq: 'python', target: 'pandas' },
  { prereq: 'python', target: 'numpy' },
  { prereq: 'numpy', target: 'scikit-learn' },
  { prereq: 'pandas', target: 'exploratory data analysis' },
  { prereq: 'statistics', target: 'machine learning' },
  { prereq: 'python', target: 'machine learning' },
  { prereq: 'machine learning', target: 'deep learning' },
  { prereq: 'deep learning', target: 'natural language processing' },
  { prereq: 'deep learning', target: 'computer vision' },
  { prereq: 'sql', target: 'postgresql' },
  { prereq: 'sql', target: 'mysql' },
  { prereq: 'sql', target: 'business intelligence' },
  { prereq: 'html', target: 'css' },
  { prereq: 'javascript', target: 'typescript' },
  { prereq: 'javascript', target: 'react' },
  { prereq: 'javascript', target: 'node.js' },
  { prereq: 'node.js', target: 'express' },
  { prereq: 'restful apis', target: 'continuous integration' },
  { prereq: 'docker', target: 'kubernetes' }
];

export const VERIFIED_RESOURCE_NODES: Array<{
  skill: string;
  title: string;
  provider: string;
  url: string;
}> = [
  { skill: 'python', title: 'Official Python Tutorial', provider: 'Python.org', url: 'https://docs.python.org/3/tutorial/' },
  { skill: 'sql', title: 'SQLBolt Interactive Lessons', provider: 'SQLBolt', url: 'https://sqlbolt.com/' },
  { skill: 'postgresql', title: 'PostgreSQL Tutorial', provider: 'PostgreSQL Docs', url: 'https://www.postgresql.org/docs/current/tutorial.html' },
  { skill: 'pandas', title: 'Pandas Getting Started Guides', provider: 'Pandas Docs', url: 'https://pandas.pydata.org/docs/getting_started/index.html' },
  { skill: 'machine learning', title: 'Machine Learning Crash Course', provider: 'Google Developers', url: 'https://developers.google.com/machine-learning/crash-course' },
  { skill: 'scikit-learn', title: 'Scikit-Learn Tutorials', provider: 'Scikit-Learn Docs', url: 'https://scikit-learn.org/stable/tutorial/index.html' },
  { skill: 'react', title: 'React Official Learn Guide', provider: 'React.dev', url: 'https://react.dev/learn' },
  { skill: 'javascript', title: 'MDN Learn Web Development', provider: 'MDN', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development' },
  { skill: 'docker', title: 'Docker Getting Started', provider: 'Docker Docs', url: 'https://docs.docker.com/get-started/' },
  { skill: 'git', title: 'Pro Git Book', provider: 'Git SCM', url: 'https://git-scm.com/book/en/v2' },
  { skill: 'power bi', title: 'Power BI Learning Path', provider: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/training/powerplatform/power-bi' },
  { skill: 'statistics', title: 'Statistics and Probability', provider: 'Khan Academy', url: 'https://www.khanacademy.org/math/statistics-probability' }
];

let graphBuiltInMemory = false;

export function invalidateKnowledgeGraphCache() {
  graphBuiltInMemory = false;
}

export function isPrerequisiteDagAcyclic(edges: Array<{ prereq: string; target: string }> = SKILL_PREREQUISITE_DAG): boolean {
  const nodes = new Set<string>();
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const e of edges) {
    nodes.add(e.prereq);
    nodes.add(e.target);
    if (!adj.has(e.prereq)) adj.set(e.prereq, []);
    adj.get(e.prereq)!.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1);
    if (!inDegree.has(e.prereq)) inDegree.set(e.prereq, 0);
  }

  const queue: string[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n) || 0) === 0) queue.push(n);
  }

  let visited = 0;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    visited++;
    for (const next of adj.get(cur) || []) {
      const deg = (inDegree.get(next) || 1) - 1;
      inDegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }
  return visited === nodes.size;
}

export async function buildKnowledgeGraphAndCrosswalks(forceRebuild: boolean = false): Promise<KnowledgeGraphStats> {
  const db = await getDatabase();
  if (!forceRebuild) {
    if (graphBuiltInMemory) {
      return getKnowledgeGraphStats();
    }
    const existingCount = Number(db.exec('SELECT COUNT(*) FROM kg_edges')[0]?.values[0]?.[0] || 0);
    if (existingCount > 1000) {
      graphBuiltInMemory = true;
      return getKnowledgeGraphStats();
    }
  }

  console.log('Constructing multi-relational CareerIQ Knowledge Graph & O*NET <-> ESCO crosswalks...');

  // Load occupations & weighted occupation_skills
  const occStmt = db.prepare(`SELECT id, code, title, dataset_source, skills_json FROM occupations`);
  const occList: Array<{
    id: string;
    code: string;
    title: string;
    datasetSource: string;
    canonTokens: Set<string>;
    skills: string[];
    canonSkillSet: Set<string>;
  }> = [];

  while (occStmt.step()) {
    const r = occStmt.getAsObject();
    let skills: string[] = [];
    try {
      skills = JSON.parse((r.skills_json as string) || '[]');
    } catch {
      skills = [];
    }
    const title = String(r.title || '');
    occList.push({
      id: String(r.id),
      code: String(r.code),
      title,
      datasetSource: String(r.dataset_source),
      canonTokens: new Set(tokenizeText(title)),
      skills,
      canonSkillSet: new Set(skills.map((s) => canonicalizeSkill(s)).filter(Boolean))
    });
  }
  occStmt.free();

  // Load O*NET IM weighted edges
  const occSkillStmt = db.prepare(
    `SELECT occupation_id, skill_name, canonical_skill, importance_score, dataset_source FROM occupation_skills`
  );
  const occSkillRows: Array<{
    occupationId: string;
    skillName: string;
    canonicalSkill: string;
    importanceScore: number;
    datasetSource: string;
  }> = [];
  while (occSkillStmt.step()) {
    const r = occSkillStmt.getAsObject();
    occSkillRows.push({
      occupationId: String(r.occupation_id),
      skillName: String(r.skill_name),
      canonicalSkill: String(r.canonical_skill || canonicalizeSkill(String(r.skill_name))),
      importanceScore: Number(r.importance_score ?? 3.0),
      datasetSource: String(r.dataset_source || 'O*NET 29.1')
    });
  }
  occSkillStmt.free();

  // Compute real skill-to-skill co-occurrence across O*NET occupations (top frequent skills)
  const skillToOccIds = new Map<string, Set<string>>();
  for (const occ of occList) {
    if (occ.canonSkillSet.size === 0) continue;
    for (const sk of occ.canonSkillSet) {
      if (!skillToOccIds.has(sk)) skillToOccIds.set(sk, new Set());
      skillToOccIds.get(sk)!.add(occ.id);
    }
  }

  db.run('BEGIN TRANSACTION;');
  try {
    db.run('DELETE FROM kg_nodes;');
    db.run('DELETE FROM kg_edges;');
    db.run('DELETE FROM crosswalks;');

    const insNode = db.prepare(`
      INSERT OR IGNORE INTO kg_nodes (id, node_type, code, label, dataset_source, metadata_json)
      VALUES (:id, :node_type, :code, :label, :dataset_source, :metadata_json)
    `);
    const insEdge = db.prepare(`
      INSERT OR IGNORE INTO kg_edges (id, source_id, target_id, relation_type, weight, provenance, confidence)
      VALUES (:id, :source_id, :target_id, :relation_type, :weight, :provenance, :confidence)
    `);
    const insCross = db.prepare(`
      INSERT OR IGNORE INTO crosswalks
      (id, source_taxonomy, source_code, target_taxonomy, target_code, mapping_method, confidence, provenance)
      VALUES (:id, :source_taxonomy, :source_code, :target_taxonomy, :target_code, :mapping_method, :confidence, :provenance)
    `);

    const insertedSkillNodes = new Set<string>();
    const ensureSkillNode = (canonSkill: string, label: string, source: string) => {
      const nodeId = `sk:${canonSkill}`;
      if (!insertedSkillNodes.has(nodeId)) {
        insertedSkillNodes.add(nodeId);
        insNode.run({
          ':id': nodeId,
          ':node_type': 'skill',
          ':code': canonSkill,
          ':label': label,
          ':dataset_source': source,
          ':metadata_json': null
        });
      }
      return nodeId;
    };

    // 1. Insert Occupation Nodes
    for (const occ of occList) {
      insNode.run({
        ':id': `occ:${occ.id}`,
        ':node_type': 'occupation',
        ':code': occ.code,
        ':label': occ.title,
        ':dataset_source': occ.datasetSource,
        ':metadata_json': JSON.stringify({ skillCount: occ.skills.length })
      });
    }

    // 2. Insert OCCUPATION_REQUIRES_SKILL edges (top 20 per occupation by IM weight to keep graph crisp & fast)
    const relsByOcc = new Map<string, typeof occSkillRows>();
    for (const row of occSkillRows) {
      if (!relsByOcc.has(row.occupationId)) relsByOcc.set(row.occupationId, []);
      relsByOcc.get(row.occupationId)!.push(row);
    }

    let edgeIdx = 0;
    for (const [occId, rows] of relsByOcc.entries()) {
      const topRows = rows.sort((a, b) => b.importanceScore - a.importanceScore).slice(0, 20);
      for (const r of topRows) {
        if (!r.canonicalSkill) continue;
        const skNode = ensureSkillNode(r.canonicalSkill, r.skillName, r.datasetSource);
        insEdge.run({
          ':id': `e_req_${edgeIdx++}`,
          ':source_id': `occ:${occId}`,
          ':target_id': skNode,
          ':relation_type': 'OCCUPATION_REQUIRES_SKILL',
          ':weight': Number((r.importanceScore / 5.0).toFixed(3)),
          ':provenance': `${r.datasetSource} IM=${r.importanceScore}`,
          ':confidence': 1.0
        });
      }
    }

    // 3. Insert SKILL_HAS_PREREQUISITE DAG edges
    for (let i = 0; i < SKILL_PREREQUISITE_DAG.length; i++) {
      const { prereq, target } = SKILL_PREREQUISITE_DAG[i];
      const pNode = ensureSkillNode(prereq, prereq, 'CareerIQ Ontology');
      const tNode = ensureSkillNode(target, target, 'CareerIQ Ontology');
      insEdge.run({
        ':id': `e_pre_${i}`,
        ':source_id': tNode,
        ':target_id': pNode,
        ':relation_type': 'SKILL_HAS_PREREQUISITE',
        ':weight': 1.0,
        ':provenance': 'Curated Pedagogical DAG',
        ':confidence': 1.0
      });
    }

    // 4. Insert SKILL_TAUGHT_BY_RESOURCE nodes & edges
    for (let i = 0; i < VERIFIED_RESOURCE_NODES.length; i++) {
      const res = VERIFIED_RESOURCE_NODES[i];
      const skNode = ensureSkillNode(canonicalizeSkill(res.skill), res.skill, 'CareerIQ Ontology');
      const resNode = `res:${i}`;
      insNode.run({
        ':id': resNode,
        ':node_type': 'resource',
        ':code': res.provider,
        ':label': res.title,
        ':dataset_source': 'Verified Learning Resource',
        ':metadata_json': JSON.stringify({ url: res.url, provider: res.provider })
      });
      insEdge.run({
        ':id': `e_res_${i}`,
        ':source_id': skNode,
        ':target_id': resNode,
        ':relation_type': 'SKILL_TAUGHT_BY_RESOURCE',
        ':weight': 1.0,
        ':provenance': res.provider,
        ':confidence': 1.0
      });
    }

    // 5. Insert SKILL_RELATED_TO_SKILL (Top co-occurring canonical skills with Jaccard >= 0.28)
    const activeSkills = Array.from(skillToOccIds.entries())
      .filter(([, occSet]) => occSet.size >= 8 && occSet.size <= 350)
      .slice(0, 260);
    let skillSimCount = 0;
    for (let i = 0; i < activeSkills.length; i++) {
      const [skA, occsA] = activeSkills[i];
      for (let j = i + 1; j < activeSkills.length; j++) {
        const [skB, occsB] = activeSkills[j];
        let inter = 0;
        for (const o of occsA) if (occsB.has(o)) inter++;
        if (inter < 5) continue;
        const jaccard = inter / (occsA.size + occsB.size - inter);
        if (jaccard >= 0.28) {
          const nA = `sk:${skA}`;
          const nB = `sk:${skB}`;
          if (insertedSkillNodes.has(nA) && insertedSkillNodes.has(nB)) {
            insEdge.run({
              ':id': `e_skrel_${skillSimCount++}`,
              ':source_id': nA,
              ':target_id': nB,
              ':relation_type': 'SKILL_RELATED_TO_SKILL',
              ':weight': Number(jaccard.toFixed(3)),
              ':provenance': `O*NET Co-occurrence (${inter} occupations)`,
              ':confidence': Number(Math.min(0.95, jaccard + 0.2).toFixed(2))
            });
          }
        }
      }
    }

    // 6. Insert OCCUPATION_RELATED_TO_OCCUPATION edges (nearest K neighbors by Skill Jaccard)
    const onetRichOccs = occList.filter((o) => o.datasetSource === 'O*NET 29.1' && o.canonSkillSet.size >= 5);
    let occSimIdx = 0;
    for (let i = 0; i < onetRichOccs.length; i++) {
      const occA = onetRichOccs[i];
      const neighbors: Array<{ occB: (typeof onetRichOccs)[0]; sim: number }> = [];

      for (let j = 0; j < onetRichOccs.length; j++) {
        if (i === j) continue;
        const occB = onetRichOccs[j];
        let inter = 0;
        for (const s of occA.canonSkillSet) if (occB.canonSkillSet.has(s)) inter++;
        if (inter < 4) continue;
        const union = occA.canonSkillSet.size + occB.canonSkillSet.size - inter;
        const jaccard = inter / Math.max(1, union);
        if (jaccard >= 0.22) {
          neighbors.push({ occB, sim: jaccard });
        }
      }

      neighbors.sort((a, b) => b.sim - a.sim);
      for (const n of neighbors.slice(0, 6)) {
        const transitionCost = Number((1 - n.sim).toFixed(3));
        insEdge.run({
          ':id': `e_occrel_${occSimIdx++}`,
          ':source_id': `occ:${occA.id}`,
          ':target_id': `occ:${n.occB.id}`,
          ':relation_type': 'OCCUPATION_RELATED_TO_OCCUPATION',
          ':weight': transitionCost,
          ':provenance': `Canonical Skill Jaccard=${n.sim.toFixed(3)}`,
          ':confidence': Number(n.sim.toFixed(3))
        });
      }
    }

    // 7. Build O*NET 29.1 <-> ESCO v1.1 Crosswalks (exact normalized title or high token overlap >= 0.70)
    const escoOccs = occList.filter((o) => o.datasetSource === 'ESCO v1.1');
    const escoInverted = new Map<string, number[]>();
    for (let i = 0; i < escoOccs.length; i++) {
      for (const tok of escoOccs[i].canonTokens) {
        if (!escoInverted.has(tok)) escoInverted.set(tok, []);
        escoInverted.get(tok)!.push(i);
      }
    }

    let cwIdx = 0;
    for (const onet of occList.filter((o) => o.datasetSource === 'O*NET 29.1')) {
      const candidateIndices = new Set<number>();
      for (const tok of onet.canonTokens) {
        for (const idx of escoInverted.get(tok) || []) candidateIndices.add(idx);
      }

      let bestEsco: { esco: (typeof escoOccs)[0]; score: number; method: string } | null = null;
      const onetNormTitle = onet.title.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();

      for (const idx of candidateIndices) {
        const esco = escoOccs[idx];
        const escoNormTitle = esco.title.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
        let score = 0;
        let method = 'token_jaccard_alignment';

        if (onetNormTitle === escoNormTitle || onetNormTitle === `${escoNormTitle}s` || `${onetNormTitle}s` === escoNormTitle) {
          score = 0.98;
          method = 'exact_normalized_label';
        } else {
          let inter = 0;
          for (const t of onet.canonTokens) if (esco.canonTokens.has(t)) inter++;
          if (inter === 0) continue;
          const union = onet.canonTokens.size + esco.canonTokens.size - inter;
          score = inter / Math.max(1, union);
        }

        if (score >= 0.68 && (!bestEsco || score > bestEsco.score)) {
          bestEsco = { esco, score, method };
        }
      }

      if (bestEsco) {
        insCross.run({
          ':id': `cw_${cwIdx++}`,
          ':source_taxonomy': 'O*NET 29.1',
          ':source_code': onet.code,
          ':target_taxonomy': 'ESCO v1.1',
          ':target_code': bestEsco.esco.code,
          ':mapping_method': bestEsco.method,
          ':confidence': Number(bestEsco.score.toFixed(3)),
          ':provenance': `Title alignment: "${onet.title}" <-> "${bestEsco.esco.title}"`
        });
        insEdge.run({
          ':id': `e_cw_${cwIdx}`,
          ':source_id': `occ:${onet.id}`,
          ':target_id': `occ:${bestEsco.esco.id}`,
          ':relation_type': 'OCCUPATION_CROSSWALKED_TO',
          ':weight': Number((1 - bestEsco.score).toFixed(3)),
          ':provenance': bestEsco.method,
          ':confidence': Number(bestEsco.score.toFixed(3))
        });
      }
    }

    insNode.free();
    insEdge.free();
    insCross.free();
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }

  saveDatabaseToDisk(db);
  graphBuiltInMemory = true;
  return getKnowledgeGraphStats();
}

export async function getKnowledgeGraphStats(): Promise<KnowledgeGraphStats> {
  const db = await getDatabase();
  const totalNodes = Number(db.exec('SELECT COUNT(*) FROM kg_nodes')[0]?.values[0]?.[0] || 0);
  const totalEdges = Number(db.exec('SELECT COUNT(*) FROM kg_edges')[0]?.values[0]?.[0] || 0);
  const crosswalksCount = Number(db.exec('SELECT COUNT(*) FROM crosswalks')[0]?.values[0]?.[0] || 0);

  const nodesByType: Record<string, number> = {};
  const nRes = db.exec('SELECT node_type, COUNT(*) FROM kg_nodes GROUP BY node_type');
  for (const row of nRes[0]?.values || []) {
    nodesByType[String(row[0])] = Number(row[1]);
  }

  const edgesByRelation: Record<string, number> = {};
  const eRes = db.exec('SELECT relation_type, COUNT(*) FROM kg_edges GROUP BY relation_type');
  for (const row of eRes[0]?.values || []) {
    edgesByRelation[String(row[0])] = Number(row[1]);
  }

  return { totalNodes, totalEdges, nodesByType, edgesByRelation, crosswalksCount };
}

/**
 * Weighted Dijkstra shortest path over OCCUPATION_RELATED_TO_OCCUPATION edges.
 */
export async function findShortestCareerTransitionPath(
  sourceOccId: string,
  targetOccId: string
): Promise<
  Array<{
    code: string;
    title: string;
    datasetSource: string;
    edgeType: string;
    edgeCost: number;
  }>
> {
  await buildKnowledgeGraphAndCrosswalks(false);
  const db = await getDatabase();

  const srcKey = sourceOccId.startsWith('occ:') ? sourceOccId : `occ:${sourceOccId}`;
  const tgtKey = targetOccId.startsWith('occ:') ? targetOccId : `occ:${targetOccId}`;
  if (srcKey === tgtKey) return [];

  const nodesMeta = new Map<string, { code: string; title: string; datasetSource: string }>();
  const nStmt = db.prepare(`SELECT id, code, label, dataset_source FROM kg_nodes WHERE node_type = 'occupation'`);
  while (nStmt.step()) {
    const r = nStmt.getAsObject();
    nodesMeta.set(String(r.id), {
      code: String(r.code),
      title: String(r.label),
      datasetSource: String(r.dataset_source)
    });
  }
  nStmt.free();

  if (!nodesMeta.has(srcKey) || !nodesMeta.has(tgtKey)) return [];

  const adj = new Map<string, Array<{ to: string; weight: number; relation: string }>>();
  const eStmt = db.prepare(
    `SELECT source_id, target_id, weight, relation_type FROM kg_edges WHERE relation_type IN ('OCCUPATION_RELATED_TO_OCCUPATION', 'OCCUPATION_CROSSWALKED_TO')`
  );
  while (eStmt.step()) {
    const r = eStmt.getAsObject();
    const s = String(r.source_id);
    const t = String(r.target_id);
    const w = Math.max(0.05, Number(r.weight ?? 0.5));
    const rel = String(r.relation_type);
    if (!adj.has(s)) adj.set(s, []);
    adj.get(s)!.push({ to: t, weight: w, relation: rel });
    if (!adj.has(t)) adj.set(t, []);
    adj.get(t)!.push({ to: s, weight: w, relation: rel });
  }
  eStmt.free();

  const dist = new Map<string, number>();
  const prev = new Map<string, { node: string; relation: string; cost: number }>();
  const visited = new Set<string>();
  dist.set(srcKey, 0);

  // Simple priority loop over sparse graph (~1k occupation nodes)
  while (true) {
    let cur: string | null = null;
    let bestD = Infinity;
    for (const [k, d] of dist.entries()) {
      if (!visited.has(k) && d < bestD) {
        bestD = d;
        cur = k;
      }
    }
    if (!cur || cur === tgtKey) break;
    visited.add(cur);

    for (const edge of adj.get(cur) || []) {
      const alt = bestD + edge.weight;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, { node: cur, relation: edge.relation, cost: edge.weight });
      }
    }
  }

  if (!prev.has(tgtKey)) return [];

  const pathNodes: Array<{
    code: string;
    title: string;
    datasetSource: string;
    edgeType: string;
    edgeCost: number;
  }> = [];

  let curr: string | undefined = tgtKey;
  let guard = 0;
  while (curr && guard < 12) {
    guard++;
    const meta = nodesMeta.get(curr);
    const step = prev.get(curr);
    if (meta) {
      pathNodes.unshift({
        code: meta.code,
        title: meta.title,
        datasetSource: meta.datasetSource,
        edgeType: step ? step.relation : 'START_ROLE',
        edgeCost: step ? Number(step.cost.toFixed(3)) : 0
      });
    }
    curr = step?.node;
  }

  return pathNodes;
}

export async function getSkillDegreeCentralityMap(): Promise<Map<string, number>> {
  await buildKnowledgeGraphAndCrosswalks(false);
  const db = await getDatabase();
  const stmt = db.prepare(`
    SELECT n.code as skill_code, COUNT(e.id) as deg
    FROM kg_nodes n
    JOIN kg_edges e ON e.target_id = n.id
    WHERE n.node_type = 'skill' AND e.relation_type = 'OCCUPATION_REQUIRES_SKILL'
    GROUP BY n.code
  `);
  const map = new Map<string, number>();
  let maxDeg = 1;
  const rows: Array<{ code: string; deg: number }> = [];
  while (stmt.step()) {
    const r = stmt.getAsObject();
    const d = Number(r.deg || 0);
    if (d > maxDeg) maxDeg = d;
    rows.push({ code: String(r.skill_code), deg: d });
  }
  stmt.free();
  for (const r of rows) {
    map.set(r.code, Number((r.deg / maxDeg).toFixed(3)));
  }
  return map;
}

export async function getOccupationGraphNeighborhood(occupationIdOrCode: string) {
  await buildKnowledgeGraphAndCrosswalks(false);
  const db = await getDatabase();
  const stmt = db.prepare(`
    SELECT id, code, title, dataset_source
    FROM occupations
    WHERE id = :q OR code = :q
    LIMIT 1
  `);
  stmt.bind({ ':q': occupationIdOrCode });
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const occ = stmt.getAsObject();
  stmt.free();

  const occNodeId = `occ:${occ.id}`;

  const relSkillsStmt = db.prepare(`
    SELECT n.label, n.code, e.weight, e.provenance
    FROM kg_edges e
    JOIN kg_nodes n ON n.id = e.target_id
    WHERE e.source_id = :id AND e.relation_type = 'OCCUPATION_REQUIRES_SKILL'
    ORDER BY e.weight DESC
    LIMIT 15
  `);
  relSkillsStmt.bind({ ':id': occNodeId });
  const requiredSkills: Array<{ skill: string; weight: number; provenance: string }> = [];
  while (relSkillsStmt.step()) {
    const r = relSkillsStmt.getAsObject();
    requiredSkills.push({
      skill: String(r.label),
      weight: Number(r.weight),
      provenance: String(r.provenance)
    });
  }
  relSkillsStmt.free();

  const cwStmt = db.prepare(`
    SELECT source_taxonomy, source_code, target_taxonomy, target_code, mapping_method, confidence, provenance
    FROM crosswalks
    WHERE source_code = :c OR target_code = :c
  `);
  cwStmt.bind({ ':c': String(occ.code) });
  const crosswalks: any[] = [];
  while (cwStmt.step()) {
    crosswalks.push(cwStmt.getAsObject());
  }
  cwStmt.free();

  const relOccStmt = db.prepare(`
    SELECT n.code, n.label, n.dataset_source, e.weight, e.confidence
    FROM kg_edges e
    JOIN kg_nodes n ON n.id = e.target_id
    WHERE e.source_id = :id AND e.relation_type = 'OCCUPATION_RELATED_TO_OCCUPATION'
    ORDER BY e.confidence DESC
    LIMIT 6
  `);
  relOccStmt.bind({ ':id': occNodeId });
  const relatedOccupations: any[] = [];
  while (relOccStmt.step()) {
    relatedOccupations.push(relOccStmt.getAsObject());
  }
  relOccStmt.free();

  return {
    occupation: occ,
    requiredSkills,
    crosswalks,
    relatedOccupations
  };
}
