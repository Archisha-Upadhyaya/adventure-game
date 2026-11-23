"use client";

import { IconGlyph } from "@/components/ui/IconGlyph";

interface JournalEntry {
  icon: string;
  text: string;
  color: string;
  narration?: string;
}

/** Last few travel-log entries as a small journal, with a button to open the full chronicle. */
export function TravelJournal({ entries, onOpen }: { entries: JournalEntry[]; onOpen: () => void }) {
  const recent = entries.slice(-3).reverse();
  return (
    <section className="relative overflow-hidden rounded-xl border border-[#8a5a1c]/40 bg-[linear-gradient(180deg,rgba(24,17,10,0.95),rgba(8,6,4,0.97))] p-3.5">
      <header className="mb-2 flex items-center gap-2">
        <IconGlyph name="quill" className="h-3.5 w-3.5 text-gold/80" />
        <h3 className="font-display text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-gold/90">Journal</h3>
        <span className="h-px flex-1 bg-gradient-to-r from-[#8a5a1c]/50 to-transparent" />
      </header>
      <ol className="space-y-1.5">
        {recent.map((e, i) => (
          <li key={entries.length - i} className="flex gap-2 text-[0.85rem] leading-snug" style={{ opacity: 1 - i * 0.22 }}>
            <span className="w-4 shrink-0 text-center text-xs">{e.icon}</span>
            <span className="text-parchment/90">{e.text}</span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={onOpen}
        className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-md border border-[#8a5a1c]/40 py-1.5 font-display text-[0.65rem] uppercase tracking-[0.14em] text-gold/90 transition-colors hover:border-gold/60 hover:text-gold-bright"
      >
        <IconGlyph name="book" className="h-3.5 w-3.5" />
        Travel Chronicle ({entries.length})
      </button>
    </section>
  );
}

/** Full travel chronicle — an aged journal page on a dark desk. */
export function TravelChronicleModal({ entries, onClose }: { entries: JournalEntry[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="relative flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-lg animate-fade-up"
        style={{
          boxShadow: "0 0 0 1px #000, 0 0 0 3px #5c3a10, 0 0 0 4px rgba(212,162,76,0.3), 0 40px 80px -20px rgba(0,0,0,0.95)",
          animationDuration: "0.3s",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="parchment absolute inset-0" />
        <div className="pointer-events-none absolute inset-2 rounded border border-[#5c3a10]/40" />
        <div className="relative z-10 flex min-h-0 flex-1 flex-col p-6 sm:p-8">
          <div className="mb-1 flex items-center justify-between">
            <p className="font-display text-[0.6rem] uppercase tracking-[0.3em] text-[#5c3a10]">The deeds of the party</p>
            <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-[#5c3a10] transition-colors hover:bg-black/10" aria-label="Close">
              <IconGlyph name="close" className="h-4 w-4" />
            </button>
          </div>
          <h3 className="font-display text-2xl font-bold text-[#3d1a06]">Travel Chronicle</h3>
          <div className="my-3 flex items-center gap-2">
            <span className="h-px flex-1 bg-gradient-to-r from-[#5c3a10]/70 to-transparent" />
            <span className="h-1.5 w-1.5 rotate-45 bg-[#5c3a10]" />
            <span className="h-px flex-1 bg-gradient-to-l from-[#5c3a10]/70 to-transparent" />
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-2" style={{ scrollbarColor: "#5c3a10 transparent" }}>
            {entries.map((entry, i) => (
              <div key={i} className="border-b border-[#5c3a10]/25 pb-3 last:border-0">
                {entry.narration ? (
                  <>
                    <p className={`text-[1.02rem] leading-relaxed text-[#22160b] ${i === 0 ? "dropcap-letter" : ""}`}>{entry.narration}</p>
                    <p className="mt-1 text-sm italic text-[#4a3420]">
                      {entry.icon} {entry.text}
                    </p>
                  </>
                ) : (
                  <p className="text-[1.02rem] text-[#22160b]">
                    {entry.icon} {entry.text}
                  </p>
                )}
              </div>
            ))}
            {entries.length === 0 && (
              <p className="italic text-[#4a3420]">The pages are blank... your story has yet to begin.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
