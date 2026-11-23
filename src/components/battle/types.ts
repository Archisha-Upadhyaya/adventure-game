export interface BattleLogEntry {
  text: string;
  type: "damage" | "heal" | "item" | "ability" | "boss" | "system";
  /** player_id of the source — null for boss/system */
  sourceId?: string | null;
  /** player_id of the target (for heals/damage received) */
  targetId?: string | null;
  amount?: number;
  timestamp: number;
}
