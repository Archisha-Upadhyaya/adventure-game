import type { Player } from "@/types/game";
import { ACTION_COST, getRoleMaxAp } from "@/data/game-rules";
import { getPlayer, updatePlayer } from "./room-service";

export function getMaxAp(player: Pick<Player, "role" | "max_ap_bonus">): number {
  if (!player.role) return 0;
  return getRoleMaxAp(player.role, player.max_ap_bonus ?? 0);
}

export async function refreshTurnAp(playerId: string): Promise<{ ap: number; maxAp: number }> {
  const player = await getPlayer(playerId);
  if (!player || !player.role) return { ap: 0, maxAp: 0 };
  const maxAp = getMaxAp(player);
  await updatePlayer(playerId, { ap: maxAp });
  return { ap: maxAp, maxAp };
}

export async function spendAp(playerId: string, cost = ACTION_COST): Promise<{ ap: number; maxAp: number }> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error("Player not found");
  if (!player.role) throw new Error("Player has no role selected");
  if (player.hp <= 0) throw new Error("Player is dead");

  const maxAp = getMaxAp(player);
  if ((player.ap ?? 0) < cost) throw new Error(`Not enough AP — you have ${player.ap ?? 0}, need ${cost}`);

  const ap = Math.max(0, (player.ap ?? 0) - cost);
  await updatePlayer(playerId, { ap });
  return { ap, maxAp };
}

export async function drainAp(playerId: string): Promise<{ ap: number; maxAp: number }> {
  const player = await getPlayer(playerId);
  if (!player) return { ap: 0, maxAp: 0 };
  const maxAp = getMaxAp(player);
  await updatePlayer(playerId, { ap: 0 });
  return { ap: 0, maxAp };
}
