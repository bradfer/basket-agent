// Type declarations for skills/family-shopping/scripts/core.mjs (audit 29 Dec 2026).
// Shapes are intentionally permissive (unknown records) until each
// contract is pinned; the export surface itself is exact and tested.
export type BasketRecord = Record<string, unknown>
export type BasketErrorCode = string & {}

export declare function planShop(...args: any[]): any
export declare function compareCart(...args: any[]): any
export declare function mergeRequests(...args: any[]): any
export declare function household(...args: any[]): any
export declare function auditedHousehold(...args: any[]): any
export declare function reviewStock(...args: any[]): any
export declare function validateStockCandidates(...args: any[]): any
export declare function assessStockCandidates(...args: any[]): any
export declare function bridgeStockCandidates(...args: any[]): any
export declare function reviewStockCandidates(...args: any[]): any
export declare function useFirstPrompts(...args: any[]): any
export declare function mealGapFence(...args: any[]): any
export declare function stockSnapshotConsent(...args: any[]): any
export declare function stockMetrics(...args: any[]): any
export declare const STOCK_CANDIDATE_SCHEMA: any
export declare const STOCK_FRESHNESS_MS: any
export declare const forgetStock: any
export declare function staplesProfile(...args: any[]): any
export declare function resolveVaguePack(...args: any[]): any
export declare function confirmAssumedPack(...args: any[]): any
export declare function photoConfidenceFlow(...args: any[]): any
export declare function useFirstMealPlan(...args: any[]): any
export declare function generateShoppingList(...args: any[]): any
export declare function pilotMetrics(...args: any[]): any
export declare const forgetStaples: any
export declare const PACK_DEFAULTS: any
export declare const MEAL_TEMPLATES: any
export declare function ownerTolerances(...args: any[]): any
export declare function assessApprovalChange(...args: any[]): any
export declare function provenanceSlip(...args: any[]): any
export declare function decayStockCandidates(...args: any[]): any
export declare function adversarialDemo(...args: any[]): any
export declare const TOLERANCE_SCHEMA: any
export declare const TOLERANCE_PROPOSAL_THRESHOLDS: Readonly<{
  price_change: number
  same_pack_substitute: number
}>
export declare function proposeTolerances(...args: any[]): any
export declare function declineToleranceProposal(...args: any[]): any
export declare function acceptToleranceProposal(...args: any[]): any
export declare function revokeTolerance(...args: any[]): any
export declare function recordToleranceUse(...args: any[]): any
export declare function standingToleranceReview(...args: any[]): any
