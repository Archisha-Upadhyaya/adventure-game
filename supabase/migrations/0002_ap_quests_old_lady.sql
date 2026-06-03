-- Replaces stamina with turn-refreshed Action Points and adds per-player quest state.
alter table players drop column if exists stamina;
alter table players add column if not exists ap integer not null default 0;
alter table players add column if not exists max_ap_bonus integer not null default 0;
alter table players add column if not exists base_damage_bonus integer not null default 0;
alter table players add column if not exists max_hp_bonus integer not null default 0;
alter table players add column if not exists boss_roll_bonus integer not null default 0;
alter table players add column if not exists inventory_slots_bonus integer not null default 0;
alter table players add column if not exists quest_states jsonb not null default '[]'::jsonb;
