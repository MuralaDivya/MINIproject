import { SkillEvidenceRecord, UserProfile } from '../types/index.js';
import { canonicalizeSkill, containsSkillPhrase, areSkillsEquivalent } from './skillNormalizer.js';

export interface LatestAssessmentSummary {
  aptitude?: { score: number; date: string; details: any };
  communication?: { score: number; date: string; details: any };
  technical?: { score: number; date: string; details: any };
}

/**
 * Computes deterministic, transparent evidence confidence weights [0.35, 1.00]
 * for each candidate skill by checking independent corroboration across:
 *   1. Work / internship experience (+0.35)
 *   2. Technical projects (+0.25)
 *   3. Certifications (+0.20)
 *   4. Verified technical assessment mastery (+0.25 proficient / +0.10 attempted)
 */
export function buildSkillEvidenceMap(
  profile: UserProfile,
  latestAssessments?: LatestAssessmentSummary
): Map<string, SkillEvidenceRecord> {
  const map = new Map<string, SkillEvidenceRecord>();

  const candidateSkills = Array.from(
    new Set([
      ...(profile.technicalSkills || []),
      ...(profile.softSkills || [])
    ])
  ).filter((s) => s && s.trim().length > 0);

  const techMastery: Record<string, { percentage?: number; status?: string }> =
    latestAssessments?.technical?.details?.skillMastery || {};

  for (const rawSkill of candidateSkills) {
    const canonical = canonicalizeSkill(rawSkill);
    if (!canonical) continue;

    // Base confidence for a self-reported skill on profile
    let confidence = 0.35;
    const sources: string[] = [];

    // 1. Check Experience records
    let expMatched = false;
    for (const exp of profile.experience || []) {
      const combined = `${exp.role} ${exp.company} ${exp.description}`;
      if (containsSkillPhrase(combined, rawSkill)) {
        if (!expMatched) {
          confidence += 0.35;
          expMatched = true;
        }
        sources.push(`Experience: ${exp.role || exp.company}`);
      }
    }

    // 2. Check Project records
    let projMatched = false;
    for (const proj of profile.projects || []) {
      const techHit = (proj.technologies || []).some((t) => areSkillsEquivalent(t, rawSkill));
      const textHit = containsSkillPhrase(`${proj.title} ${proj.description}`, rawSkill);
      if (techHit || textHit) {
        if (!projMatched) {
          confidence += 0.25;
          projMatched = true;
        }
        sources.push(`Project: ${proj.title}`);
      }
    }

    // 3. Check Certifications
    let certMatched = false;
    for (const cert of profile.certifications || []) {
      if (containsSkillPhrase(`${cert.name} ${cert.issuer}`, rawSkill)) {
        if (!certMatched) {
          confidence += 0.20;
          certMatched = true;
        }
        sources.push(`Certification: ${cert.name}`);
      }
    }

    // 4. Check Technical Assessment skillMastery
    for (const [tag, stats] of Object.entries(techMastery)) {
      if (areSkillsEquivalent(tag, rawSkill)) {
        const pct = Number(stats?.percentage ?? 0);
        if (pct >= 70 || stats?.status === 'proficient') {
          confidence += 0.25;
          sources.push(`Technical Assessment (${tag}: ${pct}%)`);
        } else {
          confidence += 0.10;
          sources.push(`Technical Assessment Attempted (${tag}: ${pct}%)`);
        }
        break;
      }
    }

    const boundedConfidence = Math.min(1.0, Number(confidence.toFixed(2)));
    const tier: SkillEvidenceRecord['tier'] =
      boundedConfidence >= 0.75
        ? 'verified'
        : boundedConfidence >= 0.55
        ? 'corroborated'
        : 'claimed';

    const existing = map.get(canonical);
    if (!existing || boundedConfidence > existing.confidence) {
      map.set(canonical, {
        skillName: rawSkill,
        canonicalName: canonical,
        confidence: boundedConfidence,
        tier,
        sources: sources.length > 0 ? sources : ['Self-reported on profile']
      });
    }
  }

  return map;
}

export function findBestEvidenceForSkill(
  evidenceMap: Map<string, SkillEvidenceRecord>,
  targetSkill: string
): SkillEvidenceRecord | null {
  const canonical = canonicalizeSkill(targetSkill);
  const direct = evidenceMap.get(canonical);
  if (direct) return direct;

  let best: SkillEvidenceRecord | null = null;
  for (const record of evidenceMap.values()) {
    if (areSkillsEquivalent(record.skillName, targetSkill)) {
      if (!best || record.confidence > best.confidence) {
        best = record;
      }
    }
  }
  return best;
}
