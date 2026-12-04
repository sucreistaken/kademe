/** Where a Teil set comes from. Official and publisher sets are never edited. */
export const TEIL_SET_SOURCES = ["OFFICIAL", "PUBLISHER", "SCHOOL", "AI"] as const;
export type TeilSetSource = (typeof TEIL_SET_SOURCES)[number];
