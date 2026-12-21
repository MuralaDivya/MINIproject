import fs from 'fs';
import path from 'path';
import { getDatabase, saveDatabaseToDisk } from './db.js';
import { canonicalizeSkill, tokenizeText } from './skillNormalizer.js';

export interface ModelMetricsReport {
  modelName: string;
  version: string;
  algorithm: string;
  trainedAt: string;
  trainSize: number;
  valSize: number;
  testSize: number;
  numClasses: number;
  accuracy: number;
  macroF1: number;
  cvMeanMacroF1: number;
  cvStdMacroF1: number;
  leakageChecked: boolean;
  duplicatesRemoved: number;
}

export interface TrainedCareerModelArtifact {
  version: string;
  trainedAt: string;
  vocab: Record<string, number>;
  idf: number[];
  classes: string[];
  classNames: Record<string, string>;
  weights: number[][]; // [numClasses][vocabSize]
  biases: number[];
  metrics: {
    logreg: ModelMetricsReport;
    centroidCosine: ModelMetricsReport;
  };
}

export const SOC_MAJOR_GROUP_NAMES: Record<string, string> = {
  '11': 'Management Occupations',
  '13': 'Business & Financial Operations',
  '15': 'Computer & Mathematical Science',
  '17': 'Architecture & Engineering',
  '19': 'Life, Physical & Social Science',
  '21': 'Community & Social Service',
  '23': 'Legal Occupations',
  '25': 'Educational Instruction & Library',
  '27': 'Arts, Design, Entertainment & Media',
  '29': 'Healthcare Practitioners & Technical',
  '31': 'Healthcare Support',
  '33': 'Protective Service',
  '35': 'Food Preparation & Serving',
  '37': 'Building & Grounds Maintenance',
  '39': 'Personal Care & Service',
  '41': 'Sales & Related',
  '43': 'Office & Administrative Support',
  '45': 'Farming, Fishing & Forestry',
  '47': 'Construction & Extraction',
  '49': 'Installation, Maintenance & Repair',
  '51': 'Production Occupations',
  '53': 'Transportation & Material Moving'
};

const MODEL_FILE = path.resolve(process.cwd(), 'data/models/tfidf_logreg_v1.json');

let cachedModel: TrainedCareerModelArtifact | null = null;
let cachedSemanticVocab: Map<string, number> | null = null;
let cachedSemanticIdf: Map<string, number> | null = null;

function extractWordAndCharNgrams(text: string): string[] {
  const tokens = tokenizeText(text);
  const features: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    features.push(`w:${t}`);
    if (i + 1 < tokens.length) {
      features.push(`bi:${t}_${tokens[i + 1]}`);
    }
    // Character 3-grams and 4-grams capture subword morphology & skill variants
    const padded = `^${t}$`;
    for (let j = 0; j <= padded.length - 3; j++) {
      features.push(`c3:${padded.slice(j, j + 3)}`);
    }
    if (padded.length >= 4) {
      for (let j = 0; j <= padded.length - 4; j++) {
        features.push(`c4:${padded.slice(j, j + 4)}`);
      }
    }
  }
  return features;
}

export function buildSparseTfidfVector(text: string, vocab: Record<string, number>, idf: number[]): Map<number, number> {
  const counts = new Map<number, number>();
  const feats = extractWordAndCharNgrams(text);
  for (const f of feats) {
    const idx = vocab[f];
    if (idx !== undefined) {
      counts.set(idx, (counts.get(idx) || 0) + 1);
    }
  }
  let normSq = 0;
  const vec = new Map<number, number>();
  for (const [idx, tf] of counts.entries()) {
    const val = (1 + Math.log(tf)) * (idf[idx] || 1);
    vec.set(idx, val);
    normSq += val * val;
  }
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (const [idx, v] of vec.entries()) {
      vec.set(idx, v / norm);
    }
  }
  return vec;
}

export function sparseCosineSimilarity(vecA: Map<number, number>, vecB: Map<number, number>): number {
  if (vecA.size === 0 || vecB.size === 0) return 0;
  let dot = 0;
  const [small, large] = vecA.size <= vecB.size ? [vecA, vecB] : [vecB, vecA];
  for (const [idx, valA] of small.entries()) {
    const valB = large.get(idx);
    if (valB !== undefined) {
      dot += valA * valB;
    }
  }
  return Math.max(0, Math.min(1, dot));
}

function deterministicShuffle<T>(arr: T[], seed: number = 42): T[] {
  const copy = [...arr];
  let s = seed;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function computeMacroF1(yTrue: number[], yPred: number[], numClasses: number): { accuracy: number; macroF1: number } {
  let correct = 0;
  for (let i = 0; i < yTrue.length; i++) {
    if (yTrue[i] === yPred[i]) correct++;
  }
  const accuracy = yTrue.length > 0 ? correct / yTrue.length : 0;

  let f1Sum = 0;
  let activeClasses = 0;
  for (let c = 0; c < numClasses; c++) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (let i = 0; i < yTrue.length; i++) {
      if (yPred[i] === c && yTrue[i] === c) tp++;
      else if (yPred[i] === c && yTrue[i] !== c) fp++;
      else if (yPred[i] !== c && yTrue[i] === c) fn++;
    }
    if (tp + fp + fn === 0) continue;
    activeClasses++;
    const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
    const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
    f1Sum += f1;
  }
  return {
    accuracy: Number(accuracy.toFixed(4)),
    macroF1: Number((activeClasses > 0 ? f1Sum / activeClasses : 0).toFixed(4))
  };
}

function trainMultinomialLogReg(
  X: Array<Map<number, number>>,
  y: number[],
  numClasses: number,
  vocabSize: number,
  epochs: number = 22,
  lr: number = 0.85,
  l2: number = 0.0005
): { weights: number[][]; biases: number[] } {
  const weights = Array.from({ length: numClasses }, () => new Array<number>(vocabSize).fill(0));
  const biases = new Array<number>(numClasses).fill(0);

  // Class balancing inverse frequency weights
  const counts = new Array<number>(numClasses).fill(0);
  for (const label of y) counts[label]++;
  const maxCnt = Math.max(1, ...counts);
  const classWeight = counts.map((c) => Math.min(4.0, maxCnt / Math.max(1, c)));

  const order = deterministicShuffle(
    X.map((_, i) => i),
    1337
  );

  for (let ep = 0; ep < epochs; ep++) {
    const stepLr = lr / (1 + ep * 0.08);
    for (const idx of order) {
      const vec = X[idx];
      const target = y[idx];
      const logits = new Array<number>(numClasses);
      let maxLogit = -Infinity;

      for (let c = 0; c < numClasses; c++) {
        let z = biases[c];
        const wRow = weights[c];
        for (const [fIdx, fVal] of vec.entries()) {
          z += wRow[fIdx] * fVal;
        }
        logits[c] = z;
        if (z > maxLogit) maxLogit = z;
      }

      let expSum = 0;
      const probs = new Array<number>(numClasses);
      for (let c = 0; c < numClasses; c++) {
        const e = Math.exp(Math.max(-30, logits[c] - maxLogit));
        probs[c] = e;
        expSum += e;
      }
      for (let c = 0; c < numClasses; c++) probs[c] /= expSum;

      const sampleScale = classWeight[target];
      for (let c = 0; c < numClasses; c++) {
        const err = (probs[c] - (c === target ? 1 : 0)) * sampleScale;
        biases[c] -= stepLr * err * 0.25;
        const wRow = weights[c];
        for (const [fIdx, fVal] of vec.entries()) {
          wRow[fIdx] -= stepLr * (err * fVal + l2 * wRow[fIdx]);
        }
      }
    }
  }
  return { weights, biases };
}

function predictLogReg(
  X: Array<Map<number, number>>,
  weights: number[][],
  biases: number[]
): Array<{ classIdx: number; probs: number[] }> {
  const numClasses = weights.length;
  return X.map((vec) => {
    const logits = new Array<number>(numClasses);
    let maxL = -Infinity;
    for (let c = 0; c < numClasses; c++) {
      let z = biases[c];
      const wRow = weights[c];
      for (const [fIdx, fVal] of vec.entries()) {
        z += wRow[fIdx] * fVal;
      }
      logits[c] = z;
      if (z > maxL) maxL = z;
    }
    let sum = 0;
    const probs = new Array<number>(numClasses);
    for (let c = 0; c < numClasses; c++) {
      const e = Math.exp(Math.max(-30, logits[c] - maxL));
      probs[c] = e;
      sum += e;
    }
    let bestC = 0;
    for (let c = 0; c < numClasses; c++) {
      probs[c] /= sum;
      if (probs[c] > probs[bestC]) bestC = c;
    }
    return { classIdx: bestC, probs };
  });
}

function trainAndPredictRocchioCentroid(
  XTrain: Array<Map<number, number>>,
  yTrain: number[],
  XEval: Array<Map<number, number>>,
  numClasses: number,
  vocabSize: number
): number[] {
  const centroids = Array.from({ length: numClasses }, () => new Float64Array(vocabSize));
  const counts = new Array<number>(numClasses).fill(0);

  for (let i = 0; i < XTrain.length; i++) {
    const c = yTrain[i];
    counts[c]++;
    for (const [fIdx, fVal] of XTrain[i].entries()) {
      centroids[c][fIdx] += fVal;
    }
  }
  for (let c = 0; c < numClasses; c++) {
    let normSq = 0;
    for (let j = 0; j < vocabSize; j++) normSq += centroids[c][j] * centroids[c][j];
    const norm = Math.sqrt(normSq);
    if (norm > 0) {
      for (let j = 0; j < vocabSize; j++) centroids[c][j] /= norm;
    }
  }

  return XEval.map((vec) => {
    let bestC = 0;
    let bestSim = -Infinity;
    for (let c = 0; c < numClasses; c++) {
      if (counts[c] === 0) continue;
      let dot = 0;
      for (const [fIdx, fVal] of vec.entries()) {
        dot += centroids[c][fIdx] * fVal;
      }
      if (dot > bestSim) {
        bestSim = dot;
        bestC = c;
      }
    }
    return bestC;
  });
}

/**
 * Trains & evaluates TF-IDF + Multinomial Logistic Regression + Rocchio Centroid baseline
 * on strict non-overlapping splits of real O*NET 29.1 occupations (zero title leakage!).
 */
export async function trainCareerMLModels(forceRetrain: boolean = false): Promise<TrainedCareerModelArtifact> {
  if (!forceRetrain && cachedModel) return cachedModel;
  if (!forceRetrain && fs.existsSync(MODEL_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(MODEL_FILE, 'utf-8')) as TrainedCareerModelArtifact;
      if (parsed?.weights?.length > 0 && parsed?.metrics?.logreg) {
        cachedModel = parsed;
        return parsed;
      }
    } catch {
      // Fall through to retrain
    }
  }

  const db = await getDatabase();
  const stmt = db.prepare(
    `SELECT code, description, skills_json FROM occupations WHERE dataset_source = 'O*NET 29.1'`
  );

  const rawByGroup = new Map<string, string[]>();
  const seenSignatures = new Set<string>();
  let duplicatesRemoved = 0;

  while (stmt.step()) {
    const r = stmt.getAsObject();
    const code = String(r.code || '');
    const major = code.split('-')[0];
    let skills: string[] = [];
    try {
      skills = JSON.parse((r.skills_json as string) || '[]');
    } catch {
      skills = [];
    }
    if (skills.length < 3 || !major) continue;

    // Exclude occupation title strictly to prevent target leakage!
    const text = `${skills.map(canonicalizeSkill).join(' ')} ${String(r.description || '')}`.trim();
    const sig = text.toLowerCase().slice(0, 180);
    if (seenSignatures.has(sig)) {
      duplicatesRemoved++;
      continue;
    }
    seenSignatures.add(sig);
    if (!rawByGroup.has(major)) rawByGroup.set(major, []);
    rawByGroup.get(major)!.push(text);
  }
  stmt.free();

  // Keep major groups with >= 18 occupations for statistically valid stratified splits & CV
  const eligibleGroups = Array.from(rawByGroup.entries())
    .filter(([, samples]) => samples.length >= 18)
    .sort((a, b) => a[0].localeCompare(b[0]));

  const classes = eligibleGroups.map(([g]) => g);
  const classNames: Record<string, string> = {};
  for (const c of classes) {
    classNames[c] = SOC_MAJOR_GROUP_NAMES[c] || `SOC Group ${c}`;
  }

  // Stratified 70 / 15 / 15 split
  const trainSamples: Array<{ text: string; label: number }> = [];
  const valSamples: Array<{ text: string; label: number }> = [];
  const testSamples: Array<{ text: string; label: number }> = [];

  for (let cIdx = 0; cIdx < eligibleGroups.length; cIdx++) {
    const items = deterministicShuffle(eligibleGroups[cIdx][1], 100 + cIdx);
    const nTest = Math.max(2, Math.round(items.length * 0.15));
    const nVal = Math.max(2, Math.round(items.length * 0.15));
    for (let i = 0; i < items.length; i++) {
      if (i < nTest) testSamples.push({ text: items[i], label: cIdx });
      else if (i < nTest + nVal) valSamples.push({ text: items[i], label: cIdx });
      else trainSamples.push({ text: items[i], label: cIdx });
    }
  }

  const trainValSamples = [...trainSamples, ...valSamples];

  // Fit TF-IDF dictionary ONLY on train+val (strictly zero test-set leakage!)
  const df = new Map<string, number>();
  for (const s of trainValSamples) {
    const uniq = new Set(extractWordAndCharNgrams(s.text));
    for (const f of uniq) {
      df.set(f, (df.get(f) || 0) + 1);
    }
  }

  const minDf = 2;
  const maxVocab = 3500;
  const sortedTerms = Array.from(df.entries())
    .filter(([, count]) => count >= minDf)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxVocab);

  const vocab: Record<string, number> = {};
  const idf: number[] = [];
  const N = Math.max(1, trainValSamples.length);
  for (let i = 0; i < sortedTerms.length; i++) {
    const [term, count] = sortedTerms[i];
    vocab[term] = i;
    idf.push(Math.log((N + 1) / (count + 1)) + 1);
  }
  const vocabSize = idf.length;

  const XTrain = trainSamples.map((s) => buildSparseTfidfVector(s.text, vocab, idf));
  const yTrain = trainSamples.map((s) => s.label);
  const XTrainVal = trainValSamples.map((s) => buildSparseTfidfVector(s.text, vocab, idf));
  const yTrainVal = trainValSamples.map((s) => s.label);
  const XTest = testSamples.map((s) => buildSparseTfidfVector(s.text, vocab, idf));
  const yTest = testSamples.map((s) => s.label);

  // 5-Fold Stratified Cross-Validation on Train+Val
  const folds: Array<{ x: Array<Map<number, number>>; y: number[] }> = Array.from({ length: 5 }, () => ({
    x: [],
    y: []
  }));
  for (let cIdx = 0; cIdx < classes.length; cIdx++) {
    const indices = trainValSamples
      .map((s, idx) => (s.label === cIdx ? idx : -1))
      .filter((idx) => idx !== -1);
    for (let k = 0; k < indices.length; k++) {
      const fIdx = k % 5;
      folds[fIdx].x.push(XTrainVal[indices[k]]);
      folds[fIdx].y.push(yTrainVal[indices[k]]);
    }
  }

  const cvLogRegScores: number[] = [];
  const cvCentroidScores: number[] = [];
  for (let f = 0; f < 5; f++) {
    const foldTrX: Array<Map<number, number>> = [];
    const foldTrY: number[] = [];
    for (let k = 0; k < 5; k++) {
      if (k !== f) {
        foldTrX.push(...folds[k].x);
        foldTrY.push(...folds[k].y);
      }
    }
    const modelFold = trainMultinomialLogReg(foldTrX, foldTrY, classes.length, vocabSize, 18, 0.85, 0.0005);
    const predsLR = predictLogReg(folds[f].x, modelFold.weights, modelFold.biases).map((p) => p.classIdx);
    cvLogRegScores.push(computeMacroF1(folds[f].y, predsLR, classes.length).macroF1);

    const predsCent = trainAndPredictRocchioCentroid(foldTrX, foldTrY, folds[f].x, classes.length, vocabSize);
    cvCentroidScores.push(computeMacroF1(folds[f].y, predsCent, classes.length).macroF1);
  }

  const meanStd = (arr: number[]) => {
    const mean = arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
    const std = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, arr.length));
    return { mean: Number(mean.toFixed(4)), std: Number(std.toFixed(4)) };
  };

  // Train final model on Train+Val and evaluate strictly once on held-out Test
  const trained = trainMultinomialLogReg(XTrainVal, yTrainVal, classes.length, vocabSize, 22, 0.85, 0.0005);
  const testPredsLR = predictLogReg(XTest, trained.weights, trained.biases).map((p) => p.classIdx);
  const lrTestEval = computeMacroF1(yTest, testPredsLR, classes.length);
  const lrCvStats = meanStd(cvLogRegScores);

  const testPredsCent = trainAndPredictRocchioCentroid(XTrain, yTrain, XTest, classes.length, vocabSize);
  const centTestEval = computeMacroF1(yTest, testPredsCent, classes.length);
  const centCvStats = meanStd(cvCentroidScores);

  const trainedAt = new Date().toISOString();
  const version = 'tfidf-logreg-v1.0.0';

  const artifact: TrainedCareerModelArtifact = {
    version,
    trainedAt,
    vocab,
    idf,
    classes,
    classNames,
    weights: trained.weights.map((row) => row.map((v) => Number(v.toFixed(5)))),
    biases: trained.biases.map((v) => Number(v.toFixed(5))),
    metrics: {
      logreg: {
        modelName: 'TF-IDF (Word 1-2 + Char 3-4) + Multinomial Logistic Regression',
        version,
        algorithm: 'Multinomial Logistic Regression (L2 SGD, balanced)',
        trainedAt,
        trainSize: trainSamples.length,
        valSize: valSamples.length,
        testSize: testSamples.length,
        numClasses: classes.length,
        accuracy: lrTestEval.accuracy,
        macroF1: lrTestEval.macroF1,
        cvMeanMacroF1: lrCvStats.mean,
        cvStdMacroF1: lrCvStats.std,
        leakageChecked: true,
        duplicatesRemoved
      },
      centroidCosine: {
        modelName: 'TF-IDF + Rocchio Nearest-Centroid Classifier (Baseline)',
        version,
        algorithm: 'Cosine Nearest Centroid',
        trainedAt,
        trainSize: trainSamples.length,
        valSize: valSamples.length,
        testSize: testSamples.length,
        numClasses: classes.length,
        accuracy: centTestEval.accuracy,
        macroF1: centTestEval.macroF1,
        cvMeanMacroF1: centCvStats.mean,
        cvStdMacroF1: centCvStats.std,
        leakageChecked: true,
        duplicatesRemoved
      }
    }
  };

  fs.mkdirSync(path.dirname(MODEL_FILE), { recursive: true });
  fs.writeFileSync(MODEL_FILE, JSON.stringify(artifact));
  cachedModel = artifact;

  // Record model version metadata in SQLite ml_models table
  try {
    const stmtIns = db.prepare(`
      INSERT OR REPLACE INTO ml_models
      (id, model_name, version, algorithm, metrics_json, artifact_path, trained_at, dataset_summary)
      VALUES (:id, :model_name, :version, :algorithm, :metrics_json, :artifact_path, :trained_at, :dataset_summary)
    `);
    stmtIns.run({
      ':id': `ml_${version}`,
      ':model_name': artifact.metrics.logreg.modelName,
      ':version': version,
      ':algorithm': artifact.metrics.logreg.algorithm,
      ':metrics_json': JSON.stringify(artifact.metrics),
      ':artifact_path': 'data/models/tfidf_logreg_v1.json',
      ':trained_at': trainedAt,
      ':dataset_summary': `O*NET 29.1 (${trainValSamples.length + testSamples.length} unique records, ${classes.length} SOC major groups)`
    });
    stmtIns.free();
    saveDatabaseToDisk(db);
  } catch (err) {
    console.warn('Warning saving ml_models row:', err);
  }

  return artifact;
}

export async function predictCareerFamilyWithLocalML(
  profileText: string,
  topK: number = 4
): Promise<Array<{ socMajorGroup: string; groupName: string; probability: number }>> {
  const model = await trainCareerMLModels(false);
  const vec = buildSparseTfidfVector(profileText, model.vocab, model.idf);
  const [{ probs }] = predictLogReg([vec], model.weights, model.biases);

  return probs
    .map((p, i) => ({
      socMajorGroup: model.classes[i],
      groupName: model.classNames[model.classes[i]] || model.classes[i],
      probability: Number(p.toFixed(4))
    }))
    .sort((a, b) => b.probability - a.probability)
    .slice(0, topK);
}

/**
 * Local TF-IDF + Subword Character N-Gram Cosine Vectorizer across all occupations
 * (Honest distinct retrieval signal from BM25 & skill slot matching).
 */
export async function getCorpusSemanticVectorSpace(): Promise<{
  vocab: Map<string, number>;
  idf: Map<string, number>;
}> {
  if (cachedSemanticVocab && cachedSemanticIdf) {
    return { vocab: cachedSemanticVocab, idf: cachedSemanticIdf };
  }

  const model = await trainCareerMLModels(false);
  const vocab = new Map<string, number>();
  const idf = new Map<string, number>();

  for (const [term, idx] of Object.entries(model.vocab)) {
    vocab.set(term, idx);
    idf.set(term, model.idf[idx] || 1);
  }
  cachedSemanticVocab = vocab;
  cachedSemanticIdf = idf;
  return { vocab, idf };
}

export async function computeLocalTfidfCosineVector(text: string): Promise<Map<number, number>> {
  const model = await trainCareerMLModels(false);
  return buildSparseTfidfVector(text, model.vocab, model.idf);
}
