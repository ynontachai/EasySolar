import { describe, expect, it } from "vitest";
import { verifiedSizing } from "../../../tests/fixtures/verified-sizing";
import { canSelectCandidate, createMockSnapshot, getMockDraft, mockTotals, parseSetQuantity } from "./mock-checkout";

describe("private mock checkout", () => {
  it("preserves the exact selected candidate, equipment revisions and topology independently of later edits", () => {
    const result = verifiedSizing();
    const candidate = result.candidates.at(-1)!;
    expect(canSelectCandidate(result, candidate)).toBe(true);
    const snapshot = createMockSnapshot(result, { kind: "recommended", candidateId: candidate.id })!;
    expect(snapshot).toMatchObject({ candidate, modulesPerSet: candidate.totalModules, calculation: { equipment: result.equipment, engineVersion: result.engineVersion } });
    const originalCount = candidate.totalModules;
    candidate.totalModules = 1;
    expect(snapshot.modulesPerSet).toBe(originalCount);
    expect(snapshot.topology.flatMap((tracker) => tracker.seriesModules).reduce((sum, modules) => sum + modules, 0)).toBe(originalCount);
  });
  it("refuses global blockers, missing candidate, incomplete and failed findings", () => {
    const result = verifiedSizing();
    const candidate = result.candidates[0];
    expect(createMockSnapshot(result, { kind: "recommended", candidateId: "missing" })).toBeNull();
    expect(createMockSnapshot({ ...result, blockingReasons: ["test blocker"] }, { kind: "recommended", candidateId: candidate.id })).toBeNull();
    for (const status of ["FAIL", "INCOMPLETE"] as const) {
      const bad = { ...candidate, findings: [{ ...candidate.findings[0], status }] };
      expect(canSelectCandidate(result, bad)).toBe(false);
    }
  });
  it("snapshots evaluated custom topology without mutating the earlier selection", () => {
    const result = verifiedSizing();
    const layout = [{ trackerIndex: 1, seriesModules: [11] }, { trackerIndex: 2, seriesModules: [11] }];
    const snapshot = createMockSnapshot(result, { kind: "custom", layout })!;
    expect(snapshot.modulesPerSet).toBe(22);
    expect(snapshot).toMatchObject({ kind: "custom", evaluation: { overallStatus: "PASS" } });
    layout[0].seriesModules[0] = 1;
    expect(snapshot.topology[0].seriesModules[0]).toBe(11);
    expect(createMockSnapshot(result, { kind: "custom", layout })).toBeNull();
  });
  it("reopens the same simulated draft without overwriting a different layout", () => {
    const result = verifiedSizing();
    const drafts = new Map();
    const first = createMockSnapshot(result, { kind: "recommended", candidateId: result.candidates[0].id })!;
    const draft = getMockDraft(drafts, first);
    expect(getMockDraft(drafts, structuredClone(first))).toBe(draft);
    const custom = createMockSnapshot(result, { kind: "custom", layout: [{ trackerIndex: 1, seriesModules: [11] }, { trackerIndex: 2, seriesModules: [11] }] })!;
    expect(getMockDraft(drafts, custom).id).not.toBe(draft.id);
    expect(drafts.size).toBe(2);
    expect(draft.snapshot).toEqual(first);
  });
  it("multiplies identical sets, rejecting invalid quantities", () => {
    expect(mockTotals({ modulesPerSet: 20 }, 3)).toEqual({ inverters: 3, modules: 60 });
    for (const input of ["", "0", "-1", "1.5", "1e2", "1000", "NaN"]) expect(parseSetQuantity(input)).toBeNull();
    expect(parseSetQuantity("999")).toBe(999);
    expect(mockTotals({ modulesPerSet: 20 }, 0)).toBeNull();
  });
});
