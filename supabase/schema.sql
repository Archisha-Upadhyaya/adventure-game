-- Schattenreich — database schema (Supabase / Postgres)
-- Run this to (re)create the tables. Dropping first wipes all game data.

drop table if exists game_state cascade;
drop table if exists world_entities cascade;
drop table if exists players cascade;
drop table if exists rooms cascade;

create table rooms (
  id          uuid primary key default gen_random_uuid(),
  room_code   text not null unique,
  status      text not null default 'waiting',  -- waiting | role_selection | playing | finished
  intro       boolean not null default true,
  mode        text not null default 'online',   -- online | local (hotseat: one device runs every player)
  created_at  timestamptz not null default now()
);

create table players (
  id            uuid primary key default gen_random_uuid(),
  room_id       uuid not null references rooms(id) on delete cascade,
  username      text not null,
  role          text,
  hp            integer not null default 100,
  ap            integer not null default 0,
  max_ap_bonus  integer not null default 0,
  base_damage_bonus integer not null default 0,
  max_hp_bonus  integer not null default 0,
  boss_roll_bonus integer not null default 0,
  inventory_slots_bonus integer not null default 0,
  quest_states  jsonb not null default '[]'::jsonb,
  inventory     jsonb not null default '[]'::jsonb,
  connected     boolean not null default true,
  socket_id     text,
  rejoin_token  text,
  region_id     text,
  is_host       boolean not null default false,
  created_at    timestamptz not null default now()
);

-- One row per room. The boss/treasure location is stored as a single integer
-- region number each. Boss HP / defeated / treasure-found state is tracked in
-- server memory, not here. Boss name, lore, quests, and Old Lady metadata live
-- inside healing_regions._meta.
create table world_entities (
  id              uuid primary key default gen_random_uuid(),
  room_id         uuid not null references rooms(id) on delete cascade,
  boss            integer not null,
  treasure        integer not null,
  hidden_items    jsonb not null default '[]'::jsonb,
  toxic_regions   jsonb not null default '[]'::jsonb,
  healing_regions jsonb not null default '{}'::jsonb
);

create table game_state (
  room_id    uuid primary key references rooms(id) on delete cascade,
  last_move  text
);

create index players_room_id_idx on players(room_id);
create index players_rejoin_token_idx on players(rejoin_token);
create index world_entities_room_id_idx on world_entities(room_id);
