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
    <div className="flex justify-between gap-4 py-0.5">
      <span className="text-zinc-400">{k}</span>
      <span className="text-zinc-200 text-right">{v}</span>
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
          Every hero begins with <b>100 HP</b> and <b>100 Stamina</b>. When you join, you
          <b> roll a die</b> — click the die to roll and your starting location is chosen by
          the result.
        </p>
        <p className="text-zinc-400">
          The Boss player secretly hides items, picks the Boss & Treasure locations, and marks
          toxic regions.
        </p>
      </div>
    ),
  },
  {
    key: "movement",
    title: "Movement & Stamina",
    icon: icons.boot,
    body: (
      <div className="space-y-1.5">
        <Row k="Move to adjacent region" v="-5 Stamina" />
        <Row k="Rogue movement" v="-3 Stamina" />
        <Row k="Rest (stay in place)" v="+10 Stamina" />
        <p className="text-zinc-400">
          Movement spends <b>Stamina</b>, never HP. You may move as many times as your stamina
          allows. Resting restores stamina but never HP.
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
        <Row k="Camp / Outpost" v="+15 Stamina" />
        <Row k="Village" v="+20 Stamina" />
        <Row k="Temple / Shrine" v="+25 Stamina" />
        <p className="text-zinc-400">
          Healing locations restore <b>Stamina</b>. They do not restore HP unless a role or item
          specifically allows it.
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
        <p className="text-zinc-400">
          Warrior adds +1 to rolls; Mage / Arcane Staff may reroll once. The Boss stays hidden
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
          <p className="text-amber-300 font-semibold">How to use abilities</p>
          <p className="text-zinc-400">
            Open the <b>Abilities</b> panel and click an ability. Some are passive (Warrior
            toxic resistance, Rogue cheap movement); active ones are one-use per game or have a
            cost.
          </p>
        </div>
        <ul className="space-y-1 text-zinc-300">
          <li><b>Warrior</b> — +1 boss rolls, halves toxic damage.</li>
          <li><b>Mage</b> — Activate Teleport to move any distance for a flat stamina toll that climbs 5/10/15… per teleport used; can rewind the last move.</li>
          <li><b>Healer</b> — Full heal/revive once, transfer HP, +temple stamina.</li>
          <li><b>Rogue</b> — Cheap movement, reveal one hidden item.</li>
          <li><b>Navigator</b> — Ask if a route is safe, reveal a nearby location.</li>
          <li><b>Hunter</b> — Attack Boss from adjacent tiles, Forest heals allies.</li>
        </ul>
        <div>
          <p className="text-amber-300 font-semibold">How to use items</p>
          <p className="text-zinc-400">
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

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-3xl h-[80vh] flex flex-col bg-zinc-900/95 border border-zinc-700 rounded-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-800 bg-zinc-950/60">
          <h2 className="text-xl font-bold text-amber-400 tracking-wide flex items-center gap-2">
            <span className="text-amber-400">{icons.goal}</span>
            Schattenreich — Rulebook
          </h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          {/* Nav */}
          <nav className="w-44 sm:w-52 border-r border-zinc-800 overflow-y-auto py-2 bg-zinc-950/30">
            {sections.map((s) => (
              <button
                key={s.key}
                onClick={() => setActive(s.key)}
                className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm transition-colors ${
                  active === s.key
                    ? "bg-amber-500/15 text-amber-300 border-l-2 border-amber-400"
                    : "text-zinc-400 hover:bg-zinc-800/50 border-l-2 border-transparent"
                }`}
              >
                <span className={active === s.key ? "text-amber-400" : "text-zinc-500"}>
                  {s.icon}
                </span>
                <span className="truncate">{s.title}</span>
              </button>
            ))}
          </nav>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className="flex items-center gap-3 mb-4 text-amber-400">
              {current.icon}
              <h3 className="text-2xl font-bold text-zinc-100">{current.title}</h3>
            </div>
            <div className="text-zinc-200 leading-relaxed text-[15px] space-y-2">
              {current.body}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
