-- collabwork · 0001 · foundation: tables, security (RLS), notifications, auto-expiry
-- Run once in Supabase Dashboard > SQL Editor.

create extension if not exists pg_cron;
create type public.app_role as enum ('member', 'moderator', 'admin');

-- ───────── tables ─────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  alias text not null check (char_length(alias) between 2 and 24),
  role public.app_role not null default 'member',
  banned boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 60),
  grade_level text,
  created_at timestamptz not null default now()
);
create table public.moderator_scopes (
  user_id uuid not null references public.profiles on delete cascade,
  subject_id uuid not null references public.subjects on delete cascade,
  primary key (user_id, subject_id)
);
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects on delete cascade,
  author_id uuid not null references public.profiles on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  body text not null default '' check (char_length(body) <= 5000),
  due_date date,
  expires_at timestamptz not null default now() + interval '14 days',
  files jsonb not null default '[]'
    check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 6),
  trusted boolean not null default false,
  trusted_by uuid references public.profiles on delete set null,
  trusted_at timestamptz,
  locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts on delete cascade,
  author_id uuid not null references public.profiles on delete cascade,
  parent_id uuid references public.comments on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  is_moderator boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.watches (
  user_id uuid not null references public.profiles on delete cascade,
  subject_id uuid not null references public.subjects on delete cascade,
  primary key (user_id, subject_id)
);
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('reply', 'new_post', 'stamped')),
  post_id uuid references public.posts on delete cascade,
  comment_id uuid references public.comments on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
-- R2 file keys of deleted posts; the Cloudflare Worker (phase 3) drains this.
create table public.deleted_files (
  key text primary key,
  deleted_at timestamptz not null default now()
);

create index on public.posts (subject_id, created_at desc);
create index on public.posts (expires_at);
create index on public.comments (post_id, created_at);
create index on public.notifications (user_id, read, created_at desc);
create index on public.watches (subject_id);

-- ───────── helpers ─────────
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and not banned)
$$;

create function public.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
    where id = (select auth.uid()) and not banned)
$$;

create function public.can_moderate(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.moderator_scopes ms
    join public.profiles p on p.id = ms.user_id
    where ms.user_id = (select auth.uid()) and ms.subject_id = sid
      and p.role = 'moderator' and not p.banned)
$$;

-- ───────── new user -> profile with anonymous alias ─────────
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, alias)
  values (new.id, 'student-' || substr(replace(new.id::text, '-', ''), 1, 6));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────── posts: expiry, stamp rules, rate limit ─────────
create function public.posts_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.due_date is distinct from old.due_date then
    if new.due_date is not null and new.due_date > current_date + 60 then
      raise exception 'Due date can be at most 60 days ahead';
    end if;
    -- gone 2 full days after the due date; 14 days if no due date
    new.expires_at := case when new.due_date is null then now() + interval '14 days'
                           else (new.due_date + 3)::timestamptz end;
  else
    new.expires_at := old.expires_at;
  end if;

  if (select auth.uid()) is null then return new; end if; -- cron / dashboard

  if tg_op = 'INSERT' then
    if (select count(*) from public.posts
        where author_id = new.author_id and created_at > now() - interval '24 hours') >= 10 then
      raise exception 'Daily post limit reached';
    end if;
    new.trusted := false; new.trusted_by := null; new.trusted_at := null; new.locked := false;
    return new;
  end if;

  new.author_id := old.author_id; new.subject_id := old.subject_id; new.created_at := old.created_at;
  if not public.can_moderate(old.subject_id) then
    new.trusted := old.trusted; new.trusted_by := old.trusted_by;
    new.trusted_at := old.trusted_at; new.locked := old.locked;
  elsif new.trusted is distinct from old.trusted then
    new.trusted_by := case when new.trusted then (select auth.uid()) end;
    new.trusted_at := case when new.trusted then now() end;
  end if;
  -- editing content removes the stamp
  if (new.title, new.body, new.files) is distinct from (old.title, old.body, old.files) then
    new.trusted := false; new.trusted_by := null; new.trusted_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger posts_guard_t before insert or update on public.posts
  for each row execute function public.posts_guard();

create function public.queue_file_deletes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.deleted_files (key)
  select v.k from jsonb_array_elements(old.files) f,
    lateral (values (f->>'key'), (f->>'thumb')) v(k)
  where v.k is not null
  on conflict do nothing;
  return old;
end $$;
create trigger posts_files_t before delete on public.posts
  for each row execute function public.queue_file_deletes();

-- ───────── comments: moderator stamp can't be faked ─────────
create function public.comments_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.posts;
begin
  select * into p from public.posts where id = new.post_id;
  if p.id is null then raise exception 'Post not found'; end if;
  if new.parent_id is not null and not exists (
    select 1 from public.comments where id = new.parent_id and post_id = new.post_id) then
    raise exception 'Invalid reply target';
  end if;
  if (select auth.uid()) is not null then
    new.is_moderator := public.can_moderate(p.subject_id);
    if p.locked and not new.is_moderator then raise exception 'Thread is locked'; end if;
    if (select count(*) from public.comments
        where author_id = new.author_id and created_at > now() - interval '10 minutes') >= 20 then
      raise exception 'Slow down a little';
    end if;
  end if;
  return new;
end $$;
create trigger comments_guard_t before insert on public.comments
  for each row execute function public.comments_guard();

-- ───────── notifications ─────────
create function public.notify_new_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, kind, post_id)
  select w.user_id, 'new_post', new.id from public.watches w
  where w.subject_id = new.subject_id and w.user_id <> new.author_id;
  return new;
end $$;
create trigger posts_notify_t after insert on public.posts
  for each row execute function public.notify_new_post();

create function public.notify_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.trusted and not old.trusted and new.author_id <> new.trusted_by then
    insert into public.notifications (user_id, kind, post_id)
    values (new.author_id, 'stamped', new.id);
  end if;
  return new;
end $$;
create trigger posts_stamp_t after update on public.posts
  for each row execute function public.notify_stamp();

create function public.notify_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
declare post_author uuid; parent_author uuid;
begin
  select author_id into post_author from public.posts where id = new.post_id;
  if new.parent_id is not null then
    select author_id into parent_author from public.comments where id = new.parent_id;
  end if;
  insert into public.notifications (user_id, kind, post_id, comment_id)
  select distinct u, 'reply'::text, new.post_id, new.id
  from unnest(array[parent_author, post_author]) as u
  where u is not null and u <> new.author_id;
  return new;
end $$;
create trigger comments_notify_t after insert on public.comments
  for each row execute function public.notify_reply();

-- ───────── admin tools ─────────
create function public.admin_set_user(uid uuid, new_role public.app_role, is_banned boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update public.profiles set role = new_role, banned = is_banned where id = uid;
end $$;

-- ───────── hourly cleanup: expired posts (comments cascade), old reads, cron log ─────────
create function public.purge_expired() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.posts where expires_at <= now();
  get diagnostics n = row_count;
  delete from public.notifications where read and created_at < now() - interval '7 days';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  return n;
end $$;
revoke execute on function public.purge_expired() from public, anon, authenticated;
select cron.schedule('collabwork-purge', '17 * * * *', 'select public.purge_expired()');

-- ───────── row level security ─────────
alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.moderator_scopes enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.watches enable row level security;
alter table public.notifications enable row level security;
alter table public.deleted_files enable row level security; -- no policies: service role only

create policy profiles_read on public.profiles for select using (true);
create policy profiles_self on public.profiles for update using (id = (select auth.uid()));
revoke update on public.profiles from anon, authenticated;
grant update (alias) on public.profiles to authenticated;

create policy subjects_read on public.subjects for select using (true);
create policy subjects_admin on public.subjects for all
  using (public.is_admin()) with check (public.is_admin());

create policy scopes_read on public.moderator_scopes for select
  using (public.is_admin() or user_id = (select auth.uid()));
create policy scopes_admin on public.moderator_scopes for all
  using (public.is_admin()) with check (public.is_admin());

create policy posts_read on public.posts for select using (expires_at > now());
create policy posts_insert on public.posts for insert to authenticated
  with check (author_id = (select auth.uid()) and public.is_active());
create policy posts_update on public.posts for update to authenticated
  using ((author_id = (select auth.uid()) and public.is_active()) or public.can_moderate(subject_id))
  with check ((author_id = (select auth.uid()) and public.is_active()) or public.can_moderate(subject_id));
create policy posts_delete on public.posts for delete to authenticated
  using (author_id = (select auth.uid()) or public.can_moderate(subject_id));

create policy comments_read on public.comments for select
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()) and public.is_active());
create policy comments_delete on public.comments for delete to authenticated
  using (author_id = (select auth.uid())
    or exists (select 1 from public.posts p where p.id = post_id and public.can_moderate(p.subject_id)));
revoke update on public.comments from anon, authenticated;

create policy watches_own on public.watches for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy notif_read on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notif_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid()));
create policy notif_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update on public.notifications from anon, authenticated;
grant update (read) on public.notifications to authenticated;

-- realtime for live comments + notification badge
alter publication supabase_realtime add table public.comments, public.notifications;

-- ───────── after creating YOUR admin user (Auth > Users > Add user, email + password) ─────────
-- update public.profiles set role = 'admin'
--   where id = (select id from auth.users where email = 'you@example.com');
