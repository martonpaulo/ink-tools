// Written by scripts/registry.py from registry/edit-requests.json (#894); never edit it by hand.
/** The most one edit request to the helper holds, for the limits the helper checks. */
export const EDIT_LIMITS = {operations: 64, elements: 64, text: 500, keyword: 100} as const;
