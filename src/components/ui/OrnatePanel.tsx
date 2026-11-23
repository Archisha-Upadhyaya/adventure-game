import type { CSSProperties, ReactNode } from "react";
import { IconGlyph, type GlyphName } from "./IconGlyph";

/**
 * Dark-glass panel with gold filigree corners (wraps the `.panel-ornate` class)
 * and an optional gilded header row.
 */
export function OrnatePanel({
  title,
  icon,
  right,
  children,
  className = "",
  bodyClassName = "",
  accent,
  style,
}: {
  title?: ReactNode;
  icon?: GlyphName;
  /** Extra content aligned to the right of the header (badges, buttons). */
  right?: ReactNode;
  children?: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Optional accent colour for a soft top glow. */
  accent?: string;
  style?: CSSProperties;
}) {
  return (
    <section
      className={`panel-ornate ${className}`}
      style={{
        ...(accent ? { boxShadow: `inset 0 1px 0 ${accent}33, 0 0 30px -14px ${accent}, 0 18px 50px -12px rgba(0,0,0,0.85)` } : null),
        ...style,
      }}
    >
      {title && (
        <header className="flex items-center gap-2 px-4 pt-3 pb-2">
          {icon && <IconGlyph name={icon} className="h-4 w-4 text-gold" />}
          <h3 className="font-display text-[0.78rem] font-semibold uppercase tracking-[0.16em] text-gold-bright">{title}</h3>
          {right && <div className="ml-auto flex items-center gap-2">{right}</div>}
        </header>
      )}
      {title && <div className="rune-divider mx-4" />}
      <div className={title ? `px-4 pb-4 pt-3 ${bodyClassName}` : bodyClassName}>{children}</div>
    </section>
  );
}

/** Full-screen modal backdrop + centred ornate panel with a gilded title. */
export function OrnateModal({
  title,
  subtitle,
  icon,
  children,
  onClose,
  className = "max-w-md",
  tone = "gold",
  zClass = "z-50",
  closeOnBackdrop = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: GlyphName;
  children: ReactNode;
  onClose?: () => void;
  className?: string;
  tone?: "gold" | "blood" | "arcane" | "verdant";
  zClass?: string;
  /** Clicking the dimmed backdrop calls onClose (off by default). */
  closeOnBackdrop?: boolean;
}) {
  const toneColor = { gold: "#d4a24c", blood: "#c0262d", arcane: "#9b6cff", verdant: "#5ee08a" }[tone];
  return (
    <div
      className={`fixed inset-0 ${zClass} flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fade-up`}
      style={{ animationDuration: "0.25s" }}
      onClick={closeOnBackdrop ? onClose : undefined}
    >
      <div
        className={`panel-ornate relative flex max-h-[85vh] w-full flex-col overflow-hidden ${className}`}
        style={{ boxShadow: `0 0 0 1px rgba(0,0,0,0.6), 0 0 60px -20px ${toneColor}, 0 30px 80px -20px rgba(0,0,0,0.95)` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-24 opacity-60"
          style={{ background: `radial-gradient(60% 100% at 50% 0%, ${toneColor}40, transparent 70%)` }}
        />
        <header className="relative px-6 pt-5 pb-3 text-center">
          {icon && (
            <div
              className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full border"
              style={{ borderColor: `${toneColor}aa`, color: toneColor, background: `radial-gradient(circle, ${toneColor}26, transparent 70%)` }}
            >
              <IconGlyph name={icon} className="h-5 w-5" />
            </div>
          )}
          <h2 className="font-display text-2xl font-bold text-gilded">{title}</h2>
          {subtitle && <p className="mt-1 text-sm italic text-parchment-dim">{subtitle}</p>}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-parchment-dim transition-colors hover:bg-white/5 hover:text-gold-bright"
              aria-label="Close"
            >
              <IconGlyph name="close" className="h-4 w-4" />
            </button>
          )}
          <div className="rune-divider mt-3" />
        </header>
        <div className="relative min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
      </div>
    </div>
  );
}
