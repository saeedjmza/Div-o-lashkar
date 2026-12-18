-- ============================================================================
-- دیو و لشکر (Div-o-Lashkar) — Online Turn-Based Schema, RLS & Secure RPCs
-- Execute this script in the Supabase SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

create table if not exists public.players (
  id uuid primary key,
  username text not null,
  rating int not null default 1000 check (rating >= 100),
  wins int not null default 0 check (wins >= 0),
  losses int not null default 0 check (losses >= 0),
  puzzles_solved int not null default 0 check (puzzles_solved >= 0 and puzzles_solved <= 50),
  created_at timestamptz not null default now()
);

-- Case-insensitive unique username index
create unique index if not exists players_username_lower_uidx
  on public.players (lower(btrim(username)));

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  player_div uuid null references public.players(id) on delete set null,
  player_lashkar uuid null references public.players(id) on delete set null,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  turn text not null default 'lashkar' check (turn in ('div', 'lashkar')),
  board_state jsonb not null,
  move_count int not null default 0 check (move_count >= 0),
  winner_id uuid null references public.players(id) on delete set null,
  rating_applied boolean not null default false,
  rating_delta jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists matches_waiting_idx
  on public.matches (status, updated_at)
  where status = 'waiting';

create index if not exists matches_players_idx
  on public.matches (player_div, player_lashkar, status);

-- Enable full replica identity and Supabase Realtime for live turn sync
alter table public.matches replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.matches;
exception
  when duplicate_object then null;
  when undefined_object then null;
end
$$;

-- ----------------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

alter table public.players enable row level security;
alter table public.matches enable row level security;

-- Clean existing policies on re-run
drop policy if exists "players_public_read" on public.players;
drop policy if exists "players_guest_insert" on public.players;
drop policy if exists "matches_public_read" on public.matches;
drop policy if exists "matches_create_waiting" on public.matches;
drop policy if exists "matches_join_or_turn_update" on public.matches;
drop policy if exists "matches_cancel_waiting_delete" on public.matches;

-- Players: public SELECT for leaderboard & opponent lookup
create policy "players_public_read"
  on public.players
  for select
  to anon, authenticated
  using (true);

-- Players: INSERT allowed only with safe default rating/wins/losses
create policy "players_guest_insert"
  on public.players
  for insert
  to anon, authenticated
  with check (
    rating = 1000
    and wins = 0
    and losses = 0
    and puzzles_solved >= 0
    and char_length(btrim(username)) between 2 and 24
  );

-- Direct UPDATE and DELETE on players are intentionally blocked (no permissive policies).
-- All rating, wins, losses, and profile updates go exclusively through SECURITY DEFINER RPCs.

-- Matches: SELECT allowed so players & Realtime listeners can sync active match state
create policy "matches_public_read"
  on public.matches
  for select
  to anon, authenticated
  using (true);

-- Matches: allow creating a waiting room with exactly one side occupied
create policy "matches_create_waiting"
  on public.matches
  for insert
  to anon, authenticated
  with check (
    status = 'waiting'
    and winner_id is null
    and rating_applied = false
    and move_count = 0
    and (
      (player_div is not null and player_lashkar is null)
      or (player_lashkar is not null and player_div is null)
    )
  );

-- Matches: allow joining an open waiting room or updating turn state, while winners & Elo are finalized only via SECURITY DEFINER RPCs
create policy "matches_join_or_turn_update"
  on public.matches
  for update
  to anon, authenticated
  using (
    (status = 'waiting' and (player_div is null or player_lashkar is null))
    or status = 'playing'
  )
  with check (
    status in ('waiting', 'playing')
    and winner_id is null
    and rating_applied = false
  );

-- Matches: allow cancelling an unfilled waiting room
create policy "matches_cancel_waiting_delete"
  on public.matches
  for delete
  to anon, authenticated
  using (
    status = 'waiting'
    and (player_div is null or player_lashkar is null)
  );

-- ----------------------------------------------------------------------------
-- 3. SECURE SERVER-SIDE RPCs (SECURITY DEFINER)
-- ----------------------------------------------------------------------------

-- Sync or register guest player profile safely without allowing client rating tampering
create or replace function public.sync_player_profile(
  p_player_id uuid,
  p_username text,
  p_puzzles_solved int default 0
)
returns public.players
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_username text;
  v_puzzles int;
  v_player public.players;
begin
  if p_player_id is null then
    raise exception 'INVALID_PLAYER_ID';
  end if;

  v_clean_username := regexp_replace(btrim(coalesce(p_username, '')), '\s+', ' ', 'g');
  if char_length(v_clean_username) < 2 or char_length(v_clean_username) > 24 then
    raise exception 'INVALID_USERNAME';
  end if;

  v_puzzles := greatest(0, least(50, coalesce(p_puzzles_solved, 0)));

  -- Enforce case-insensitive uniqueness
  if exists (
    select 1
    from public.players
    where lower(btrim(username)) = lower(v_clean_username)
      and id <> p_player_id
  ) then
    raise exception using errcode = '23505', message = 'DUPLICATE_USERNAME';
  end if;

  insert into public.players (id, username, rating, wins, losses, puzzles_solved)
  values (p_player_id, v_clean_username, 1000, 0, 0, v_puzzles)
  on conflict (id) do update
    set username = v_clean_username,
        puzzles_solved = greatest(public.players.puzzles_solved, v_puzzles)
  returning * into v_player;

  return v_player;
end;
$$;

-- Atomically find an open waiting match from another player or create a new waiting room
create or replace function public.find_or_create_match(
  p_player_id uuid,
  p_initial_board jsonb
)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches;
  v_creator_is_div boolean;
begin
  if p_player_id is null then
    raise exception 'INVALID_PLAYER_ID';
  end if;

  -- Ensure caller has a player record
  if not exists (select 1 from public.players where id = p_player_id) then
    insert into public.players (id, username, rating, wins, losses, puzzles_solved)
    values (p_player_id, 'مهمان_' || left(p_player_id::text, 4), 1000, 0, 0, 0)
    on conflict (id) do nothing;
  end if;

  -- Remove stale waiting rooms older than 10 minutes
  delete from public.matches
  where status = 'waiting'
    and updated_at < now() - interval '10 minutes';

  -- If this player already has a fresh waiting room, return it
  select *
  into v_match
  from public.matches
  where status = 'waiting'
    and (player_div = p_player_id or player_lashkar = p_player_id)
  order by updated_at desc
  limit 1
  for update;

  if found then
    return v_match;
  end if;

  -- Atomically lock the oldest open waiting room created by a different player
  select *
  into v_match
  from public.matches
  where status = 'waiting'
    and coalesce(player_div, '00000000-0000-0000-0000-000000000000'::uuid) <> p_player_id
    and coalesce(player_lashkar, '00000000-0000-0000-0000-000000000000'::uuid) <> p_player_id
    and (player_div is null or player_lashkar is null)
  order by updated_at asc
  limit 1
  for update skip locked;

  if found then
    if v_match.player_div is null then
      update public.matches
      set player_div = p_player_id,
          status = 'playing',
          turn = 'lashkar',
          updated_at = now()
      where id = v_match.id
      returning * into v_match;
    else
      update public.matches
      set player_lashkar = p_player_id,
          status = 'playing',
          turn = 'lashkar',
          updated_at = now()
      where id = v_match.id
      returning * into v_match;
    end if;

    return v_match;
  end if;

  -- Otherwise create a new waiting room with randomized role (Div or Lashkar)
  v_creator_is_div := (random() < 0.5);

  insert into public.matches (
    player_div,
    player_lashkar,
    status,
    turn,
    board_state,
    move_count,
    winner_id,
    rating_applied,
    rating_delta,
    updated_at
  )
  values (
    case when v_creator_is_div then p_player_id else null end,
    case when v_creator_is_div then null else p_player_id end,
    'waiting',
    'lashkar',
    p_initial_board,
    0,
    null,
    false,
    '{}'::jsonb,
    now()
  )
  returning * into v_match;

  return v_match;
end;
$$;

-- Helper internal function to apply Elo update exactly once per match
create or replace function public._apply_match_elo(
  p_match_id uuid,
  p_winner_id uuid,
  p_loser_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_winner_rating int;
  v_loser_rating int;
  v_expected numeric;
  v_delta int;
  v_new_winner_rating int;
  v_new_loser_rating int;
begin
  select rating into v_winner_rating from public.players where id = p_winner_id for update;
  select rating into v_loser_rating from public.players where id = p_loser_id for update;

  v_winner_rating := coalesce(v_winner_rating, 1000);
  v_loser_rating := coalesce(v_loser_rating, 1000);

  v_expected := 1.0 / (1.0 + power(10.0, (v_loser_rating - v_winner_rating)::numeric / 400.0));
  v_delta := greatest(8, round(32.0 * (1.0 - v_expected))::int);

  v_new_winner_rating := v_winner_rating + v_delta;
  v_new_loser_rating := greatest(100, v_loser_rating - v_delta);

  update public.players
  set rating = v_new_winner_rating,
      wins = wins + 1
  where id = p_winner_id;

  update public.players
  set rating = v_new_loser_rating,
      losses = losses + 1
  where id = p_loser_id;

  return jsonb_build_object(
    'winner_id', p_winner_id,
    'loser_id', p_loser_id,
    'winner_delta', v_delta,
    'loser_delta', -(v_loser_rating - v_new_loser_rating),
    'winner_rating', v_new_winner_rating,
    'loser_rating', v_new_loser_rating
  );
end;
$$;

-- Submit an authoritative turn move and apply Elo exactly once when match finishes
create or replace function public.submit_match_move(
  p_match_id uuid,
  p_player_id uuid,
  p_new_board jsonb,
  p_next_turn text,
  p_winner_id uuid default null
)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches;
  v_loser_id uuid;
  v_delta_info jsonb := '{}'::jsonb;
begin
  if p_next_turn not in ('div', 'lashkar') then
    raise exception 'INVALID_NEXT_TURN';
  end if;

  select *
  into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'MATCH_NOT_FOUND';
  end if;

  if v_match.status <> 'playing' then
    raise exception 'MATCH_NOT_PLAYING';
  end if;

  if p_player_id <> v_match.player_div and p_player_id <> v_match.player_lashkar then
    raise exception 'NOT_IN_MATCH';
  end if;

  if not (
    (v_match.turn = 'div' and v_match.player_div = p_player_id)
    or (v_match.turn = 'lashkar' and v_match.player_lashkar = p_player_id)
  ) then
    raise exception 'NOT_YOUR_TURN';
  end if;

  if p_winner_id is not null
     and p_winner_id <> v_match.player_div
     and p_winner_id <> v_match.player_lashkar then
    raise exception 'INVALID_WINNER';
  end if;

  if p_winner_id is not null then
    v_loser_id := case
      when p_winner_id = v_match.player_div then v_match.player_lashkar
      else v_match.player_div
    end;

    if not v_match.rating_applied and v_loser_id is not null then
      v_delta_info := public._apply_match_elo(v_match.id, p_winner_id, v_loser_id);
    end if;

    update public.matches
    set board_state = p_new_board,
        turn = p_next_turn,
        move_count = v_match.move_count + 1,
        status = 'finished',
        winner_id = p_winner_id,
        rating_applied = true,
        rating_delta = v_delta_info,
        updated_at = now()
    where id = v_match.id
    returning * into v_match;
  else
    update public.matches
    set board_state = p_new_board,
        turn = p_next_turn,
        move_count = v_match.move_count + 1,
        updated_at = now()
    where id = v_match.id
    returning * into v_match;
  end if;

  return v_match;
end;
$$;

-- Forfeit an active match or cancel a waiting room cleanly
create or replace function public.forfeit_match(
  p_match_id uuid,
  p_player_id uuid
)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches;
  v_winner_id uuid;
  v_delta_info jsonb := '{}'::jsonb;
  v_board jsonb;
begin
  select *
  into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'MATCH_NOT_FOUND';
  end if;

  if p_player_id <> coalesce(v_match.player_div, '00000000-0000-0000-0000-000000000000'::uuid)
     and p_player_id <> coalesce(v_match.player_lashkar, '00000000-0000-0000-0000-000000000000'::uuid) then
    raise exception 'NOT_IN_MATCH';
  end if;

  if v_match.status = 'waiting' then
    update public.matches
    set status = 'finished',
        winner_id = null,
        updated_at = now()
    where id = v_match.id
    returning * into v_match;
    return v_match;
  end if;

  if v_match.status = 'finished' then
    return v_match;
  end if;

  v_winner_id := case
    when p_player_id = v_match.player_div then v_match.player_lashkar
    else v_match.player_div
  end;

  if v_winner_id is not null and not v_match.rating_applied then
    v_delta_info := public._apply_match_elo(v_match.id, v_winner_id, p_player_id);
  end if;

  v_board := coalesce(v_match.board_state, '{}'::jsonb) || jsonb_build_object('winReason', 'opponent_forfeit');

  update public.matches
  set board_state = v_board,
      status = 'finished',
      winner_id = v_winner_id,
      rating_applied = true,
      rating_delta = v_delta_info,
      updated_at = now()
  where id = v_match.id
  returning * into v_match;

  return v_match;
end;
$$;

-- Cancel waiting match cleanly so no orphan rooms remain
create or replace function public.cancel_waiting_match(
  p_match_id uuid,
  p_player_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int;
begin
  delete from public.matches
  where id = p_match_id
    and status = 'waiting'
    and (player_div = p_player_id or player_lashkar = p_player_id);

  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. PERMISSIONS
-- ----------------------------------------------------------------------------

revoke all on function public._apply_match_elo(uuid, uuid, uuid) from public;
grant select, insert on public.players to anon, authenticated;
grant select, insert, update, delete on public.matches to anon, authenticated;

grant execute on function public.sync_player_profile(uuid, text, int) to anon, authenticated;
grant execute on function public.find_or_create_match(uuid, jsonb) to anon, authenticated;
grant execute on function public.submit_match_move(uuid, uuid, jsonb, text, uuid) to anon, authenticated;
grant execute on function public.forfeit_match(uuid, uuid) to anon, authenticated;
grant execute on function public.cancel_waiting_match(uuid, uuid) to anon, authenticated;
