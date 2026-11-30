/**
 * AISecGuard — Homepage content
 * Values mirror the backend: app/core/config.py (extensions, upload limit),
 * app/services/risk_engine.py (weights, thresholds) and app/scanners/* (rule IDs).
 */

import { Cpu, Database, Hash, Package } from 'lucide-react';

export const MAX_UPLOAD_MB = 100;

export const SEVERITY_WEIGHTS = { CRITICAL: 10, HIGH: 6, MEDIUM: 3, LOW: 1, INFORMATIONAL: 0 };

/** Same rules as assess_risk() in backend/app/services/risk_engine.py */
export function assessRisk(counts) {
  const score = Object.entries(counts).reduce(
    (sum, [sev, n]) => sum + (SEVERITY_WEIGHTS[sev] ?? 0) * n,
    0,
  );
  let level = 'LOW';
  let reason = score === 0 ? 'No weighted findings.' : 'Score below 5.';
  if (score >= 30 || counts.CRITICAL >= 2) {
    level = 'CRITICAL';
    reason = counts.CRITICAL >= 2 ? 'Two or more CRITICAL findings.' : 'Score of 30 or more.';
  } else if (score >= 15 || counts.CRITICAL >= 1) {
    level = 'HIGH';
    reason = score >= 15 ? 'Score between 15 and 29.' : 'Any CRITICAL finding is at least HIGH.';
  } else if (score >= 5 || counts.HIGH >= 1) {
    level = 'MEDIUM';
    reason = score >= 5 ? 'Score between 5 and 14.' : 'Any HIGH finding is at least MEDIUM.';
  }
  return { score, level, reason };
}

export const SCANNERS = [
  {
    id: 'model',
    icon: Cpu,
    tone: 'teal',
    title: 'Model Scanner',
    badge: 'Static bytes',
    summary:
      'Analyzes supported AI model artifacts for potentially unsafe serialization patterns and suspicious model-related indicators.',
    formats: ['.pkl', '.joblib', '.pt', '.pth', '.h5', '.onnx', '.safetensors', '.bin'],
    rules: [
      ['MODEL-001', 'Pickle-based serialization'],
      ['MODEL-002', 'Dangerous callable in pickle opcodes'],
      ['MODEL-003', 'PyTorch legacy / ZIP pickle format'],
      ['MODEL-006', 'SafeTensors header inspection'],
      ['MODEL-009', 'Suspicious strings in binary'],
    ],
  },
  {
    id: 'dataset',
    icon: Database,
    tone: 'violet',
    title: 'Dataset Scanner',
    badge: 'Statistical',
    summary:
      'Inspects supported datasets for suspicious characteristics and potential data-related security issues.',
    formats: ['.csv', '.json', '.jsonl', '.parquet'],
    rules: [
      ['DATA-001', 'Empty dataset file'],
      ['DATA-002', 'Malformed or unparseable file'],
      ['DATA-010', 'High missing-value rate'],
      ['DATA-007', 'Duplicate row concentration'],
      ['DATA-008', 'Extreme numerical values (z-score)'],
    ],
  },
  {
    id: 'dependency',
    icon: Package,
    tone: 'blue',
    title: 'Dependency Scanner',
    badge: 'Lexical',
    summary:
      'Checks dependency manifests for package-related risks and known vulnerability indicators.',
    formats: ['requirements.txt', 'pyproject.toml'],
    rules: [
      ['DEP-001', 'Empty dependency file'],
      ['DEP-003', 'Unpinned dependency'],
      ['DEP-004', 'Overly broad version range'],
      ['DEP-005', 'Possible typosquatted package'],
      ['DEP-002', 'File could not be parsed'],
    ],
  },
  {
    id: 'integrity',
    icon: Hash,
    tone: 'teal',
    title: 'Integrity Verification',
    badge: 'SHA-256',
    summary:
      'Uses SHA-256 hashing to support file integrity verification and identify changes when a trusted reference hash is available.',
    formats: ['SHA-256', 'Reference Hash'],
    rules: [
      ['PROV-001', 'Stored file integrity verification'],
      ['PROV-002', 'Expected reference hash mismatch'],
      ['PROV-003', 'Hash change across artifact uploads'],
    ],
  },
];

export const FORMAT_COUNT = SCANNERS.filter((s) => s.id !== 'integrity').reduce((n, s) => n + s.formats.length, 0);
export const RULE_COUNT = 30; // MODEL-001..011 (+006b, 010b), DATA-001..011, DEP-001..006

/** Scenarios replayed by the hero console. Findings are what the scanners emit for such files. */
export const CONSOLE_SCENARIOS = [
  {
    file: 'resnet_classifier.pkl',
    type: 'MODEL',
    size: '48 KB',
    scanner: 'ModelScanner',
    findings: [
      ['MODEL-002', 'CRITICAL', 'os.system referenced in pickle opcodes'],
      ['MODEL-001', 'HIGH', 'Pickle-based serialization detected'],
    ],
    level: 'HIGH',
    score: 16,
    verdict: 'Quarantine recommended',
  },
  {
    file: 'training_data.csv',
    type: 'DATASET',
    size: '2.1 MB',
    scanner: 'DatasetScanner',
    findings: [
      ['DATA-007', 'MEDIUM', 'High duplicate row concentration'],
      ['DATA-008', 'MEDIUM', 'Extreme numerical values in 2 columns'],
    ],
    level: 'MEDIUM',
    score: 6,
    verdict: 'Review before training',
  },
  {
    file: 'requirements.txt',
    type: 'DEPENDENCY',
    size: '1 KB',
    scanner: 'DependencyScanner',
    findings: [
      ['DEP-005', 'HIGH', '"reqeusts" looks like a typo of "requests"'],
      ['DEP-003', 'MEDIUM', 'numpy is not version-pinned'],
    ],
    level: 'MEDIUM',
    score: 9,
    verdict: 'Fix before deploying',
  },
];

export const PIPELINE = [
  {
    key: 'upload',
    title: 'Upload Artifact',
    short: 'Upload',
    detail: 'Upload a supported model, dataset or dependency file.',
    code: 'POST /api/v1/artifacts/upload',
  },
  {
    key: 'validate',
    title: 'Validate File',
    short: 'Validate',
    detail: 'Check the file type and basic upload requirements.',
    code: `validate_upload(extension, max_mb=${MAX_UPLOAD_MB})`,
  },
  {
    key: 'scan',
    title: 'Security Scanning',
    short: 'Scan',
    detail: 'Run the relevant scanner and configured security checks.',
    code: 'scanner.scan(path) -> list[Finding]',
  },
  {
    key: 'assess',
    title: 'Risk Assessment',
    short: 'Assess',
    detail: 'Assign severity levels to identified findings and calculate a risk score.',
    code: 'calculate_risk(findings)',
  },
  {
    key: 'review',
    title: 'Review Results',
    short: 'Review',
    detail: 'Explore findings, recommendations, artifact relationships and reports.',
    code: 'GET /api/v1/scans/{id}/report',
  },
];

export const FAQ = [
  {
    q: 'What is AISecGuard?',
    a: 'AISecGuard is an AI supply-chain security platform designed to analyze AI models, datasets and software dependencies for potential security risks.',
  },
  {
    q: 'How does AISecGuard scan uploaded files?',
    a: 'The backend uses specialized Python-based security scanners and predefined checks to inspect supported artifacts and generate security findings.',
  },
  {
    q: 'Does AISecGuard execute uploaded model files?',
    a: 'The platform is designed around static inspection. Uploaded artifacts should not be executed during security analysis.',
  },
  {
    q: 'How is the risk score calculated?',
    a: 'The risk engine assigns severity weights to findings: Informational 0, Low 1, Medium 3, High 6 and Critical 10. The resulting score is categorized into Low, Medium, High or Critical risk.',
  },
  {
    q: 'Does a low-risk score guarantee that a file is safe?',
    a: 'No. The score represents the findings identified by the implemented checks. It does not guarantee that an artifact is completely free from vulnerabilities or attacks.',
  },
  {
    q: 'Can users generate security reports?',
    a: 'Yes. The platform supports security report generation so users can review scan findings and recommendations.',
  },
];
