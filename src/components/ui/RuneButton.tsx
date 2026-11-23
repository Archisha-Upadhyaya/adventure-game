import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import { IconGlyph, type GlyphName } from "./IconGlyph";

type Tone = "gold" | "ghost" | "blood" | "arcane" | "verdant" | "frost" | "ember";

const TONES: Record<Exclude<Tone, "gold" | "ghost">, { c: string; text: string }> = {
  blood: { c: "#c0262d", text: "#ffb4b4" },
  arcane: { c: "#9b6cff", text: "#ddd0ff" },
  verdant: { c: "#5ee08a", text: "#c8f7d8" },
  frost: { c: "#7dd3fc", text: "#d6f1ff" },
  ember: { c: "#f0642d", text: "#ffd0b8" },
};

/**
 * Themed action button. `gold` = primary (`.btn-rune`), `ghost` = secondary,
 * the other tones are tinted glass buttons with a rune glyph and optional AP cost gem.
 */
export function RuneButton({
  tone = "ghost",
  icon,
  cost,
  children,
  className = "",
  size = "md",
  ...rest
}: {
  tone?: Tone;
  icon?: GlyphName;
  /** AP cost shown as a small frost gem badge. */
  cost?: number;
  children?: ReactNode;
  size?: "sm" | "md" | "lg";
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const pad = { sm: "px-3 py-1.5 text-[0.72rem]", md: "px-4 py-2.5 text-[0.8rem]", lg: "px-6 py-3.5 text-sm" }[size];
  const content = (
    <>
      {icon && <IconGlyph name={icon} className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} />}
      <span className="min-w-0 truncate">{children}</span>
      {cost !== undefined && <CostGem cost={cost} />}
    </>
  );

  if (tone === "gold") {
    return (
      <button type="button" className={`btn-rune ${pad} font-semibold ${className}`} {...rest}>
        {content}
      </button>
    );
  }
  if (tone === "ghost") {
    return (
      <button type="button" className={`btn-ghost font-display uppercase tracking-[0.1em] ${pad} ${className}`} {...rest}>
        {content}
      </button>
    );
  }
  const t = TONES[tone];
  return (
    <button
      type="button"
      className={`rune-tinted group relative inline-flex items-center justify-center gap-2 rounded-[10px] border font-display uppercase tracking-[0.1em] transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${pad} ${className}`}
      style={
        {
          color: t.text,
          borderColor: `${t.c}66`,
          background: `linear-gradient(180deg, ${t.c}2e, ${t.c}12 60%, rgba(10,8,16,0.7))`,
          boxShadow: `inset 0 1px 0 ${t.c}40, 0 4px 14px -6px ${t.c}`,
          "--tone": t.c,
        } as CSSProperties
      }
      {...rest}
    >
      {content}
    </button>
  );
}

export function CostGem({ cost }: { cost: number }) {
  return (
    <span
      className="ml-auto inline-flex shrink-0 items-center gap-0.5 rounded-full border border-frost/40 bg-[#0b1626]/80 px-1.5 py-[1px] font-display text-[0.62rem] tracking-normal text-frost normal-case"
      title={`${cost} AP`}
    >
      <IconGlyph name="bolt" className="h-2.5 w-2.5" strokeWidth={2.2} />
      {cost}
    </span>
  );
}
