"use client";

import { useState } from "react";

/* ---------- Small inline SVG icons ---------- */

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-7 h-7 flex-shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

const icons = {
  goal: (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </Icon>
  ),
  dice: (
    <Icon>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <circle cx="9" cy="9" r="1" fill="currentColor" />
      <circle cx="15" cy="15" r="1" fill="currentColor" />
      <circle cx="15" cy="9" r="1" fill="currentColor" />
      <circle cx="9" cy="15" r="1" fill="currentColor" />
    </Icon>
  ),
  boot: (
    <Icon>
      <path d="M6 4v9l-1 3a2 2 0 0 0 2 3h10a2 2 0 0 0 2-2c0-3-3-3-5-5V4z" />
      <path d="M6 13h4" />
    </Icon>
  ),
  heart: (
    <Icon>
      <path d="M12 20s-7-4.5-9-9a4.5 4.5 0 0 1 9-2 4.5 4.5 0 0 1 9 2c-2 4.5-9 9-9 9z" />
    </Icon>
  ),
  bolt: (
    <Icon>
      <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
    </Icon>
  ),
  bag: (
    <Icon>
      <path d="M6 8h12l1 12H5z" />
      <path d="M9 8a3 3 0 0 1 6 0" />
    </Icon>
  ),
  skull: (
    <Icon>
      <path d="M5 11a7 7 0 1 1 14 0c0 3-1.5 4-1.5 5.5V19a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-2.5C5.5 15 5 14 5 11z" />
      <circle cx="9.5" cy="11" r="1.3" fill="currentColor" />
      <circle cx="14.5" cy="11" r="1.3" fill="currentColor" />
    </Icon>
  ),
  poison: (
    <Icon>
      <path d="M9 3h6v3l3 8a5 5 0 0 1-12 0l3-8z" />
      <path d="M9 13h6" />
    </Icon>
  ),
  chest: (
    <Icon>
      <rect x="4" y="9" width="16" height="11" rx="1" />
      <path d="M4 9a8 4 0 0 1 16 0" />
      <path d="M12 13v3" />
    </Icon>
  ),
  spark: (
    <Icon>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />
    </Icon>
  ),
};

/* ---------- Content ---------- */

interface Section {
  key: string;
  title: string;
  icon: React.ReactNode;
  body: React.ReactNode;
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-dotted border-[#8a5a1c]/30 py-1">
      <span className="text-[#4a3420]">{k}</span>
      <span className="text-right font-semibold text-[#2b1d10]">{v}</span>
    </div>
  );
}

const sections: Section[] = [
  {
    key: "objective",
    title: "Objective",
    icon: icons.goal,
    body: (
      <p>
        Explore the map, find hidden items, defeat the <b>Boss</b>, then discover and claim
        the <b>Final Treasure</b>. The game is only won once the treasure is collected.
      </p>
    ),
  },
  {
    key: "setup",
    title: "Setup & Starting Roll",
    icon: icons.dice,
    body: (
      <div className="space-y-1.5">
        <p>
          Every hero begins with <b>100 HP</b>. When you join, you
          <b> roll a die</b> — click the die to roll and your starting location is chosen by
          the result.
        </p>
        <p className="text-[#3d2a18] italic">
          The Boss player secretly hides items, picks the Boss & Treasure locations, and marks
          toxic regions.
        </p>
      </div>
    ),
  },
  {
    key: "movement",
    title: "Turns & Action Points",
    icon: icons.boot,
    body: (
      <div className="space-y-1.5">
        <Row k="Move to adjacent region" v="1 AP" />
        <Row k="Search / Investigate / Observe / Talk / Pray / Trade" v="1 AP" />
        <Row k="Role ability / Attack Boss" v="1 AP" />
        <p className="text-[#3d2a18] italic">
          AP refreshes at the start of each turn. Unused AP is lost when the turn ends.
          Most roles start with 3 AP; Rogues start with 5 AP.
        </p>
      </div>
    ),
  },
  {
    key: "healing",
    title: "Healing Locations",
    icon: icons.bolt,
    body: (
      <div className="space-y-1.5">
        <Row k="Camp / Outpost" v="HP recovery" />
        <Row k="Village" v="Talk / Trade" />
        <Row k="Temple / Shrine" v="Pray / Blessing / Search" />
        <p className="text-[#3d2a18] italic">
          Healing and region actions are deterministic. AI may narrate outcomes, but never decides
          rules, rewards, or completion.
        </p>
      </div>
    ),
  },
  {
    key: "hp",
    title: "HP — Health",
    icon: icons.heart,
    body: (
      <p>
        HP is lost only to <b>Boss combat</b> and <b>toxic regions</b>. HP is restored only by
        <b>Healer abilities</b> and specific items (Divine Amulet, Mystic Potion). If every hero
        reaches 0 HP, the party loses.
      </p>
    ),
  },
  {
    key: "items",
    title: "Items & Inventory",
    icon: icons.bag,
    body: (
      <p>
        Items are hidden by the Boss. Entering an item's region collects it automatically.
        Inventory holds a <b>maximum of 3 items</b> — a full pack cannot pick up more.
      </p>
    ),
  },
  {
    key: "toxic",
    title: "Toxic Regions",
    icon: icons.poison,
    body: (
      <p>
        Stepping into a toxic region applies its effect immediately: <b>lose HP</b>, <b>lose an
        item</b>, or <b>healing is blocked</b> while inside. Warriors take half toxic damage; the
        Titan Blade grants others +3 toxic defense; the Ancient Shield ignores one effect.
      </p>
    ),
  },
  {
    key: "boss",
    title: "Boss Combat (Dice)",
    icon: icons.skull,
    body: (
      <div className="space-y-1.5">
        <p>
          Combat is resolved by dice. Both the Hero and the Boss (rolled by the Game Master)
          roll a die. The <b>lower roll takes damage</b>:
        </p>
        <Row k="Hero rolls higher" v="Boss takes Diff + Base + Bonuses" />
        <Row k="Boss rolls higher" v="Hero loses HP = Difference" />
        <p className="text-[#3d2a18] italic">
          Warrior adds +1 to rolls; Arcane Staff grants one boss-reroll. The Boss stays hidden
          until encountered (or revealed by a Hunter).
        </p>
      </div>
    ),
  },
  {
    key: "treasure",
    title: "Final Treasure & Winning",
    icon: icons.chest,
    body: (
      <p>
        The Treasure cannot be taken while the Boss lives. Once the Boss is defeated, the
        Treasure location is revealed — travel there and claim it to <b>win</b>. Even after the
        Boss dies, its lair allows no healing and drains 1 HP per turn spent there.
      </p>
    ),
  },
  {
    key: "abilities",
    title: "Roles, Abilities & Items",
    icon: icons.spark,
    body: (
      <div className="space-y-2 text-sm">
        <div>
          <p className="font-display font-semibold text-[#7a1d16]">How to use abilities</p>
          <p className="text-[#3d2a18] italic">
            Open the <b>Abilities</b> panel and click an ability. Some are passive (Warrior
            toxic resistance, Rogue extra AP); active ones are one-use per game or have a
            cost.
          </p>
        </div>
        <ul className="space-y-1 text-[#2b1d10]">
          <li><b>Warrior</b> — +1 boss rolls, halves toxic damage.</li>
          <li><b>Mage</b> — Teleport to any region, rewind moves.</li>
          <li><b>Healer</b> — Full heal/revive once, transfer HP.</li>
          <li><b>Rogue</b> — 5 AP per turn, reveal one hidden item.</li>
          <li><b>Navigator</b> — Ask if a route is safe, reveal a nearby location.</li>
          <li><b>Hunter</b> — Attack Boss from adjacent tiles, Forest heals allies.</li>
        </ul>
        <div>
          <p className="font-display font-semibold text-[#7a1d16]">How to use items</p>
          <p className="text-[#3d2a18] italic">
            Click an item in your <b>Inventory</b> to use it. Consumables (Mystic Potion,
            Ancient Shield) are spent on use; others give passive role bonuses while carried.
          </p>
        </div>
      </div>
    ),
  },
];

export function Rulebook({ onClose }: { onClose: () => void }) {
  const [active, setActive] = useState(sections[0].key);
  const current = sections.find((s) => s.key === active) ?? sections[0];
  const idx = sections.findIndex((s) => s.key === current.key);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm animate-fade-up sm:p-6" style={{ animationDuration: "0.25s" }}>
      <div
        className="relative flex h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl"
        style={{
          background: "linear-gradient(180deg, #3a1d14, #22100b)",
          boxShadow: "0 0 0 1px #000, 0 0 0 3px #8a5a1c, 0 0 0 4px #f3d27a55, 0 40px 90px -20px rgba(0,0,0,0.95)",
        }}
      >
        {/* Header — tome cover band */}
        <div className="relative flex items-center justify-between px-5 py-3">
          <h2 className="flex items-center gap-3 font-display text-lg font-bold tracking-[0.12em] text-gilded sm:text-xl">
            <span className="text-gold">{icons.goal}</span>
            Tome of Rules
          </h2>
          <button
            onClick={onClose}
            className="medallion h-9 w-9"
            aria-label="Close rulebook"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Section tabs — ribbons down the spine (horizontal on phones) */}
          <nav className="flex shrink-0 gap-1 overflow-x-auto px-3 pb-2 sm:w-56 sm:flex-col sm:overflow-y-auto sm:px-0 sm:py-2 sm:pl-3">
            {sections.map((s) => {
              const on = active === s.key;
              return (
                <button
                  key={s.key}
                  onClick={() => setActive(s.key)}
                  className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-all sm:rounded-l-md sm:rounded-r-none ${
                    on
                      ? "bg-[#b39a6a] text-[#3d1a06] shadow-[0_0_0_1px_#8a5a1c] sm:translate-x-1"
                      : "text-parchment-dim hover:bg-white/5 hover:text-gold-bright"
                  }`}
                >
                  <span className={`[&_svg]:h-5 [&_svg]:w-5 ${on ? "text-[#7a1d16]" : "text-gold/70"}`}>{s.icon}</span>
                  <span className="whitespace-nowrap font-display text-[0.72rem] uppercase tracking-[0.08em] sm:whitespace-normal">{s.title}</span>
                </button>
              );
            })}
          </nav>

          {/* Page */}
          <div className="relative mx-3 mb-3 min-h-0 flex-1 overflow-hidden rounded-lg sm:mx-0 sm:mr-3 sm:mb-3 sm:mt-1">
            <div className="parchment absolute inset-0" />
            <div className="pointer-events-none absolute inset-2 rounded border border-[#8a5a1c]/35" />
            <div key={current.key} className="relative h-full overflow-y-auto px-6 py-6 sm:px-10 sm:py-8 animate-fade-up" style={{ animationDuration: "0.35s" }}>
              <p className="font-display text-[0.65rem] uppercase tracking-[0.3em] text-[#8a5a1c]">
                Chapter {["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][idx] ?? idx + 1}
              </p>
              <div className="mt-1 flex items-center gap-3 text-[#7a1d16]">
                {current.icon}
                <h3 className="font-display text-2xl font-bold text-[#3d2008] sm:text-3xl">{current.title}</h3>
              </div>
              <div className="my-4 flex items-center gap-2 text-[#8a5a1c]">
                <span className="h-px flex-1 bg-gradient-to-r from-[#8a5a1c]/70 to-transparent" />
                <span className="h-1.5 w-1.5 rotate-45 bg-[#8a5a1c]" />
                <span className="h-px flex-1 bg-gradient-to-l from-[#8a5a1c]/70 to-transparent" />
              </div>
              <div className="dropcap space-y-2 text-[17px] leading-relaxed text-[#2b1d10] [&_b]:text-[#7a1d16]">
                {current.body}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
