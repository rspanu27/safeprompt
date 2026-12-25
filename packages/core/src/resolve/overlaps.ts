import { SEVERITY_RANK } from '../severity';
import type { Finding } from '../types';

/** Severity, then span length, then position. Detector id breaks the last tie. */
function byPriority(a: Finding, b: Finding): number {
  return (
    SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
    b.span.end - b.span.start - (a.span.end - a.span.start) ||
    a.span.start - b.span.start ||
    a.detectorId.localeCompare(b.detectorId)
  );
}

/** Turn a run of findings that overlap each other into one finding covering all of them. */
function merge(cluster: readonly Finding[], end: number): Finding {
  const [winner] = [...cluster].sort(byPriority);
  const [first] = cluster;
  if (winner === undefined || first === undefined) throw new Error('empty cluster');
  if (cluster.length === 1) return winner;

  const others = new Set(cluster.map((f) => f.label));
  others.delete(winner.label);

  return {
    ...winner,
    span: { start: first.span.start, end },
    evidence:
      others.size === 0
        ? winner.evidence
        : [...winner.evidence, `Also matched as: ${[...others].sort().join(', ')}`],
  };
}

/**
 * Reduce findings to a set that doesn't overlap.
 *
 * A single `postgres://user:pw@host/db` is matched by the database URL,
 * password and hostname detectors at the same time. Redacting all three would
 * mangle the output, and listing all three would make one leak look like
 * three. The most serious finding wins and records which other detectors
 * matched, so the UI can still mention the password.
 *
 * The result covers everything any of them matched. Keeping only the winner's
 * own span would leave the rest of a longer match in the text: in
 * `API_SECRET="sk_live_…:rest"` the Stripe key wins, and `:rest` is a secret
 * too.
 */
export function resolveOverlaps(findings: readonly Finding[]): readonly Finding[] {
  const ordered = [...findings].sort((a, b) => a.span.start - b.span.start);
  const resolved: Finding[] = [];

  let cluster: Finding[] = [];
  let clusterEnd = 0;

  for (const finding of ordered) {
    if (cluster.length > 0 && finding.span.start >= clusterEnd) {
      resolved.push(merge(cluster, clusterEnd));
      cluster = [];
      clusterEnd = 0;
    }
    cluster.push(finding);
    clusterEnd = Math.max(clusterEnd, finding.span.end);
  }

  if (cluster.length > 0) resolved.push(merge(cluster, clusterEnd));
  return resolved;
}
