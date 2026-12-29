// Type declarations for skills/family-shopping/scripts/ireland.mjs (audit 29 Dec 2026).
// Shapes are intentionally permissive (unknown records) until each
// contract is pinned; the export surface itself is exact and tested.
export type BasketRecord = Record<string, unknown>
export type BasketErrorCode = string & {}

export declare function importIreland(...args: any[]): any
export declare function readReceipt(...args: any[]): any
export declare function compareReceipt(...args: any[]): any
