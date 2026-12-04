"use client";

import { placementEmptyPartsText, placementRouteShown } from "@/app/(manager)/exam/students/new/placement-plan";
import { ChoiceCardGroup } from "@/components/visual/choice-card";
import { useMT } from "@/i18n/manager-client";
import type { TeilPlacementRoute } from "@/lib/exam/teil/placement";

/*
 * The invite wizard's placement on Teil sets (plan 2026-12-04-teil-placement, P3, T10), drawn in the wizard's own
 * language: the line the placement card and the summary say about the route, and the one choice, "Önceki yerleştirme
 * sınavını kullan", as one check card in the look of the Teil exams' "Önceki sınavı kullan". The caller owns the
 * state and the route (placement-plan.ts); these only draw and report.
 */

/**
 * The placement's line for a route (the teacher's choice already in it), or null while the switch is off, when the
 * card keeps today's line: Teil sets and their minutes over every route; the previous test by choice; or the
 * previous test and the empty parts that keep the Teil one out.
 */
export function usePlacementLine() {
  const ti = useMT("teilInvite");
  return (route: TeilPlacementRoute, teilMinutes: { min: number; max: number }, oldMinutes: number): string | null => {
    if (!placementRouteShown(route)) return null;
    if (route.engine === "TEIL") return ti("placementTeil", { min: teilMinutes.min, max: teilMinutes.max });
    if (route.reason === "TEACHER_CHOICE") return ti("placementOldChoice", { minutes: oldMinutes });
    return ti("placementOldStock", { minutes: oldMinutes, parts: placementEmptyPartsText(route.emptyParts) });
  };
}

/** "Önceki yerleştirme sınavını kullan": shown by the caller only while the Teil placement is possible. */
export function PlacementPreferOld({ checked, onChange, minutes }: { checked: boolean; onChange(next: boolean): void; /** The previous placement test's minutes. */ minutes: number }) {
  const ti = useMT("teilInvite");
  return (
    <ChoiceCardGroup
      type="multi"
      name="invite-placement-old"
      look="panel"
      value={checked ? ["old"] : []}
      onChange={(next) => onChange(next.includes("old"))}
      items={[{ value: "old", label: ti("placementPreferOld"), description: ti("placementPreferOldHint", { minutes }) }]}
    />
  );
}
