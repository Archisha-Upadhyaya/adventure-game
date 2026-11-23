"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { RoleId } from "@/types/game";
import { ROLES } from "@/data/game-rules";
import { heroSpriteUrl } from "@/lib/visuals/sprites";

/** Legacy chibi PNG, only used if the new SVG hero art is missing. */
function legacySprite(role: RoleId) {
  return `/sprites/characters/${role.toLowerCase()}.png`;
}

/**
 * Hero art from the shared sprite registry (smooth SVG, 2:3 full body, feet
 * at bottom-centre). Falls back to the old PNG (pixelated) if the SVG 404s.
 */
export function HeroImage({
  role,
  className = "",
  style,
}: {
  role: RoleId;
  className?: string;
  style?: CSSProperties;
}) {
  const [failedRole, setFailedRole] = useState<RoleId | null>(null);
  const failed = failedRole === role;
  const imgRef = useRef<HTMLImageElement>(null);

  // A server-rendered <img> can finish failing before React hydrates and
  // attaches onError, so that error event is lost. Catch it on mount.
  useEffect(() => {
    const img = imgRef.current;
    if (img && !failed && img.complete && img.naturalWidth === 0) setFailedRole(role);
  }, [role, failed]);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={imgRef}
      src={failed ? legacySprite(role) : heroSpriteUrl(role)}
      alt={ROLES[role]?.name ?? role}
      draggable={false}
      onError={() => setFailedRole(role)}
      className={`select-none ${failed ? "pixelated" : ""} ${className}`}
      style={style}
    />
  );
}
