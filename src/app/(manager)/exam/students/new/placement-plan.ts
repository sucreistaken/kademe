import type { PlacementEmptyPart, TeilPlacementRoute } from "@/lib/exam/teil/placement";
import { teilPartLabel } from "@/lib/exam/teil/labels";
import type { ExamTemplateKey } from "@/lib/exam/templates";

/*
 * The invite wizard's placement on Teil sets, pure (plan 2026-12-04-teil-placement, P3, T10). The server routes the
 * placement card (`teilPlacementRoute` on its own stock count, behind the TEIL_PLACEMENT switch); the wizard only
 * adds the teacher's one choice, the previous placement test, and says the route. The action routes again on its own
 * count when the list is invited, so the wizard's view never decides.
 */

/** The ready placement's key: the card the Teil placement takes over while the switch is on. */
export const PLACEMENT_TEMPLATE_KEY: ExamTemplateKey = "placement";

/**
 * The route a list gets once the teacher's choice is known, in `teilPlacementRoute`'s order: a stocked placement with
 * the previous placement test chosen is OLD TEACHER_CHOICE; every other route stays as the server gave it.
 */
export function placementRouteWithChoice(route: TeilPlacementRoute, preferOld: boolean): TeilPlacementRoute {
  return route.engine === "TEIL" && preferOld ? { engine: "OLD", reason: "TEACHER_CHOICE", emptyParts: [] } : route;
}

/** Whether the wizard says anything about the route: never while the switch is off (nothing new is shown). */
export const placementRouteShown = (route: TeilPlacementRoute): boolean => route.engine === "TEIL" || route.reason !== "SWITCH_OFF";

/** Whether the wizard offers the previous placement test: only while the Teil placement is possible. */
export const placementOffersOld = (route: TeilPlacementRoute): boolean => route.engine === "TEIL";

/** At most this many empty parts are named; the rest are counted ("+3"), as the wizard's other short lists. */
export const EMPTY_PARTS_SHOWN = 3;

/** "B2 Lesen 2, A2 Hören 2 +3": the empty placement parts by level and German part name, in freeze order. */
export function placementEmptyPartsText(parts: readonly PlacementEmptyPart[], shown = EMPTY_PARTS_SHOWN): string {
  const named = parts.slice(0, shown).map((p) => `${p.level} ${teilPartLabel(p.part)}`);
  return named.join(", ") + (parts.length > shown ? ` +${parts.length - shown}` : "");
}
