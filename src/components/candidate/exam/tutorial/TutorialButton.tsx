"use client";

import { CirclePlay } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { TutorialScript } from "./script-types";
import { formatPlayTime } from "./timeline";
import { useTutorial } from "./use-tutorial";

/** "Watch how it works (0:40)": a quiet button on a section introduction; the length is the tutorial's own. */
export function TutorialButton({ script, onOpen }: { script: TutorialScript; onOpen: () => void }) {
  const tt = useTranslations("tutorial");
  const { timeline } = useTutorial(script);
  return (
    <button type="button" onClick={onOpen} className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "h-11 [@media(max-height:760px)]:h-9 gap-2 [@media(max-height:760px)]:gap-1.5 px-5 [@media(max-height:760px)]:px-3.5 [@media(max-height:760px)]:text-[14px]")}>
      <CirclePlay aria-hidden className="size-5" strokeWidth={2} />
      {tt("watch", { time: formatPlayTime(Math.round(timeline.total / 1000) * 1000) })}
    </button>
  );
}
