/**
 * Window CustomEvent bridge between useGameSocket and <DialogueHost/>.
 *
 * The socket hook dispatches a cancelable event; if a mounted DialogueHost
 * turns it into a dialogue scene it calls preventDefault(), and
 * `dispatchDialogue` returns true so the hook can skip its fallback toast.
 * With no host mounted, nothing handles it and the toast still shows.
 */

export const DIALOGUE_EVENT = "schattenreich:dialogue";

export type DialogueEventDetail =
  | { kind: "region-action"; player_id: string; message: string }
  | { kind: "old-lady"; player_id?: string; message: string };

/** Returns true when a DialogueHost handled the event (so callers can skip the toast). */
export function dispatchDialogue(detail: DialogueEventDetail): boolean {
  if (typeof window === "undefined") return false;
  try {
    const evt = new CustomEvent<DialogueEventDetail>(DIALOGUE_EVENT, { detail, cancelable: true });
    return !window.dispatchEvent(evt);
  } catch {
    return false;
  }
}
