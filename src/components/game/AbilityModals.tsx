"use client";

import regionsData from "@/data/regions.json";
import { Region } from "@/utils/map-drawing";
import { OrnateModal } from "@/components/ui/OrnatePanel";
import { RuneButton } from "@/components/ui/RuneButton";
import { IconGlyph, BIOME_GLYPH } from "@/components/ui/IconGlyph";

function RegionGrid({ onPick }: { onPick: (r: Region) => void }) {
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
      {regions.map((r) => {
        const b = BIOME_GLYPH[r.type];
        return (
          <button
            key={r.id}
            onClick={() => onPick(r)}
            className="group flex items-center gap-2 rounded-lg border border-gold/15 bg-black/40 px-2.5 py-2 text-left text-sm text-parchment transition-all hover:border-gold/50 hover:bg-gold/5 hover:text-gold-bright"
          >
            <IconGlyph name={b?.glyph ?? "pin"} className="h-4 w-4 opacity-80" style={{ color: b?.color ?? "#d4a24c" }} />
            <span className="truncate">{r.name}</span>
          </button>
        );
      })}
    </div>
  );
}

const regions = regionsData.regions as Region[];

interface SurveyModalProps {
  emit: (event: any, ...args: any[]) => void;
  onClose: () => void;
}

export function SurveyModal({ emit, onClose }: SurveyModalProps) {
  return (
    <OrnateModal
      title="Survey a Region"
      subtitle="Pick any region to learn its effect (uses your turn, no movement):"
      icon="compass"
      tone="arcane"
      onClose={onClose}
      className="max-w-lg"
    >
      <div className="pt-1">
        <RegionGrid
          onPick={(r) => {
            emit("use-ability" as any, { ability: "survey-region", choice: r.id });
            onClose();
          }}
        />
      </div>
      <button onClick={onClose} className="btn-ghost mt-4 w-full py-2 font-display text-xs uppercase tracking-[0.14em]">
        Cancel
      </button>
    </OrnateModal>
  );
}

interface DivineModalProps {
  divineState: { step: "choose" } | { step: "guess"; kind: "boss" | "treasure"; hint: string };
  emit: (event: any, ...args: any[]) => void;
  onClose: () => void;
}

export function DivineModal({ divineState, emit, onClose }: DivineModalProps) {
  return (
    <OrnateModal title="Divine" icon="sparkle" tone="arcane" onClose={onClose} className="max-w-lg">
      {divineState.step === "choose" ? (
        <div className="pt-1">
          <p className="mb-4 text-center text-parchment-dim">What do you seek? You&apos;ll get a hint, then one guess (twice per game).</p>
          <div className="space-y-2.5">
            <RuneButton tone="blood" icon="skull" size="lg" className="w-full" onClick={() => emit("use-ability" as any, { ability: "divine-hint", choice: "boss" })}>
              Boss location
            </RuneButton>
            <RuneButton tone="ember" icon="crown" size="lg" className="w-full" onClick={() => emit("use-ability" as any, { ability: "divine-hint", choice: "treasure" })}>
              Treasure location
            </RuneButton>
          </div>
        </div>
      ) : (
        <div className="pt-1">
          <p className="mb-3 rounded-lg border border-arcane/30 bg-arcane/5 px-4 py-3 text-center italic text-[#d8ccf5]">
            {divineState.hint}
          </p>
          <p className="mb-3 text-center text-parchment-dim">Now guess the {divineState.kind}&apos;s region:</p>
          <RegionGrid
            onPick={(r) => {
              emit("use-ability" as any, { ability: "divine-guess", choice: `${divineState.kind}:${r.id}` });
              onClose();
            }}
          />
        </div>
      )}
      <button onClick={onClose} className="btn-ghost mt-4 w-full py-2 font-display text-xs uppercase tracking-[0.14em]">
        Cancel
      </button>
    </OrnateModal>
  );
}

interface MysticPotionModalProps {
  onChoose: (choice: "heal" | "damage") => void;
  onClose: () => void;
}

export function MysticPotionModal({ onChoose, onClose }: MysticPotionModalProps) {
  return (
    <OrnateModal title="Mystic Potion" subtitle="Choose your effect:" icon="potion" tone="arcane" onClose={onClose} className="max-w-sm">
      <div className="space-y-3 pt-1">
        <RuneButton tone="verdant" icon="heart" size="lg" className="w-full" onClick={() => onChoose("heal")}>
          Heal 25 HP
        </RuneButton>
        <RuneButton tone="blood" icon="sword" size="lg" className="w-full" onClick={() => onChoose("damage")}>
          +3 Next Boss Damage
        </RuneButton>
        <button onClick={onClose} className="w-full py-2 font-display text-xs uppercase tracking-[0.14em] text-parchment-dim transition-colors hover:text-gold-bright">
          Cancel
        </button>
      </div>
    </OrnateModal>
  );
}
