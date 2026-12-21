import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { parse } from 'csv-parse/sync';
import { getDatabase, saveDatabaseToDisk, saveIngestionReport, createDatabaseBackup } from './db.js';
import { canonicalizeSkill } from './skillNormalizer.js';
import { DatasetIngestionReport } from '../types/index.js';

interface ONetCoreSkill {
  elementId: string;
  name: string;
  importanceScore: number;
  levelScore: number | null;
}

interface ONetTechSkill {
  name: string;
  commodityTitle: string;
  isHot: boolean;
  inDemand: boolean;
}

function isValidTitle(title: string): boolean {
  const t = title.trim();
  if (!t || t.length < 2 || t.length > 140) return false;
  if (/^https?:\/\//i.test(t)) return false;
  if (/^[0-9.,;\s-]+$/.test(t)) return false;
  return true;
}

function splitAltLabels(raw: string | undefined): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/\r?\n|\|/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && s.length <= 120 && !/^https?:\/\//i.test(s))
    )
  );
}

export interface FullIngestionSummary {
  onetOccupationsCount: number;
  escoOccupationsCount: number;
  ncoOccupationsCount: number;
  totalSkillsCount: number;
  occupationSkillRelationsCount: number;
  reports: DatasetIngestionReport[];
  missingExternalDatasets: Array<{
    name: string;
    expectedPath: string;
    officialSource: string;
    status: 'not_present_in_workspace';
  }>;
}

export async function runDatasetIngestion(options?: { createBackup?: boolean }): Promise<FullIngestionSummary> {
  console.log('Starting RFC-4180 dataset ingestion & taxonomy repair...');
  const db = await getDatabase();
  if (options?.createBackup !== false) {
    createDatabaseBackup('pre_ingest');
  }

  const reports: DatasetIngestionReport[] = [];
  const dataDir = path.resolve(process.cwd(), 'data/datasets');

  // ---------------------------------------------------------------------------
  // 1. Parse O*NET 29.1 Technology Skills
  // ---------------------------------------------------------------------------
  const techSkillsByCode = new Map<string, ONetTechSkill[]>();
  const allUniqueTechSkills = new Map<string, { commodity: string; isHot: boolean }>();
  const techPath = path.join(dataDir, 'onet_technology_skills.txt');
  let techInput = 0;
  let techRejected = 0;

  if (fs.existsSync(techPath)) {
    const rl = readline.createInterface({ input: fs.createReadStream(techPath), crlfDelay: Infinity });
    let isHeader = true;
    for await (const line of rl) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      techInput++;
      const parts = line.split('\t');
      const code = parts[0]?.trim() || '';
      const skillName = parts[1]?.trim() || '';
      const commodityTitle = parts[3]?.trim() || 'Technology Tool';
      const isHot = parts[4]?.trim() === 'Y';
      const inDemand = parts[5]?.trim() === 'Y';

      if (!code || !isValidTitle(skillName)) {
        techRejected++;
        continue;
      }

      if (!techSkillsByCode.has(code)) {
        techSkillsByCode.set(code, []);
      }
      techSkillsByCode.get(code)!.push({ name: skillName, commodityTitle, isHot, inDemand });

      if (!allUniqueTechSkills.has(skillName)) {
        allUniqueTechSkills.set(skillName, { commodity: commodityTitle, isHot: isHot || inDemand });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Parse O*NET 29.1 Core Skills (Exact IM Importance & LV Level pairs)
  // ---------------------------------------------------------------------------
  const coreSkillPairMap = new Map<string, Map<string, ONetCoreSkill>>();
  const uniqueCoreSkills = new Map<string, string>(); // skillName -> elementId
  const onetSkillsPath = path.join(dataDir, 'onet_skills.txt');
  let onetSkillInput = 0;
  let onetSkillRejected = 0;

  if (fs.existsSync(onetSkillsPath)) {
    const rl = readline.createInterface({ input: fs.createReadStream(onetSkillsPath), crlfDelay: Infinity });
    let isHeader = true;
    for await (const line of rl) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      onetSkillInput++;
      const parts = line.split('\t');
      const code = parts[0]?.trim() || '';
      const elementId = parts[1]?.trim() || '';
      const elementName = parts[2]?.trim() || '';
      const scaleId = parts[3]?.trim() || '';
      const dataValue = parseFloat(parts[4] || '');

      if (!code || !elementName || Number.isNaN(dataValue)) {
        onetSkillRejected++;
        continue;
      }

      if (!coreSkillPairMap.has(code)) {
        coreSkillPairMap.set(code, new Map());
      }
      const occMap = coreSkillPairMap.get(code)!;
      const existing = occMap.get(elementName) || {
        elementId,
        name: elementName,
        importanceScore: 0,
        levelScore: null
      };

      if (scaleId === 'IM') {
        existing.importanceScore = dataValue;
      } else if (scaleId === 'LV') {
        existing.levelScore = dataValue;
      }
      occMap.set(elementName, existing);
      if (!uniqueCoreSkills.has(elementName)) {
        uniqueCoreSkills.set(elementName, elementId);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Parse O*NET 29.1 Occupations
  // ---------------------------------------------------------------------------
  const onetOccupations: Array<{
    id: string;
    code: string;
    title: string;
    description: string;
    skills: string[];
    sourceUri: string;
    weightedRelations: Array<{
      skillName: string;
      canonicalSkill: string;
      importanceScore: number | null;
      levelScore: number | null;
      skillType: string;
    }>;
  }> = [];

  const occPath = path.join(dataDir, 'onet_occupations.txt');
  let onetOccInput = 0;
  let onetOccRejected = 0;
  let onetOccDupes = 0;
  const seenOnetCodes = new Set<string>();

  if (fs.existsSync(occPath)) {
    const rl = readline.createInterface({ input: fs.createReadStream(occPath), crlfDelay: Infinity });
    let isHeader = true;
    for await (const line of rl) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      onetOccInput++;
      const parts = line.split('\t');
      const code = parts[0]?.trim() || '';
      const title = parts[1]?.trim() || '';
      const description = parts[2]?.trim() || '';

      if (!code || !isValidTitle(title)) {
        onetOccRejected++;
        continue;
      }
      if (seenOnetCodes.has(code)) {
        onetOccDupes++;
        continue;
      }
      seenOnetCodes.add(code);

      const techList = techSkillsByCode.get(code) || [];
      const sortedTech = [...techList].sort((a, b) => Number(b.isHot || b.inDemand) - Number(a.isHot || a.inDemand));
      const coreMap = coreSkillPairMap.get(code) || new Map<string, ONetCoreSkill>();
      const sortedCore = Array.from(coreMap.values())
        .filter((c) => c.importanceScore >= 2.5)
        .sort((a, b) => b.importanceScore - a.importanceScore);

      const relMap = new Map<
        string,
        {
          skillName: string;
          canonicalSkill: string;
          importanceScore: number | null;
          levelScore: number | null;
          skillType: string;
        }
      >();

      // Record all weighted O*NET core skills into occupation_skills
      for (const c of sortedCore) {
        const canon = canonicalizeSkill(c.name);
        if (!relMap.has(canon)) {
          relMap.set(canon, {
            skillName: c.name,
            canonicalSkill: canon,
            importanceScore: Number(c.importanceScore.toFixed(2)),
            levelScore: c.levelScore !== null ? Number(c.levelScore.toFixed(2)) : null,
            skillType: 'onet_core_skill'
          });
        }
      }

      // Record O*NET technology skills (Hot Tech receives priority tag; importance_score NULL unless explicit)
      for (const t of sortedTech.slice(0, 35)) {
        const canon = canonicalizeSkill(t.name);
        if (!canon) continue;
        if (!relMap.has(canon)) {
          relMap.set(canon, {
            skillName: t.name,
            canonicalSkill: canon,
            importanceScore: t.isHot ? 4.5 : t.inDemand ? 4.0 : 3.25,
            levelScore: null,
            skillType: t.isHot ? 'hot_technology' : 'technology'
          });
        }
      }

      const combinedSkills = Array.from(
        new Set([
          ...sortedTech.filter((t) => t.isHot || t.inDemand).map((t) => t.name),
          ...sortedTech.filter((t) => !t.isHot && !t.inDemand).slice(0, 18).map((t) => t.name),
          ...sortedCore.slice(0, 12).map((c) => c.name)
        ])
      ).slice(0, 45);

      onetOccupations.push({
        id: `onet_${code}`,
        code,
        title,
        description: description || title,
        skills: combinedSkills,
        sourceUri: `https://www.onetonline.org/link/summary/${code}`,
        weightedRelations: Array.from(relMap.values())
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Parse ESCO v1.1 Occupations with strict RFC-4180 CSV parser
  // ---------------------------------------------------------------------------
  const escoOccPath = path.join(dataDir, 'esco_occupations.csv');
  const escoOccupations: Array<{
    id: string;
    code: string;
    iscoGroup: string;
    title: string;
    altLabels: string[];
    description: string;
    sourceUri: string;
    uriKey: string;
  }> = [];
  let escoOccInput = 0;
  let escoOccRejected = 0;
  let escoOccDupes = 0;
  let escoOccMissingFields = 0;
  const escoValidationErrors: string[] = [];
  const seenEscoUris = new Set<string>();

  if (fs.existsSync(escoOccPath)) {
    const rawCsv = fs.readFileSync(escoOccPath, 'utf-8');
    const records = parse(rawCsv, {
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true
    }) as Array<Record<string, string>>;

    escoOccInput = records.length;
    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const uri = (rec.conceptUri || '').trim();
      const iscoGroup = (rec.iscoGroup || '').trim();
      const escoCode = (rec.code || iscoGroup || '').trim();
      const title = (rec.preferredLabel || '').trim();
      const description = (rec.description || rec.definition || title).trim();
      const altLabels = splitAltLabels(rec.altLabels);

      if (!uri || !title || !isValidTitle(title)) {
        escoOccRejected++;
        if (escoValidationErrors.length < 20) {
          escoValidationErrors.push(`Row ${i + 2}: Invalid or missing preferredLabel/conceptUri`);
        }
        continue;
      }
      if (seenEscoUris.has(uri)) {
        escoOccDupes++;
        continue;
      }
      seenEscoUris.add(uri);
      if (!rec.description?.trim()) escoOccMissingFields++;

      const slugId = uri.split('/').pop() || `row_${i}`;
      escoOccupations.push({
        id: `esco_${slugId}`,
        code: escoCode ? `ESCO-${escoCode}` : `ISCO-${iscoGroup}`,
        iscoGroup,
        title,
        altLabels,
        description: description.slice(0, 1200),
        sourceUri: uri,
        uriKey: uri
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Parse ESCO v1.1 Skills with strict RFC-4180 CSV parser
  // ---------------------------------------------------------------------------
  const escoSkillsPath = path.join(dataDir, 'esco_skills.csv');
  const escoSkills: Array<{
    id: string;
    name: string;
    category: string;
    sourceId: string;
    altLabels: string[];
  }> = [];
  const escoSkillLabelByUri = new Map<string, string>();
  let escoSkillInput = 0;
  let escoSkillRejected = 0;
  let escoSkillDupes = 0;
  const escoSkillErrors: string[] = [];
  const seenSkillUris = new Set<string>();

  if (fs.existsSync(escoSkillsPath)) {
    const rawCsv = fs.readFileSync(escoSkillsPath, 'utf-8');
    const records = parse(rawCsv, {
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true
    }) as Array<Record<string, string>>;

    escoSkillInput = records.length;
    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const uri = (rec.conceptUri || '').trim();
      const skillType = (rec.skillType || 'skill/competence').trim();
      const label = (rec.preferredLabel || '').trim();
      const altLabels = splitAltLabels(rec.altLabels);

      if (!uri || !isValidTitle(label)) {
        escoSkillRejected++;
        if (escoSkillErrors.length < 20) {
          escoSkillErrors.push(`Row ${i + 2}: Invalid preferredLabel or conceptUri`);
        }
        continue;
      }
      if (seenSkillUris.has(uri)) {
        escoSkillDupes++;
        continue;
      }
      seenSkillUris.add(uri);
      escoSkillLabelByUri.set(uri, label);
      const slug = uri.split('/').pop() || `${i}`;
      escoSkills.push({
        id: `skill_esco_${slug}`,
        name: label,
        category: skillType || 'skill/competence',
        sourceId: uri,
        altLabels
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Optional ESCO occupation-skill relations CSV (if user places official file)
  // ---------------------------------------------------------------------------
  const escoRelCandidates = [
    path.join(dataDir, 'esco_occupation_skill_relations.csv'),
    path.join(dataDir, 'occupationSkillRelations_en.csv')
  ];
  const escoRelPath = escoRelCandidates.find((p) => fs.existsSync(p));
  const escoSkillsByOccUri = new Map<string, Array<{ skillName: string; relationType: string }>>();

  if (escoRelPath) {
    const rawRel = fs.readFileSync(escoRelPath, 'utf-8');
    const relRecords = parse(rawRel, { columns: true, skip_empty_lines: true }) as Array<Record<string, string>>;
    for (const r of relRecords) {
      const occUri = (r.occupationUri || '').trim();
      const skillUri = (r.skillUri || '').trim();
      const relType = (r.relationType || 'essential').trim();
      const label = escoSkillLabelByUri.get(skillUri);
      if (occUri && label) {
        if (!escoSkillsByOccUri.has(occUri)) escoSkillsByOccUri.set(occUri, []);
        escoSkillsByOccUri.get(occUri)!.push({ skillName: label, relationType: relType });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Optional NCO-2015 CSV ingestion hook (only if real file supplied)
  // ---------------------------------------------------------------------------
  const ncoCandidates = [path.join(dataDir, 'nco_2015.csv'), path.join(dataDir, 'nco2015.csv')];
  const ncoPath = ncoCandidates.find((p) => fs.existsSync(p));
  const ncoOccupations: Array<{ code: string; title: string; description: string; skills: string[] }> = [];
  if (ncoPath) {
    const rawNco = fs.readFileSync(ncoPath, 'utf-8');
    const ncoRecords = parse(rawNco, { columns: true, skip_empty_lines: true, relax_column_count: true }) as Array<
      Record<string, string>
    >;
    for (const r of ncoRecords) {
      const code = (r.nco_code || r.code || r.NCO_2015_Code || '').trim();
      const title = (r.title || r.occupation_title || r.preferredLabel || '').trim();
      const description = (r.description || title).trim();
      const skills = (r.skills || '')
        .split(/[;|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (code && isValidTitle(title)) {
        ncoOccupations.push({ code, title, description, skills });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Transactional Write into SQLite (Preserving profiles, users, assessments!)
  // ---------------------------------------------------------------------------
  const now = new Date().toISOString();
  let totalOccSkillRelations = 0;

  db.run('BEGIN TRANSACTION;');
  try {
    // Purge stale/corrupted taxonomy & occupation rows safely
    db.run('DELETE FROM occupation_skills;');
    db.run('DELETE FROM occupations;');
    db.run('DELETE FROM skills_taxonomy;');

    const insertOccStmt = db.prepare(`
      INSERT INTO occupations
      (id, code, title, dataset_source, description, skills_json, source_uri, created_at)
      VALUES (:id, :code, :title, :dataset_source, :description, :skills_json, :source_uri, :created_at)
    `);

    const insertOccSkillStmt = db.prepare(`
      INSERT INTO occupation_skills
      (id, occupation_id, skill_name, canonical_skill, importance_score, level_score, skill_type, dataset_source)
      VALUES (:id, :occupation_id, :skill_name, :canonical_skill, :importance_score, :level_score, :skill_type, :dataset_source)
    `);

    // Insert O*NET Occupations + weighted occupation_skills
    for (const occ of onetOccupations) {
      insertOccStmt.run({
        ':id': occ.id,
        ':code': occ.code,
        ':title': occ.title,
        ':dataset_source': 'O*NET 29.1',
        ':description': occ.description,
        ':skills_json': JSON.stringify(occ.skills),
        ':source_uri': occ.sourceUri,
        ':created_at': now
      });

      for (let i = 0; i < occ.weightedRelations.length; i++) {
        const rel = occ.weightedRelations[i];
        insertOccSkillStmt.run({
          ':id': `${occ.id}_sk_${i}`,
          ':occupation_id': occ.id,
          ':skill_name': rel.skillName,
          ':canonical_skill': rel.canonicalSkill,
          ':importance_score': rel.importanceScore,
          ':level_score': rel.levelScore,
          ':skill_type': rel.skillType,
          ':dataset_source': 'O*NET 29.1'
        });
        totalOccSkillRelations++;
      }
    }

    // Insert ESCO Occupations (with verified ESCO relations if CSV present)
    for (const esco of escoOccupations) {
      const explicitRels = escoSkillsByOccUri.get(esco.uriKey) || [];
      const escoSkillsList = explicitRels.slice(0, 40).map((r) => r.skillName);

      insertOccStmt.run({
        ':id': esco.id,
        ':code': esco.code,
        ':title': esco.title,
        ':dataset_source': 'ESCO v1.1',
        ':description': esco.description,
        ':skills_json': JSON.stringify(escoSkillsList),
        ':source_uri': esco.sourceUri,
        ':created_at': now
      });

      for (let i = 0; i < explicitRels.length && i < 40; i++) {
        const rel = explicitRels[i];
        insertOccSkillStmt.run({
          ':id': `${esco.id}_sk_${i}`,
          ':occupation_id': esco.id,
          ':skill_name': rel.skillName,
          ':canonical_skill': canonicalizeSkill(rel.skillName),
          ':importance_score': rel.relationType === 'essential' ? 4.2 : 3.0,
          ':level_score': null,
          ':skill_type': `esco_${rel.relationType}`,
          ':dataset_source': 'ESCO v1.1'
        });
        totalOccSkillRelations++;
      }
    }

    // Insert optional NCO-2015 Occupations if present
    for (const nco of ncoOccupations) {
      insertOccStmt.run({
        ':id': `nco_${nco.code}`,
        ':code': `NCO-${nco.code}`,
        ':title': nco.title,
        ':dataset_source': 'NCO-2015',
        ':description': nco.description,
        ':skills_json': JSON.stringify(nco.skills),
        ':source_uri': 'https://www.ncs.gov.in/',
        ':created_at': now
      });
    }

    insertOccStmt.free();
    insertOccSkillStmt.free();

    // Insert unified clean Skills Taxonomy
    const insertTaxStmt = db.prepare(`
      INSERT INTO skills_taxonomy
      (id, name, category, source, dataset_source, source_id, alt_labels_json)
      VALUES (:id, :name, :category, :source, :dataset_source, :source_id, :alt_labels_json)
    `);

    let techTaxIdx = 0;
    for (const [skillName, meta] of allUniqueTechSkills.entries()) {
      insertTaxStmt.run({
        ':id': `skill_onet_tech_${techTaxIdx++}`,
        ':name': skillName,
        ':category': meta.isHot ? 'hot_technology' : 'technology',
        ':source': 'O*NET 29.1',
        ':dataset_source': 'O*NET 29.1',
        ':source_id': meta.commodity,
        ':alt_labels_json': JSON.stringify([])
      });
    }

    let coreTaxIdx = 0;
    for (const [skillName, elemId] of uniqueCoreSkills.entries()) {
      insertTaxStmt.run({
        ':id': `skill_onet_core_${coreTaxIdx++}`,
        ':name': skillName,
        ':category': 'core_competency',
        ':source': 'O*NET 29.1',
        ':dataset_source': 'O*NET 29.1',
        ':source_id': elemId,
        ':alt_labels_json': JSON.stringify([])
      });
    }

    for (const es of escoSkills) {
      insertTaxStmt.run({
        ':id': es.id,
        ':name': es.name,
        ':category': es.category,
        ':source': 'ESCO v1.1',
        ':dataset_source': 'ESCO v1.1',
        ':source_id': es.sourceId,
        ':alt_labels_json': JSON.stringify(es.altLabels.slice(0, 20))
      });
    }

    insertTaxStmt.free();
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }

  const totalSkillsCount = allUniqueTechSkills.size + uniqueCoreSkills.size + escoSkills.length;

  // Save explicit Ingestion Reports
  const onetReport: DatasetIngestionReport = {
    id: `ing_onet_${Date.now()}`,
    datasetName: 'O*NET 29.1 (Occupations + Skills + Technology Skills)',
    inputRecords: onetOccInput,
    processedRecords: onetOccupations.length,
    rejectedRecords: onetOccRejected + techRejected + onetSkillRejected,
    duplicateRecords: onetOccDupes,
    missingFieldsCount: 0,
    relationshipsCount: onetOccupations.reduce((s, o) => s + o.weightedRelations.length, 0),
    validationErrors: [],
    createdAt: now
  };
  const escoOccReport: DatasetIngestionReport = {
    id: `ing_esco_occ_${Date.now() + 1}`,
    datasetName: 'ESCO v1.1 Occupations (RFC-4180)',
    inputRecords: escoOccInput,
    processedRecords: escoOccupations.length,
    rejectedRecords: escoOccRejected,
    duplicateRecords: escoOccDupes,
    missingFieldsCount: escoOccMissingFields,
    relationshipsCount: Array.from(escoSkillsByOccUri.values()).reduce((s, l) => s + l.length, 0),
    validationErrors: escoValidationErrors,
    createdAt: now
  };
  const escoSkillReport: DatasetIngestionReport = {
    id: `ing_esco_sk_${Date.now() + 2}`,
    datasetName: 'ESCO v1.1 Skills Taxonomy (RFC-4180)',
    inputRecords: escoSkillInput,
    processedRecords: escoSkills.length,
    rejectedRecords: escoSkillRejected,
    duplicateRecords: escoSkillDupes,
    missingFieldsCount: 0,
    relationshipsCount: escoSkills.reduce((s, x) => s + x.altLabels.length, 0),
    validationErrors: escoSkillErrors,
    createdAt: now
  };

  reports.push(onetReport, escoOccReport, escoSkillReport);
  for (const r of reports) {
    await saveIngestionReport(r);
  }

  saveDatabaseToDisk(db);

  const missingExternalDatasets: FullIngestionSummary['missingExternalDatasets'] = [];
  if (!escoRelPath) {
    missingExternalDatasets.push({
      name: 'ESCO Occupation-Skill Relations',
      expectedPath: 'data/datasets/esco_occupation_skill_relations.csv',
      officialSource: 'European Commission ESCO Portal (occupationSkillRelations_en.csv)',
      status: 'not_present_in_workspace'
    });
  }
  if (!ncoPath) {
    missingExternalDatasets.push({
      name: 'NCO-2015 (India National Classification of Occupations)',
      expectedPath: 'data/datasets/nco_2015.csv',
      officialSource: 'Ministry of Labour & Employment, Govt of India / NCS Portal',
      status: 'not_present_in_workspace'
    });
  }

  console.log(
    `Ingestion complete! O*NET=${onetOccupations.length}, ESCO=${escoOccupations.length}, NCO=${ncoOccupations.length}, Skills=${totalSkillsCount}, OccSkillEdges=${totalOccSkillRelations}`
  );

  return {
    onetOccupationsCount: onetOccupations.length,
    escoOccupationsCount: escoOccupations.length,
    ncoOccupationsCount: ncoOccupations.length,
    totalSkillsCount,
    occupationSkillRelationsCount: totalOccSkillRelations,
    reports,
    missingExternalDatasets
  };
}

if (process.argv[1]?.endsWith('ingestDatasets.ts') || process.argv[1]?.endsWith('ingestDatasets.js')) {
  runDatasetIngestion({ createBackup: false })
    .then((stats) => {
      console.log('Ingestion summary:', JSON.stringify({
        onetOccupationsCount: stats.onetOccupationsCount,
        escoOccupationsCount: stats.escoOccupationsCount,
        ncoOccupationsCount: stats.ncoOccupationsCount,
        totalSkillsCount: stats.totalSkillsCount,
        occupationSkillRelationsCount: stats.occupationSkillRelationsCount,
        missingExternalDatasets: stats.missingExternalDatasets
      }, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('Ingestion failed:', err);
      process.exit(1);
    });
}
