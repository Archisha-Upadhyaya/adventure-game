"use client";

import { useState } from "react";
import { heroSpriteUrl } from "@/lib/visuals/sprites";

/**
 * Hero art for the dialogue (bust crop of the full-body SVG). Falls back to
 * the legacy pixel-art PNG if the SVG isn't there yet.
 */
export function HeroPortrait({ role, name, className }: { role: string | null | undefined; name?: string; className?: string }) {
  const svg = heroSpriteUrl(role);
  const png = `/sprites/characters/${(role ?? "warrior").toLowerCase()}.png`;
  const [failed, setFailed] = useState<string | null>(null);
  const usePng = failed === svg;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={usePng ? png : svg}
      alt={name ? `${name}, ${(role ?? "hero").toLowerCase()}` : (role ?? "hero").toLowerCase()}
      draggable={false}
      className={`dlg-hero-img ${usePng ? "is-pixel" : ""} ${className ?? ""}`}
      onError={() => {
        if (!usePng) setFailed(svg);
      }}
    />
  );
}
