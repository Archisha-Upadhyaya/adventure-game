export const Role = {
  WARRIOR: "WARRIOR",
  MAGE: "MAGE",
  HEALER: "HEALER",
  ROGUE: "ROGUE",
  NAVIGATOR: "NAVIGATOR",
  HUNTER: "HUNTER",
} as const;

export type RoleId = (typeof Role)[keyof typeof Role];

export type ItemId =
  | "titan_blade"
  | "arcane_staff"
  | "divine_amulet"
  | "shadowfang"
  | "compass_of_light"
  | "hunters_bow"
  | "ancient_shield"
  | "mystic_potion";

export type RoomStatus = "waiting" | "role_selection" | "playing" | "finished";
export type RoomMode = "online" | "local";
export type GameResult = "WIN" | "LOSE" | null;

export const MAX_HP = 100;

export type QuestStatus = "offered" | "accepted" | "rejected" | "completed";
export type QuestType = "rescue" | "recovery" | "hunt" | "investigation";
export type QuestRewardType =
  | "max_ap"
  | "base_damage"
  | "max_hp"
  | "boss_roll"
  | "inventory_slot"
  | "reveal_boss_direction"
  | "reveal_treasure_direction"
  | "reveal_dangerous_region"
  | "random_item";
export type RegionActionId =
  | "search"
  | "investigate"
  | "observe"
  | "talk"
  | "pray"
  | "trade"
  | "hunt"
  | "scout"
  | "blessing"
  | "endure"
  | "search_ruins"
  | "follow_tracks"
  | "explore"
  | "gather_herbs"
  | "mine"
  | "search_lava_cave"
  | "forge"
  | "search_shore"
  | "fish";

export interface QuestReward {
  type: QuestRewardType;
  amount?: number;
  label: string;
}

export interface QuestTemplate {
  id: string;
  type: QuestType;
  title: string;
  giverText: string;
  hiddenObjective: string;
  clueText: string;
  finalText: string;
}

export interface QuestInstance {
  id: string;
  template_id: string;
  type: QuestType;
  title: string;
  giver_region_id: string;
  clue_region_id: string;
  final_region_id: string;
  reward: QuestReward;
  giver_text: string;
  hidden_objective: string;
  clue_text: string;
  final_text: string;
}

export interface PlayerQuestState {
  quest_id: string;
  status: QuestStatus;
  stage: 0 | 1 | 2 | 3;
  clue_received: boolean;
  reward_claimed: boolean;
}

export interface PlayerRewards {
  max_ap_bonus: number;
  base_damage_bonus: number;
  max_hp_bonus: number;
  boss_roll_bonus: number;
  inventory_slots_bonus: number;
  revealed_boss_direction: boolean;
  revealed_treasure_direction: boolean;
  revealed_dangerous_regions: string[];
}

export interface Point {
  x: number;
  y: number;
}

export interface Player {
  id: string;
  room_id: string;
  username: string;
  role: RoleId | null;
  hp: number;
  ap: number;
  max_ap_bonus: number;
  base_damage_bonus: number;
  max_hp_bonus: number;
  boss_roll_bonus: number;
  inventory_slots_bonus: number;
  quest_states: PlayerQuestState[];
  inventory: ItemId[];
  connected: boolean;
  socket_id: string | null;
  rejoin_token: string;
  region_id: string | null;
  current_region_id: string | null;
  is_host: boolean;
  created_at: string;
}

export interface Room {
  id: string;
  room_code: string;
  status: RoomStatus;
  intro: boolean;
  // "online": one player per device (default). "local": one device runs a hotseat
  // game controlling every player in the room, with a single rejoin token.
  mode: RoomMode;
  created_at: string;
}

export interface HiddenItem {
  item_id: ItemId;
  region_id: string;
  collected: boolean;
}

export interface ToxicRegion {
  region_id: string;
  effect: "hp_loss" | "item_loss" | "no_healing";
  value: number;
  damage: number;
  item_loss: boolean;
  no_healing: boolean;
}

export interface HealingRegion {
  region_id: string;
  bonus: number;
  healing: number;
}

export interface WorldEntity {
  id: string;
  room_id: string;
  /**
   * Boss region number, stored in the single integer `boss` column.
   * Boss HP / defeated state are tracked in the in-memory game-state store.
   */
  boss: number;
  /** Treasure region number, stored in the single integer `treasure` column. */
  treasure: number;
  /** Derived string form of `boss`, used throughout the game engine. */
  boss_region: string;
  /** Derived string form of `treasure`, used throughout the game engine. */
  treasure_region: string;
  hidden_items: HiddenItem[];
  toxic_regions: ToxicRegion[];
  healing_regions: HealingRegion[];
  quests: QuestInstance[];
  old_lady_region: string | null;
  old_lady_last_moved_round: number;
}

export interface RoomEvent {
  id: string;
  room_id: string;
  player_id: string | null;
  action_type: string;
  action: string;
  effect: string | null;
  created_at: string;
}

export interface Region {
  id: string;
  name: string;
  type: string;
  healing: number;
  damage: { hp: number; itemLoss: boolean };
  boundings: Point[];
}

export interface CombatResult {
  player_id: string;
  hero_roll: number;
  boss_roll: number;
  damage_to_boss: number;
  damage_to_player: number;
  boss_hp_remaining: number;
  player_hp_remaining: number;
  boss_defeated: boolean;
}

export interface BossCombatResult {
  hero_roll: number;
  boss_roll: number;
  raw_damage: number;
  /** Who took the damage this round — the loser of the dice roll. */
  damage_target: "boss" | "hero";
  final_damage: number;
  hero_modifiers: string[];
  boss_hp_remaining: number;
  player_hp_remaining: number;
  boss_defeated: boolean;
}

/** HP restored by entering a healing location (Camp/Village/Temple). */
export interface HealingEffectResult {
  healed: number;
  hp_after: number;
  narrative: string;
}

export interface ToxicEffectResult {
  damage: number;
  item_lost: string | null;
  no_healing: boolean;
  narrative: string;
}

export interface MovementResult {
  player_id: string;
  from_region: string;
  to_region: string;
  /** AP spent on the move. */
  ap_cost: number;
  ap_after: number;
  /** HP after the move (only changed by toxic regions or Mage teleport cost). */
  hp_after: number;
  /** Mage teleport HP cost, if this move was a teleport. */
  teleport_hp_cost: number;
  toxic_effect: ToxicEffectResult | null;
  healing_effect: HealingEffectResult | null;
  item_found: string | null;
  boss_discovered: boolean;
  events: RoomEvent[];
}

export interface GameStateSnapshot {
  room: Room;
  players: Player[];
  events: RoomEvent[];
  boss_region: string | null;
  treasure_region: string | null;
  old_lady_region: string | null;
  quests: QuestInstance[];
}

// Socket event types
export interface ServerToClientEvents {
  "game:state": (state: GameStateSnapshot) => void;
  /** Sent to the joining socket so the client knows which player record is theirs. */
  "game:you": (data: { player: Player }) => void;
  "game:event": (event: RoomEvent) => void;
  "game:player-joined": (data: { player: Player }) => void;
  "game:player-left": (data: { player_id: string }) => void;
  "game:role-selected": (data: { player_id: string; role: RoleId }) => void;
  "game:player-moved": (result: MovementResult) => void;
  "game:combat-result": (result: BossCombatResult) => void;
  "game:item-found": (data: { player_id: string; item_id: ItemId }) => void;
  "game:item-lost": (data: { player_id: string; item_id: ItemId }) => void;
  "game:hp-updated": (data: { player_id: string; hp: number }) => void;
  "game:ap-updated": (data: { player_id: string; ap: number; max_ap: number }) => void;
  "game:quest-offered": (data: { player_id: string; quest: QuestInstance; reward: QuestReward }) => void;
  "game:quest-updated": (data: { player_id: string; state: PlayerQuestState; message: string }) => void;
  "game:region-action": (data: { player_id: string; action: RegionActionId; message: string }) => void;
  "game:old-lady": (data: { player_id: string; message: string }) => void;
  "game:need-roll": () => void;
  "game:start-roll-result": (data: {
    player_id: string;
    roll: number;
    region_id: string;
    region_name: string;
  }) => void;
  "game:boss-discovered": (data: { region_id: string }) => void;
  "game:treasure-found": (data: { player_id: string }) => void;
  "game:treasure-revealed": (data: { region_id: string }) => void;
  "game:over": (data: { winner: GameResult }) => void;
  "game:error": (data: { message: string }) => void;
  "game:started": () => void;
  "game:boss-defeated": () => void;
  "ability-used": (data: any) => void;
  "item-used": (data: any) => void;
  "boss-battle-started": (data: { player_id: string }) => void;
  "boss-battle-result": (result: BossCombatResult) => void;
  "rejoin-token": (data: { rejoin_token: string }) => void;
  "game:narrative": (data: { text: string }) => void;
  "game:intro": (data: { text: string }) => void;
  "game:turn": (data: { player_id: string }) => void;
  "game:rejoin-failed": () => void;
}

export interface ClientToServerEvents {
  "room:join": (roomCode: string, username: string) => void;
  "room:select-role": (role: RoleId) => void;
  "room:start-game": () => void;
  "game:move": (targetRegionId: string) => void;
  "game:attack": () => void;
  "game:use-item": (itemId: ItemId) => void;
  "game:use-ability": (abilityName: string) => void;
  "game:rejoin": (rejoinToken: string) => void;
  "game:surrender": () => void;
  "roll-start": () => void;
  "join-room": (data: { room_code: string; username: string; rejoin_token?: string }) => void;
  "select-role": (data: { role: RoleId }) => void;
  "player-move": (data: { target_region_id: string }) => void;
  "boss-attack": () => void;
  "game:end-turn": () => void;
  "quest:accept": (data: { quest_id: string }) => void;
  "quest:reject": (data: { quest_id: string }) => void;
  "region:action": (data: { action: RegionActionId }) => void;
  "old-lady:speak": () => void;
  "use-ability": (data: { ability: string; target_player_id?: string; choice?: string }) => void;
  "use-item": (data: { item_id: string; choice?: string }) => void;
}
