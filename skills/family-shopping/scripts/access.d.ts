// Type declarations for skills/family-shopping/scripts/access.mjs (audit 29 Dec 2026).
// Shapes are intentionally permissive (unknown records) until each
// contract is pinned; the export surface itself is exact and tested.
export type BasketRecord = Record<string, unknown>
export type BasketErrorCode = string & {}

export declare function moduleMenu(...args: any[]): any
export declare function policyStaples(...args: any[]): any
export declare function proposeLearning(...args: any[]): any
export declare function reviewLearning(...args: any[]): any
export declare function createTracer(...args: any[]): any
export declare function approvalTimeline(...args: any[]): any
export declare function run(...args: any[]): any
