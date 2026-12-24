import { evaluateCustomLayout, type CustomTrackerLayout } from "@/domain/sizing/custom-layout";
import type { SizingCandidate, SizingResult } from "@/domain/sizing/types";

export const MAX_MOCK_SETS = 999;

export type MockSelection =
  | { kind: "recommended"; candidateId: string }
  | { kind: "custom"; layout: CustomTrackerLayout[] };

export function canSelectCandidate(result: SizingResult, candidate: SizingCandidate) {
  return result.blockingReasons.length === 0
    && result.overallStatus === "PRELIMINARY_COMPATIBLE"
    && candidate.overallStatus === "PRELIMINARY_COMPATIBLE"
    && candidate.totalModules > 0
    && !candidate.findings.some((finding) => finding.status === "FAIL" || finding.status === "INCOMPLETE");
}

export function createMockSnapshot(result: SizingResult, selection: MockSelection) {
  if (result.blockingReasons.length) return null;

  if (selection.kind === "recommended") {
    const candidate = result.candidates.find((item) => item.id === selection.candidateId);
    if (!candidate || !canSelectCandidate(result, candidate)) return null;
    return structuredClone({
      kind: selection.kind, label: `แบบแนะนำที่ ${candidate.rank}`,
      modulesPerSet: candidate.totalModules,
      designPowerWp: candidate.designTotalDcPowerWp,
      topology: candidate.mpptConfigurations.map((configuration) => ({
        trackerIndex: configuration.trackerIndex,
        seriesModules: Array.from({ length: configuration.parallelStrings }, () => configuration.seriesModules),
      })),
      candidate,
      calculation: result,
    });
  }

  const evaluation = evaluateCustomLayout(result, selection.layout);
  if (evaluation.overallStatus !== "PASS" || evaluation.blockingReasons.length || evaluation.totalModules <= 0) return null;
  return structuredClone({
    kind: selection.kind, label: "แบบ Custom",
    modulesPerSet: evaluation.totalModules,
    designPowerWp: evaluation.totalDesignDcPowerWp,
    topology: selection.layout,
    evaluation,
    calculation: result,
  });
}

export type MockSnapshot = NonNullable<ReturnType<typeof createMockSnapshot>>;

export function parseSetQuantity(input: string) {
  if (!/^\d+$/.test(input)) return null;
  const quantity = Number(input);
  return Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= MAX_MOCK_SETS ? quantity : null;
}

export function mockTotals(snapshot: Pick<MockSnapshot, "modulesPerSet">, quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_MOCK_SETS) return null;
  return { inverters: quantity, modules: quantity * snapshot.modulesPerSet };
}

// Page-memory only: the same calculated selection reopens one simulated draft.
// A changed calculation/layout receives a new snapshot, not an update to an earlier draft.
export type MockDraft = { id: string; snapshot: MockSnapshot };
export function getMockDraft(drafts: Map<string, MockDraft>, snapshot: MockSnapshot): MockDraft {
  const { calculationId, calculatedAt, engineVersion, assumptions, overrides, equipment } = snapshot.calculation;
  const key = JSON.stringify([calculationId, calculatedAt, engineVersion, assumptions, overrides, equipment, snapshot.kind, snapshot.topology]);
  const existing = drafts.get(key);
  if (existing) return existing;
  const draft = { id: `MOCK-${String(drafts.size + 1).padStart(3, "0")}`, snapshot };
  drafts.set(key, draft);
  return draft;
}
