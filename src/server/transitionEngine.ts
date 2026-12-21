import { getDatabase, getLatestAssessmentScores } from './db.js';
import { CareerTransitionAnalysis, UserProfile } from '../types/index.js';
import { areSkillsEquivalent, canonicalizeSkill } from './skillNormalizer.js';
import { buildSkillEvidenceMap, findBestEvidenceForSkill } from './evidenceEngine.js';
import { findShortestCareerTransitionPath } from './knowledgeGraphEngine.js';

interface RawOcc {
  id: string;
  code: string;
  title: string;
  dataset_source: string;
  skills_json: string;
}

export async function analyzeCareerTransition(
  profile: UserProfile,
  currentQuery: string,
  targetQuery: string
): Promise<CareerTransitionAnalysis> {
  const db = await getDatabase();
  const latestAssessments = await getLatestAssessmentScores(profile.id);
  const evidenceMap = buildSkillEvidenceMap(profile, latestAssessments);

  const findOccupation = (query: string, fallbackKeyword: string): RawOcc | null => {
    const q = query.trim();
    if (q) {
      const stmt = db.prepare(`
        SELECT id, code, title, dataset_source, skills_json
        FROM occupations
        WHERE (code = :exact OR id = :exact OR title LIKE :like)
        ORDER BY CASE WHEN skills_json != '[]' THEN 0 ELSE 1 END, length(title) ASC
        LIMIT 1
      `);
      stmt.bind({ ':exact': q, ':like': `%${q}%` });
      if (stmt.step()) {
        const row = stmt.getAsObject() as unknown as RawOcc;
        stmt.free();
        return row;
      }
      stmt.free();

      const words = q.split(/[\s/,]+/).filter((w) => w.length > 3);
      for (const word of words) {
        const wStmt = db.prepare(`
          SELECT id, code, title, dataset_source, skills_json
          FROM occupations
          WHERE title LIKE :like AND skills_json != '[]'
          LIMIT 1
        `);
        wStmt.bind({ ':like': `%${word}%` });
        if (wStmt.step()) {
          const row = wStmt.getAsObject() as unknown as RawOcc;
          wStmt.free();
          return row;
        }
        wStmt.free();
      }
    }

    const fbStmt = db.prepare(`
      SELECT id, code, title, dataset_source, skills_json
      FROM occupations
      WHERE title LIKE :fb AND skills_json != '[]'
      LIMIT 1
    `);
    fbStmt.bind({ ':fb': `%${fallbackKeyword}%` });
    if (fbStmt.step()) {
      const row = fbStmt.getAsObject() as unknown as RawOcc;
      fbStmt.free();
      return row;
    }
    fbStmt.free();
    return null;
  };

  const currentOcc = findOccupation(currentQuery || profile.currentCareer, 'Software Developer');
  const targetOcc = findOccupation(targetQuery || profile.targetCareer, 'Data Scientist');

  const currentOccSkills: string[] = currentOcc ? JSON.parse(currentOcc.skills_json || '[]') : [];
  const targetOccSkills: string[] = targetOcc ? JSON.parse(targetOcc.skills_json || '[]') : [];

  // Clearly separate VERIFIED/USER-LISTED transferable skills vs. role-inferred baseline skills!
  const transferableSkills: string[] = [];
  const inferredCurrentRoleSkills: string[] = [];
  const missingSkills: string[] = [];

  let weightedTransferSum = 0;
  for (const tSkill of targetOccSkills) {
    const ev = findBestEvidenceForSkill(evidenceMap, tSkill);
    const inCurrentRole = currentOccSkills.some((k) => areSkillsEquivalent(k, tSkill));

    if (ev) {
      transferableSkills.push(tSkill);
      weightedTransferSum += ev.confidence;
    } else if (inCurrentRole) {
      // Strictly separated from verified user skills; discounted lower inference weight (0.45)
      inferredCurrentRoleSkills.push(tSkill);
      weightedTransferSum += 0.45;
    } else {
      missingSkills.push(tSkill);
    }
  }

  const totalTarget = Math.max(1, targetOccSkills.length);
  const directUserOverlap = transferableSkills.length + inferredCurrentRoleSkills.length * 0.5;
  const overlapPercentage = Math.round((directUserOverlap / totalTarget) * 100);
  const weightedJaccardScore = Number(
    (weightedTransferSum / Math.max(1, weightedTransferSum + missingSkills.length)).toFixed(3)
  );
  const directTransitionCost = Number((1 - weightedJaccardScore).toFixed(3));

  const transitionEffort: 'Low' | 'Moderate' | 'High' =
    overlapPercentage >= 55 ? 'Low' : overlapPercentage >= 25 ? 'Moderate' : 'High';

  // Compute Knowledge Graph Shortest Path via Dijkstra over kg_edges
  const graphShortestPath =
    currentOcc && targetOcc
      ? await findShortestCareerTransitionPath(currentOcc.id, targetOcc.id)
      : [];

  // Also compute 2-hop intermediate stepping-stone roles
  const knownPool = Array.from(
    new Set([...(profile.technicalSkills || []), ...(profile.softSkills || []), ...currentOccSkills.slice(0, 6)])
  );
  const targetCanonicalSet = new Set(targetOccSkills.map((s) => canonicalizeSkill(s)));

  const allStmt = db.prepare(`
    SELECT id, code, title, dataset_source, skills_json
    FROM occupations
    WHERE skills_json != '[]'
  `);

  const intermediateCandidates: Array<{
    code: string;
    title: string;
    datasetSource: string;
    sharedWithCurrent: number;
    sharedWithTarget: number;
    bridgeScore: number;
    hopCostReduction: number;
  }> = [];

  while (allStmt.step()) {
    const row = allStmt.getAsObject() as unknown as RawOcc;
    if (row.code === currentOcc?.code || row.code === targetOcc?.code) continue;

    let skills: string[] = [];
    try {
      skills = JSON.parse(row.skills_json || '[]');
    } catch {
      continue;
    }
    if (skills.length === 0) continue;

    const sharedCurrent = skills.filter((s) => knownPool.some((k) => areSkillsEquivalent(k, s))).length;
    const sharedTarget = skills.filter(
      (s) => targetCanonicalSet.has(canonicalizeSkill(s)) || targetOccSkills.some((t) => areSkillsEquivalent(t, s))
    ).length;

    if (sharedCurrent >= 3 && sharedTarget >= 4) {
      const hop1Ratio = sharedCurrent / Math.max(1, skills.length);
      const hop2Ratio = sharedTarget / Math.max(1, targetOccSkills.length);
      const twoHopAvgCost = 1 - (hop1Ratio + hop2Ratio) / 2;
      const hopCostReduction = Number(Math.max(0, directTransitionCost - twoHopAvgCost).toFixed(3));
      const bridgeScore = Math.round(
        Math.min(sharedCurrent, sharedTarget) * 10 + (hop1Ratio + hop2Ratio) * 30
      );

      intermediateCandidates.push({
        code: row.code,
        title: row.title,
        datasetSource: row.dataset_source,
        sharedWithCurrent: sharedCurrent,
        sharedWithTarget: sharedTarget,
        bridgeScore,
        hopCostReduction
      });
    }
  }
  allStmt.free();

  intermediateCandidates.sort((a, b) => b.bridgeScore - a.bridgeScore);
  const intermediateRoles = intermediateCandidates.slice(0, 3);

  const recommendedSteps = [
    {
      stepNumber: 1,
      title: 'Highlight verified & transferable skills',
      description:
        transferableSkills.length > 0
          ? `Your profile directly verifies overlap on ${transferableSkills.slice(0, 4).join(', ')}.${inferredCurrentRoleSkills.length > 0 ? ` Typical ${currentOcc?.title || 'current role'} skills like ${inferredCurrentRoleSkills.slice(0, 2).join(', ')} should also be added explicitly to your profile if you practice them.` : ''}`
          : 'Document your existing analytical, technical, and project skills explicitly so transition matching can verify them.'
    },
    {
      stepNumber: 2,
      title: 'Close high-priority target skill gaps',
      description:
        missingSkills.length > 0
          ? `Prioritize learning ${missingSkills.slice(0, 3).join(', ')} for ${targetOcc?.title || 'this role'}.`
          : 'Deepen applied project portfolio evidence in your target occupation.'
    },
    {
      stepNumber: 3,
      title: graphShortestPath.length > 2 ? 'Follow Knowledge-Graph bridge pathway' : 'Build a portfolio bridge project',
      description:
        graphShortestPath.length > 2
          ? `Knowledge Graph Dijkstra path: ${graphShortestPath.map((n) => n.title).join(' -> ')}.`
          : intermediateRoles.length > 0
          ? `Stepping-stone role ${intermediateRoles[0].title} bridges ${intermediateRoles[0].sharedWithCurrent} current skills and ${intermediateRoles[0].sharedWithTarget} target skills.`
          : 'Complete one realistic portfolio project targeting the missing tools.'
    }
  ];

  return {
    currentRole: {
      code: currentOcc?.code || 'Current',
      title: currentOcc?.title || profile.currentCareer || 'Current Role',
      datasetSource: currentOcc?.dataset_source || 'Profile',
      skills: currentOccSkills.slice(0, 12)
    },
    targetRole: {
      code: targetOcc?.code || 'Target',
      title: targetOcc?.title || profile.targetCareer || 'Target Role',
      datasetSource: targetOcc?.dataset_source || 'O*NET 29.1',
      skills: targetOccSkills.slice(0, 15)
    },
    transferableSkills,
    inferredCurrentRoleSkills,
    missingSkills: missingSkills.slice(0, 12),
    overlapPercentage: Math.min(100, overlapPercentage),
    transitionEffort,
    weightedJaccardScore,
    directTransitionCost,
    graphShortestPath,
    intermediateRoles,
    recommendedSteps
  };
}
