// Type declarations for skills/family-shopping/scripts/capture.mjs (audit 29 Dec 2026).
// Shapes are intentionally permissive (unknown records) until each
// contract is pinned; the export surface itself is exact and tested.
export type BasketRecord = Record<string, unknown>
export type BasketErrorCode = string & {}

export declare function capture(...args: any[]): any
export declare function confirmReceipt(...args: any[]): any
