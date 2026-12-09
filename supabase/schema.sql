-- =========================================================
-- 家序 Family Archive · Supabase schema
-- 在 Supabase SQL Editor 中整体执行一次。
-- 依赖：Supabase Auth / Storage / pg_trgm
-- =========================================================

create extension if not exists pg_trgm with schema extensions;

-- ---------- Enums ----------

do $$ begin
  create type public.family_role as enum ('owner', 'admin', 'member', 'viewer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.space_kind as enum ('life', 'work');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.asset_kind as enum ('document', 'photo', 'video', 'archive');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.asset_source as enum ('baidu', 'vault', 'file');
exception when duplicate_object then null; end $$;

-- 普通文件（不加密）直接上传到私有 bucket files。
-- 老项目里枚举只有 baidu / vault，这里补上 file。
alter type public.asset_source add value if not exists 'file';

-- ---------- Profiles ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '家人' check (char_length(display_name) between 1 and 40),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(new.raw_user_meta_data ->> 'display_name', ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        '家人'
      ),
      40
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------- Families ----------

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.family_access (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.family_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

create index if not exists family_access_user_idx
  on public.family_access (user_id);

-- ---------- Categories ----------

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  glyph text not null default '家' check (char_length(glyph) <= 2),
  color text not null default '#3E6E58',
  soft text not null default '#E6EFE8',
  space public.space_kind not null default 'life',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (family_id, slug)
);

create index if not exists categories_family_sort_idx
  on public.categories (family_id, sort_order);

-- ---------- Family members (the people materials belong to) ----------

create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  linked_user_id uuid references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 1 and 40),
  relation text not null default '成员' check (char_length(relation) <= 30),
  birthday date,
  avatar_initial text not null default '家' check (char_length(avatar_initial) <= 2),
  avatar_color text not null default '#36624F',
  avatar_soft text not null default '#DCE9DF',
  is_child boolean not null default false,
  in_household boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists family_members_family_sort_idx
  on public.family_members (family_id, sort_order);

create unique index if not exists family_members_linked_user_unique
  on public.family_members (family_id, linked_user_id)
  where linked_user_id is not null;

-- 生日支持公历 / 农历。农历生日把「农历月日」存进 birthday（年份取农历年），
-- birthday_is_leap 标记出生时是否为闰月。
alter table public.family_members
  add column if not exists birthday_calendar text not null default 'gregorian'
    check (birthday_calendar in ('gregorian', 'lunar'));
alter table public.family_members
  add column if not exists birthday_is_leap boolean not null default false;
-- 小家庭成员（家人）与亲人：亲人只参与生日提醒，不参与资料归属和推送绑定。
alter table public.family_members
  add column if not exists in_household boolean not null default true;
alter table public.family_members
  add column if not exists blood_type text
  check (blood_type is null or blood_type in ('A', 'B', 'AB', 'O', 'unknown'));

-- ---------- Member birthday reminders ----------

create table if not exists public.member_reminders (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null references public.family_members (id) on delete cascade,
  offset_days integer not null check (offset_days between -30 and 0),
  remind_time time not null default '09:00',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (member_id, offset_days)
);

create index if not exists member_reminders_family_idx
  on public.member_reminders (family_id, member_id);

-- ---------- Birthday reminder recipients（生日提醒收件人） ----------
-- 某个家人的生日提醒只发给这里列出的成员；没有记录则默认发给所有绑定推送的成员。
create table if not exists public.member_birthday_recipients (
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null references public.family_members (id) on delete cascade,
  recipient_member_id uuid not null references public.family_members (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, recipient_member_id)
);

create index if not exists member_birthday_recipients_recipient_idx
  on public.member_birthday_recipients (recipient_member_id);

-- ---------- Relatives（亲人：仅用于生日提醒） ----------
create table if not exists public.relatives (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  relation text not null default '亲人' check (char_length(relation) <= 30),
  birthday date not null,
  birthday_calendar text not null default 'lunar'
    check (birthday_calendar in ('gregorian', 'lunar')),
  birthday_is_leap boolean not null default false,
  -- 生日提醒收件人（小家庭成员的 id）；为空表示所有绑定推送的家人。
  push_member_ids uuid[],
  reminder_offsets integer[] not null default '{-7,-1,0}',
  remind_time time not null default '09:00',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists relatives_family_idx
  on public.relatives (family_id, birthday);

alter table public.relatives
  add column if not exists reminder_offsets integer[] not null default '{-7,-1,0}';
alter table public.relatives
  add column if not exists remind_time time not null default '09:00';
alter table public.relatives
  add column if not exists created_by uuid references auth.users (id) on delete set null default auth.uid();

-- ---------- Family settings（家庭开关） ----------
create table if not exists public.family_settings (
  family_id uuid primary key references public.families (id) on delete cascade,
  member_add boolean not null default true,
  private_links boolean not null default true,
  expiry_reminder boolean not null default true,
  device_verify boolean not null default false,
  updated_at timestamptz not null default now()
);

-- ---------- Growth records（身高体重等成长记录） ----------

create table if not exists public.growth_records (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null references public.family_members (id) on delete cascade,
  recorded_on date not null,
  height_cm numeric(5, 1) check (height_cm is null or height_cm between 0 and 250),
  weight_kg numeric(5, 1) check (weight_kg is null or weight_kg between 0 and 300),
  note text check (note is null or char_length(note) <= 500),
  created_by uuid not null default auth.uid() references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint growth_records_has_value
    check (height_cm is not null or weight_kg is not null or note is not null)
);

create index if not exists growth_records_member_idx
  on public.growth_records (member_id, recorded_on desc);
create index if not exists growth_records_family_idx
  on public.growth_records (family_id, recorded_on desc);

-- ---------- Growth moments（成长片刻） ----------
create table if not exists public.growth_moments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null references public.family_members (id) on delete cascade,
  occurred_on date not null,
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '',
  asset_ids uuid[] not null default '{}',
  created_by uuid not null default auth.uid() references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists growth_moments_member_idx
  on public.growth_moments (family_id, member_id, occurred_on desc);

-- ---------- Medical records（就诊与病例） ----------
create table if not exists public.medical_records (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null references public.family_members (id) on delete cascade,
  visited_on date not null,
  title text not null check (char_length(title) between 1 and 160),
  hospital text not null default '',
  doctor text not null default '',
  notes text not null default '' check (char_length(notes) <= 2000),
  created_by uuid not null default auth.uid() references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists medical_records_member_idx
  on public.medical_records (family_id, member_id, visited_on desc);

create table if not exists public.growth_moment_likes (
  moment_id uuid not null references public.growth_moments (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (moment_id, user_id)
);

create index if not exists growth_moment_likes_family_idx
  on public.growth_moment_likes (family_id);

create table if not exists public.growth_moment_comments (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.growth_moments (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists growth_moment_comments_moment_idx
  on public.growth_moment_comments (moment_id, created_at);

-- ---------- Child health（疫苗接种 & 儿保体检） ----------

create table if not exists public.child_health_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null references public.family_members (id) on delete cascade,
  kind text not null check (kind in ('vaccine', 'checkup')),
  title text not null check (char_length(title) between 1 and 120),
  dose smallint check (dose is null or dose between 1 and 12),
  given_on date not null,
  note text not null default '' check (char_length(note) <= 500),
  created_by uuid not null default auth.uid() references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists child_health_events_member_idx
  on public.child_health_events (family_id, member_id, given_on desc);
create index if not exists child_health_events_kind_idx
  on public.child_health_events (member_id, kind, title);

-- 待接种里选择「暂不接种」的项目：从列表移除，并跳过推送。
create table if not exists public.child_health_dismissals (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null references public.family_members (id) on delete cascade,
  kind text not null check (kind in ('vaccine', 'checkup')),
  title text not null check (char_length(title) between 1 and 120),
  dose smallint,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create unique index if not exists child_health_dismissals_unique
  on public.child_health_dismissals (member_id, kind, title, coalesce(dose, 0));

-- ---------- Notes（富文本记事本） ----------

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete restrict,
  title text not null default '未命名' check (char_length(title) between 1 and 160),
  content_html text not null default '',
  tags text[] not null default '{}',
  important boolean not null default false,
  pinned boolean not null default false,
  remind_at timestamptz,
  remind_repeat text not null default 'none'
    check (remind_repeat in ('none', 'daily', 'monthly', 'yearly')),
  remind_until date,
  remind_offsets integer[] not null default '{0}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 旧项目补字段
alter table public.notes
  add column if not exists remind_repeat text not null default 'none'
    check (remind_repeat in ('none', 'daily', 'monthly', 'yearly'));
alter table public.notes
  add column if not exists remind_until date;

-- 旧库的 remind_repeat check 只允许 none/monthly/yearly，这里统一放开 daily。
do $$
declare
  con record;
begin
  for con in
    select conname
    from pg_constraint
    where conrelid = 'public.notes'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%remind_repeat%'
  loop
    execute format('alter table public.notes drop constraint %I', con.conname);
  end loop;
  alter table public.notes
    add constraint notes_remind_repeat_check
    check (remind_repeat in ('none', 'daily', 'monthly', 'yearly'));
end $$;

alter table public.notes
  add column if not exists remind_offsets integer[] not null default '{0}';

create index if not exists notes_family_updated_idx
  on public.notes (family_id, updated_at desc);

-- ---------- Reminder delivery log（提醒推送去重） ----------

create table if not exists public.reminder_deliveries (
  id bigint generated by default as identity primary key,
  family_id uuid references public.families (id) on delete cascade,
  source text not null check (source in ('note', 'member', 'asset')),
  subject_id uuid not null,
  occurrence_at timestamptz not null,
  offset_days integer not null,
  reminder_at timestamptz not null,
  title text not null default '',
  channel text not null default 'serverchan',
  recipient_key text not null default 'all',
  sent_at timestamptz not null default now(),
  constraint reminder_deliveries_recipient_unique
    unique (channel, source, subject_id, reminder_at, recipient_key)
);

-- 旧项目补接收人维度
alter table public.reminder_deliveries
  add column if not exists recipient_key text not null default 'all';
alter table public.reminder_deliveries
  drop constraint if exists reminder_deliveries_channel_source_subject_id_reminder_at_key;
alter table public.reminder_deliveries
  drop constraint if exists reminder_deliveries_recipient_unique;
alter table public.reminder_deliveries
  add constraint reminder_deliveries_recipient_unique
    unique (channel, source, subject_id, reminder_at, recipient_key);
alter table public.reminder_deliveries
  alter column channel set default 'serverchan';
-- 疫苗 / 儿保提醒使用 health 来源，兼容旧表的 source 约束。
alter table public.reminder_deliveries
  drop constraint if exists reminder_deliveries_source_check;
alter table public.reminder_deliveries
  add constraint reminder_deliveries_source_check
  check (source in ('note', 'member', 'asset', 'health'));

create index if not exists reminder_deliveries_reminder_idx
  on public.reminder_deliveries (channel, reminder_at desc);

-- ---------- Push bindings（每人一个推送通道） ----------

create table if not exists public.push_bindings (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null references public.family_members (id) on delete cascade,
  provider text not null default 'serverchan'
    check (provider in ('serverchan')),
  send_key text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_bindings_member_key unique (family_id, member_id, provider)
);

-- 旧项目从 user_id 迁到 member_id
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'push_bindings'
      and column_name = 'user_id'
  ) then
    alter table public.push_bindings
      add column if not exists member_id uuid references public.family_members (id) on delete cascade;

    update public.push_bindings pb
    set member_id = fm.id
    from public.family_members fm
    where pb.member_id is null
      and fm.family_id = pb.family_id
      and fm.linked_user_id = pb.user_id;

    alter table public.push_bindings alter column user_id drop not null;
    alter table public.push_bindings
      drop constraint if exists push_bindings_family_id_user_id_provider_key;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'push_bindings_member_key'
      and conrelid = 'public.push_bindings'::regclass
  ) then
    alter table public.push_bindings
      add constraint push_bindings_member_key unique (family_id, member_id, provider);
  end if;
end $$;

create index if not exists push_bindings_family_idx
  on public.push_bindings (family_id, enabled);

-- ---------- Assets ----------

create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  owner_member_id uuid not null references public.family_members (id) on delete restrict,
  category_id uuid not null references public.categories (id) on delete restrict,
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '',
  asset_type public.asset_kind not null default 'document',
  space public.space_kind not null default 'life',
  format text,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  source public.asset_source not null default 'baidu',

  baidu_url text,
  baidu_code text,
  baidu_file_count integer not null default 0 check (baidu_file_count >= 0),

  storage_path text,
  encryption_algorithm text,
  encryption_kdf text,
  encryption_salt text,
  encryption_iv text,
  encryption_iterations integer,
  encryption_version smallint,

  event_date date,
  expires_on date,
  tags text[] not null default '{}',
  created_by uuid not null default auth.uid() references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  search_text text not null default '',

  constraint assets_source_shape check (
    (source = 'baidu' and baidu_url is not null)
    or
    (source = 'vault' and storage_path is not null and encryption_salt is not null and encryption_iv is not null)
    or
    (source::text = 'file' and storage_path is not null)
  ),
  constraint assets_owner_required check (owner_member_id is not null),
  constraint assets_category_required check (category_id is not null)
);

create index if not exists assets_family_updated_idx
  on public.assets (family_id, updated_at desc);
create index if not exists assets_family_expiry_idx
  on public.assets (family_id, expires_on)
  where expires_on is not null;
create index if not exists assets_owner_idx
  on public.assets (owner_member_id);
create index if not exists assets_category_idx
  on public.assets (category_id);
create index if not exists assets_search_trgm_idx
  on public.assets using gin (search_text extensions.gin_trgm_ops);
create index if not exists assets_tags_gin_idx
  on public.assets using gin (tags);

-- 旧项目里 constraint 是内联创建的，re-run 不会更新；这里显式重建。
alter table public.assets drop constraint if exists assets_source_shape;
alter table public.assets add constraint assets_source_shape check (
  (source = 'baidu' and baidu_url is not null)
  or
  (source = 'vault' and storage_path is not null and encryption_salt is not null and encryption_iv is not null)
  or
  (source::text = 'file' and storage_path is not null)
);

-- ---------- Invitations & audit ----------

create table if not exists public.family_invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  email text,
  role public.family_role not null default 'viewer',
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  invited_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '48 hours'),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists family_invites_family_idx
  on public.family_invites (family_id, created_at desc);

-- 邀请可以预设对应成员：对方接受后自动绑定到这个成员档案。
alter table public.family_invites
  add column if not exists member_id uuid references public.family_members (id) on delete set null;

create table if not exists public.activity_log (
  id bigint generated by default as identity primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  actor uuid references auth.users (id) on delete set null,
  asset_id uuid references public.assets (id) on delete set null,
  action text not null check (char_length(action) between 1 and 60),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists activity_log_family_idx
  on public.activity_log (family_id, created_at desc);

-- ---------- updated_at helper ----------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();

drop trigger if exists families_touch_updated_at on public.families;
create trigger families_touch_updated_at
before update on public.families
for each row execute function public.touch_updated_at();

drop trigger if exists family_members_touch_updated_at on public.family_members;
create trigger family_members_touch_updated_at
before update on public.family_members
for each row execute function public.touch_updated_at();

drop trigger if exists notes_touch_updated_at on public.notes;
create trigger notes_touch_updated_at
before update on public.notes
for each row execute function public.touch_updated_at();

drop trigger if exists push_bindings_touch_updated_at on public.push_bindings;
create trigger push_bindings_touch_updated_at
before update on public.push_bindings
for each row execute function public.touch_updated_at();

drop trigger if exists assets_touch_updated_at on public.assets;
create trigger assets_touch_updated_at
before update on public.assets
for each row execute function public.touch_updated_at();

drop trigger if exists growth_records_touch_updated_at on public.growth_records;
create trigger growth_records_touch_updated_at
before update on public.growth_records
for each row execute function public.touch_updated_at();

drop trigger if exists growth_moments_touch_updated_at on public.growth_moments;
create trigger growth_moments_touch_updated_at
before update on public.growth_moments
for each row execute function public.touch_updated_at();

drop trigger if exists medical_records_touch_updated_at on public.medical_records;
create trigger medical_records_touch_updated_at
before update on public.medical_records
for each row execute function public.touch_updated_at();

drop trigger if exists child_health_events_touch_updated_at on public.child_health_events;
create trigger child_health_events_touch_updated_at
before update on public.child_health_events
for each row execute function public.touch_updated_at();

drop trigger if exists relatives_touch_updated_at on public.relatives;
create trigger relatives_touch_updated_at
before update on public.relatives
for each row execute function public.touch_updated_at();

drop trigger if exists family_settings_touch_updated_at on public.family_settings;
create trigger family_settings_touch_updated_at
before update on public.family_settings
for each row execute function public.touch_updated_at();

-- Keep a denormalized trigram-search field (array_to_string is not immutable,
-- so this cannot be a generated column in every Postgres version).
create or replace function public.set_asset_search_text()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.search_text := lower(
    coalesce(new.title, '') || ' ' ||
    coalesce(new.description, '') || ' ' ||
    coalesce(new.format, '') || ' ' ||
    array_to_string(new.tags, ' ')
  );
  return new;
end;
$$;

drop trigger if exists assets_set_search_text on public.assets;
create trigger assets_set_search_text
before insert or update of title, description, format, tags on public.assets
for each row execute function public.set_asset_search_text();

-- The family, creator and storage object of an asset must not be re-pointed.
create or replace function public.prevent_asset_rebinding()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.family_id <> old.family_id then
    raise exception 'ASSET_FAMILY_IMMUTABLE';
  end if;
  if new.created_by <> old.created_by then
    raise exception 'ASSET_CREATOR_IMMUTABLE';
  end if;
  if new.source <> old.source or new.storage_path is distinct from old.storage_path then
    raise exception 'ASSET_SOURCE_IMMUTABLE';
  end if;
  return new;
end;
$$;

drop trigger if exists assets_prevent_rebinding on public.assets;
create trigger assets_prevent_rebinding
before update on public.assets
for each row execute function public.prevent_asset_rebinding();

-- 生日设置后自动生成三个默认提醒：提前 1 周、提前 1 天、当天 09:00。
create or replace function public.seed_member_reminders()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.birthday is null then
    delete from public.member_reminders where member_id = new.id;
    return new;
  end if;

  insert into public.member_reminders (family_id, member_id, offset_days, remind_time)
  values
    (new.family_id, new.id, -7, '09:00'),
    (new.family_id, new.id, -1, '09:00'),
    (new.family_id, new.id, 0, '09:00')
  on conflict (member_id, offset_days) do nothing;

  return new;
end;
$$;

drop trigger if exists family_members_seed_reminders on public.family_members;
create trigger family_members_seed_reminders
after insert or update of birthday on public.family_members
for each row execute function public.seed_member_reminders();

-- ---------- Permission helpers ----------
-- SECURITY DEFINER helpers avoid recursive RLS lookups on family_access.

create or replace function public.is_family_member(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.family_access
    where family_id = p_family_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_family_admin(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.family_access
    where family_id = p_family_id
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  );
$$;

create or replace function public.is_family_contributor(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.family_access
    where family_id = p_family_id
      and user_id = auth.uid()
      and role in ('owner', 'admin', 'member')
  );
$$;

create or replace function public.is_family_member_folder(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.family_access
    where user_id = auth.uid()
      and family_id::text = split_part(p_name, '/', 1)
  );
$$;

create or replace function public.is_family_admin_folder(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.family_access
    where user_id = auth.uid()
      and family_id::text = split_part(p_name, '/', 1)
      and role in ('owner', 'admin')
  );
$$;

create or replace function public.is_family_contributor_folder(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.family_access
    where user_id = auth.uid()
      and family_id::text = split_part(p_name, '/', 1)
      and role in ('owner', 'admin', 'member')
  );
$$;

-- Validates that owner/category belong to the asset's family and that an
-- encrypted object lives under that family's storage folder. Kept in a
-- SECURITY DEFINER helper so RLS policy subqueries cannot accidentally
-- resolve family_id to the joined table's own column (column shadowing).
create or replace function public.asset_refs_valid(
  p_family_id uuid,
  p_owner_member_id uuid,
  p_category_id uuid,
  p_source public.asset_source,
  p_storage_path text
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    exists (
      select 1 from public.family_members m
      where m.id = p_owner_member_id and m.family_id = p_family_id
    )
    and exists (
      select 1 from public.categories c
      where c.id = p_category_id and c.family_id = p_family_id
    )
    and (
      p_source = 'baidu'
      or (
        p_storage_path is not null
        and p_storage_path like p_family_id::text || '/%'
      )
    );
$$;

revoke all on function public.is_family_member(uuid) from public;
revoke all on function public.is_family_admin(uuid) from public;
revoke all on function public.is_family_contributor(uuid) from public;
revoke all on function public.is_family_member_folder(text) from public;
revoke all on function public.is_family_admin_folder(text) from public;
revoke all on function public.is_family_contributor_folder(text) from public;
revoke all on function public.asset_refs_valid(uuid, uuid, uuid, public.asset_source, text) from public;
grant execute on function public.is_family_member(uuid) to authenticated;
grant execute on function public.is_family_admin(uuid) to authenticated;
grant execute on function public.is_family_contributor(uuid) to authenticated;
grant execute on function public.is_family_member_folder(text) to authenticated;
grant execute on function public.is_family_admin_folder(text) to authenticated;
grant execute on function public.is_family_contributor_folder(text) to authenticated;
grant execute on function public.asset_refs_valid(uuid, uuid, uuid, public.asset_source, text) to authenticated;

-- ---------- RPC: create family (bootstraps categories + self member) ----------

create or replace function public.create_family(
  p_name text,
  p_display_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_family_id uuid;
  v_display_name text;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  v_display_name := left(coalesce(
    nullif(trim(p_display_name), ''),
    (select display_name from public.profiles where id = auth.uid()),
    '我'
  ), 40);

  insert into public.families (name, created_by)
  values (coalesce(nullif(trim(p_name), ''), '我的家庭'), auth.uid())
  returning id into v_family_id;

  insert into public.family_access (family_id, user_id, role)
  values (v_family_id, auth.uid(), 'owner');

  insert into public.profiles (id, display_name)
  values (auth.uid(), v_display_name)
  on conflict (id) do update set display_name = excluded.display_name;

  insert into public.family_members
    (family_id, linked_user_id, name, relation, avatar_initial, avatar_color, avatar_soft, sort_order)
  values
    (v_family_id, auth.uid(), v_display_name, '我', left(v_display_name, 1), '#36624F', '#DCE9DF', 0);

  insert into public.categories
    (family_id, name, slug, glyph, color, soft, space, sort_order)
  values
    (v_family_id, '证件档案', 'docs', '证', '#3E6E58', '#E6EFE8', 'life', 10),
    (v_family_id, '医疗健康', 'health', '医', '#B8694A', '#F5E7DE', 'life', 20),
    (v_family_id, '教育成长', 'growth', '长', '#A4853F', '#F4EDDB', 'life', 30),
    (v_family_id, '照片影像', 'media', '影', '#5B7695', '#E8EEF4', 'life', 40),
    (v_family_id, '财务资产', 'finance', '财', '#7C6A58', '#EFE9E1', 'life', 50),
    (v_family_id, '工作资料', 'work', '职', '#5A6873', '#EAEEF0', 'work', 60),
    (v_family_id, '家庭生活', 'life', '家', '#7B866A', '#EDF0E8', 'life', 70);

  insert into public.activity_log (family_id, actor, action, detail)
  values (v_family_id, auth.uid(), 'family.created', jsonb_build_object('name', coalesce(p_name, '我的家庭')));

  return v_family_id;
end;
$$;

revoke all on function public.create_family(text, text) from public;
grant execute on function public.create_family(text, text) to authenticated;

-- ---------- RPC: 邀请加入家庭 ----------

create or replace function public.create_family_invite(
  p_family_id uuid,
  p_member_id uuid,
  p_role public.family_role default 'member'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_member public.family_members%rowtype;
  v_invite public.family_invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not public.is_family_admin(p_family_id) then
    raise exception 'ADMIN_REQUIRED';
  end if;
  if p_role not in ('admin', 'member', 'viewer') then
    raise exception 'INVALID_ROLE';
  end if;

  select * into v_member
  from public.family_members
  where id = p_member_id and family_id = p_family_id;

  if not found then
    raise exception 'MEMBER_NOT_FOUND';
  end if;
  if v_member.linked_user_id is not null then
    raise exception 'MEMBER_ALREADY_LINKED';
  end if;

  insert into public.family_invites (family_id, member_id, role, invited_by)
  values (p_family_id, p_member_id, p_role, auth.uid())
  returning * into v_invite;

  return jsonb_build_object(
    'token', v_invite.token,
    'expires_at', v_invite.expires_at,
    'role', v_invite.role,
    'member_id', v_member.id,
    'member_name', v_member.name,
    'family_id', v_invite.family_id
  );
end;
$$;

revoke all on function public.create_family_invite(uuid, uuid, public.family_role) from public;
grant execute on function public.create_family_invite(uuid, uuid, public.family_role) to authenticated;

create or replace function public.accept_family_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.family_invites%rowtype;
  v_member public.family_members%rowtype;
  v_family_name text;
  v_existing_member uuid;
  v_role public.family_role;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select * into v_invite
  from public.family_invites
  where token = p_token;

  if not found then
    raise exception 'INVITE_NOT_FOUND';
  end if;
  if v_invite.accepted_at is not null then
    raise exception 'INVITE_USED';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'INVITE_EXPIRED';
  end if;

  select id into v_existing_member
  from public.family_members
  where family_id = v_invite.family_id and linked_user_id = v_uid
  limit 1;

  if v_existing_member is not null
     and v_existing_member is distinct from v_invite.member_id then
    raise exception 'ACCOUNT_ALREADY_IN_FAMILY';
  end if;

  if v_invite.member_id is not null then
    select * into v_member
    from public.family_members
    where id = v_invite.member_id and family_id = v_invite.family_id;

    if not found then
      raise exception 'MEMBER_NOT_FOUND';
    end if;
    if v_member.linked_user_id is not null and v_member.linked_user_id <> v_uid then
      raise exception 'MEMBER_ALREADY_LINKED';
    end if;

    update public.family_members
    set linked_user_id = v_uid, updated_at = now()
    where id = v_member.id;
  end if;

  insert into public.family_access (family_id, user_id, role)
  values (v_invite.family_id, v_uid, v_invite.role)
  on conflict (family_id, user_id) do update
  set role = case
    when family_access.role = 'owner' then 'owner'
    when family_access.role = 'admin' then 'admin'
    when family_access.role = 'member' and excluded.role = 'viewer' then 'member'
    else excluded.role
  end
  returning role into v_role;

  update public.family_invites
  set accepted_at = now()
  where id = v_invite.id;

  select name into v_family_name
  from public.families
  where id = v_invite.family_id;

  insert into public.activity_log (family_id, actor, action, detail)
  values (
    v_invite.family_id,
    v_uid,
    'family.joined',
    jsonb_build_object(
      'member',
      case when v_invite.member_id is not null then v_member.name else null end
    )
  );

  return jsonb_build_object(
    'family_id', v_invite.family_id,
    'family_name', v_family_name,
    'member_id', v_invite.member_id,
    'member_name',
    case when v_invite.member_id is not null then v_member.name else null end,
    'role', v_role
  );
end;
$$;

revoke all on function public.accept_family_invite(text) from public;
grant execute on function public.accept_family_invite(text) to authenticated;

-- ---------- RPC: search (Chinese-friendly trigram search) ----------

create or replace function public.search_assets(
  p_family_id uuid,
  p_query text default '',
  p_owner_member_id uuid default null,
  p_category_id uuid default null,
  p_space public.space_kind default null,
  p_status text default null
)
returns setof public.assets
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select a.*
  from public.assets a
  join public.family_members m on m.id = a.owner_member_id
  join public.categories c on c.id = a.category_id
  where a.family_id = p_family_id
    and public.is_family_member(p_family_id)
    and (p_owner_member_id is null or a.owner_member_id = p_owner_member_id)
    and (p_category_id is null or a.category_id = p_category_id)
    and (p_space is null or a.space = p_space)
    and (
      coalesce(trim(p_query), '') = ''
      or a.search_text ilike '%' || trim(p_query) || '%'
      or c.name ilike '%' || trim(p_query) || '%'
      or m.name ilike '%' || trim(p_query) || '%'
    )
    and (
      p_status is null or p_status = 'all'
      or (p_status = 'expired' and a.expires_on < current_date)
      or (p_status = 'warning' and a.expires_on between current_date and current_date + 30)
      or (p_status = 'valid' and a.expires_on > current_date + 30)
      or (p_status = 'permanent' and a.expires_on is null)
      or (p_status = 'reminder' and (
        a.expires_on < current_date
        or a.expires_on between current_date and current_date + 30
      ))
    )
  order by a.updated_at desc
  limit 500;
$$;

revoke all on function public.search_assets(uuid, text, uuid, uuid, public.space_kind, text) from public;
grant execute on function public.search_assets(uuid, text, uuid, uuid, public.space_kind, text) to authenticated;

-- ---------- RPC: one-click family index ----------

create or replace function public.build_family_index(p_family_id uuid)
returns table (
  asset_id uuid,
  title text,
  category_name text,
  owner_name text,
  space public.space_kind,
  asset_type public.asset_kind,
  format text,
  expires_on date,
  status text,
  tags text[],
  source public.asset_source,
  baidu_url text,
  baidu_code text,
  has_encrypted_copy boolean
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    a.id,
    a.title,
    c.name,
    m.name,
    a.space,
    a.asset_type,
    a.format,
    a.expires_on,
    case
      when a.expires_on is null then 'permanent'
      when a.expires_on < current_date then 'expired'
      when a.expires_on <= current_date + 30 then 'warning'
      else 'valid'
    end,
    a.tags,
    a.source,
    a.baidu_url,
    a.baidu_code,
    (a.storage_path is not null)
  from public.assets a
  join public.categories c on c.id = a.category_id
  join public.family_members m on m.id = a.owner_member_id
  where a.family_id = p_family_id
    and public.is_family_member(p_family_id)
  order by c.sort_order, m.sort_order, a.title;
$$;

revoke all on function public.build_family_index(uuid) from public;
grant execute on function public.build_family_index(uuid) to authenticated;

-- ---------- RPC: upcoming expiries ----------

create or replace function public.get_upcoming_expiries(
  p_family_id uuid,
  p_days integer default 60
)
returns table (
  asset_id uuid,
  title text,
  expires_on date,
  days_left integer,
  status text,
  owner_name text
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    a.id,
    a.title,
    a.expires_on,
    (a.expires_on - current_date)::integer,
    case
      when a.expires_on < current_date then 'expired'
      when a.expires_on <= current_date + 30 then 'warning'
      else 'valid'
    end,
    m.name
  from public.assets a
  join public.family_members m on m.id = a.owner_member_id
  where a.family_id = p_family_id
    and public.is_family_member(p_family_id)
    and a.expires_on is not null
    and a.expires_on <= current_date + greatest(p_days, 1)
  order by a.expires_on asc;
$$;

revoke all on function public.get_upcoming_expiries(uuid, integer) from public;
grant execute on function public.get_upcoming_expiries(uuid, integer) to authenticated;

-- ---------- RPC: usage ----------

create or replace function public.family_storage_bytes(p_family_id uuid)
returns bigint
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(sum(a.size_bytes), 0)::bigint
  from public.assets a
  where a.family_id = p_family_id
    and a.source = 'vault'
    and public.is_family_member(p_family_id);
$$;

revoke all on function public.family_storage_bytes(uuid) from public;
grant execute on function public.family_storage_bytes(uuid) to authenticated;

-- 亲人关注人：家庭里的任何成员都可以给自己和其他家人勾选关注。
create or replace function public.set_relative_followers(p_relative_id uuid, p_member_ids uuid[])
returns public.relatives
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  rel public.relatives;
begin
  select * into rel from public.relatives where id = p_relative_id;
  if not found then
    raise exception 'RELATIVE_NOT_FOUND';
  end if;
  if not public.is_family_member(rel.family_id) then
    raise exception 'FORBIDDEN';
  end if;

  update public.relatives r
  set push_member_ids = coalesce((
    select array_agg(m.id order by m.sort_order, m.name)
    from public.family_members m
    where m.family_id = rel.family_id
      and m.id = any(coalesce(p_member_ids, '{}'::uuid[]))
  ), '{}'::uuid[])
  where r.id = p_relative_id
  returning * into rel;

  return rel;
end;
$$;
revoke all on function public.set_relative_followers(uuid, uuid[]) from public;
grant execute on function public.set_relative_followers(uuid, uuid[]) to authenticated;

-- 成员角色：owner/admin 可调整已绑定账号的成员；admin 的授予/撤销只有 owner 能做。
create or replace function public.set_member_role(p_member_id uuid, p_role public.family_role)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_family uuid;
  v_user uuid;
  v_caller public.family_role;
  v_current public.family_role;
begin
  select family_id, linked_user_id into v_family, v_user
  from public.family_members where id = p_member_id;
  if v_family is null then
    raise exception 'MEMBER_NOT_FOUND';
  end if;
  if v_user is null then
    raise exception 'MEMBER_NOT_LINKED';
  end if;
  if p_role not in ('admin', 'member', 'viewer') then
    raise exception 'INVALID_ROLE';
  end if;

  select role into v_caller from public.family_access
  where family_id = v_family and user_id = auth.uid();
  if v_caller is null or v_caller not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;

  select role into v_current from public.family_access
  where family_id = v_family and user_id = v_user;
  if v_current is null then
    raise exception 'ACCESS_NOT_FOUND';
  end if;
  if v_current = 'owner' then
    raise exception 'CANNOT_CHANGE_OWNER';
  end if;
  if (p_role = 'admin' or v_current = 'admin') and v_caller <> 'owner' then
    raise exception 'ONLY_OWNER_CAN_MANAGE_ADMIN';
  end if;

  update public.family_access set role = p_role
  where family_id = v_family and user_id = v_user;
end;
$$;
revoke all on function public.set_member_role(uuid, public.family_role) from public;
grant execute on function public.set_member_role(uuid, public.family_role) to authenticated;

-- ---------- RLS ----------

alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.family_access enable row level security;
alter table public.categories enable row level security;
alter table public.family_members enable row level security;
alter table public.member_reminders enable row level security;
alter table public.member_birthday_recipients enable row level security;
alter table public.relatives enable row level security;
alter table public.family_settings enable row level security;
alter table public.growth_records enable row level security;
alter table public.growth_moments enable row level security;
alter table public.medical_records enable row level security;
alter table public.growth_moment_likes enable row level security;
alter table public.growth_moment_comments enable row level security;
alter table public.child_health_events enable row level security;
alter table public.child_health_dismissals enable row level security;
alter table public.notes enable row level security;
alter table public.push_bindings enable row level security;
alter table public.reminder_deliveries enable row level security;
alter table public.assets enable row level security;
alter table public.family_invites enable row level security;
alter table public.activity_log enable row level security;

drop policy if exists "profiles read self" on public.profiles;
create policy "profiles read self"
  on public.profiles for select to authenticated
  using (id = auth.uid());

drop policy if exists "profiles update self" on public.profiles;
create policy "profiles update self"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "families read members" on public.families;
create policy "families read members"
  on public.families for select to authenticated
  using (public.is_family_member(id));

drop policy if exists "families update admins" on public.families;
create policy "families update admins"
  on public.families for update to authenticated
  using (public.is_family_admin(id))
  with check (public.is_family_admin(id));

drop policy if exists "family_access read family" on public.family_access;
create policy "family_access read family"
  on public.family_access for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "family_access manage admins" on public.family_access;
create policy "family_access manage admins"
  on public.family_access for all to authenticated
  using (public.is_family_admin(family_id))
  with check (public.is_family_admin(family_id));

drop policy if exists "categories read family" on public.categories;
create policy "categories read family"
  on public.categories for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "categories manage admins" on public.categories;
create policy "categories manage admins"
  on public.categories for all to authenticated
  using (public.is_family_admin(family_id))
  with check (public.is_family_admin(family_id));

drop policy if exists "family_members read family" on public.family_members;
create policy "family_members read family"
  on public.family_members for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "family_members manage admins" on public.family_members;
create policy "family_members manage admins"
  on public.family_members for all to authenticated
  using (public.is_family_admin(family_id))
  with check (public.is_family_admin(family_id));

drop policy if exists "member_reminders read family" on public.member_reminders;
create policy "member_reminders read family"
  on public.member_reminders for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "member_reminders manage admins" on public.member_reminders;
create policy "member_reminders manage admins"
  on public.member_reminders for all to authenticated
  using (public.is_family_admin(family_id))
  with check (public.is_family_admin(family_id));

drop policy if exists "birthday recipients read family" on public.member_birthday_recipients;
create policy "birthday recipients read family"
  on public.member_birthday_recipients for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "birthday recipients manage admins" on public.member_birthday_recipients;
create policy "birthday recipients manage admins"
  on public.member_birthday_recipients for all to authenticated
  using (public.is_family_admin(family_id))
  with check (public.is_family_admin(family_id));

drop policy if exists "relatives read family" on public.relatives;
create policy "relatives read family"
  on public.relatives for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "relatives manage admins" on public.relatives;
drop policy if exists "relatives insert members" on public.relatives;
create policy "relatives insert members"
  on public.relatives for insert to authenticated
  with check (
    public.is_family_member(family_id)
    and created_by = auth.uid()
  );

drop policy if exists "relatives update family" on public.relatives;
create policy "relatives update family"
  on public.relatives for update to authenticated
  using (public.is_family_member(family_id))
  with check (public.is_family_member(family_id));

drop policy if exists "relatives delete family" on public.relatives;
create policy "relatives delete family"
  on public.relatives for delete to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "family settings read family" on public.family_settings;
create policy "family settings read family"
  on public.family_settings for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "family settings manage admins" on public.family_settings;
create policy "family settings manage admins"
  on public.family_settings for all to authenticated
  using (public.is_family_admin(family_id))
  with check (public.is_family_admin(family_id));

drop policy if exists "medical records read family" on public.medical_records;
create policy "medical records read family"
  on public.medical_records for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "medical records insert contributors" on public.medical_records;
create policy "medical records insert contributors"
  on public.medical_records for insert to authenticated
  with check (
    public.is_family_contributor(family_id)
    and created_by = auth.uid()
  );

drop policy if exists "medical records update owner or admin" on public.medical_records;
create policy "medical records update owner or admin"
  on public.medical_records for update to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  )
  with check (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "medical records delete owner or admin" on public.medical_records;
create policy "medical records delete owner or admin"
  on public.medical_records for delete to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "growth likes read family" on public.growth_moment_likes;
create policy "growth likes read family"
  on public.growth_moment_likes for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "growth likes insert self" on public.growth_moment_likes;
create policy "growth likes insert self"
  on public.growth_moment_likes for insert to authenticated
  with check (public.is_family_member(family_id) and user_id = auth.uid());

drop policy if exists "growth likes delete self" on public.growth_moment_likes;
create policy "growth likes delete self"
  on public.growth_moment_likes for delete to authenticated
  using (public.is_family_member(family_id) and user_id = auth.uid());

drop policy if exists "growth comments read family" on public.growth_moment_comments;
create policy "growth comments read family"
  on public.growth_moment_comments for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "growth comments insert self" on public.growth_moment_comments;
create policy "growth comments insert self"
  on public.growth_moment_comments for insert to authenticated
  with check (public.is_family_member(family_id) and user_id = auth.uid());

drop policy if exists "growth comments delete owner or admin" on public.growth_moment_comments;
create policy "growth comments delete owner or admin"
  on public.growth_moment_comments for delete to authenticated
  using (
    public.is_family_member(family_id)
    and (user_id = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "growth moments read family" on public.growth_moments;
create policy "growth moments read family"
  on public.growth_moments for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "growth moments insert contributors" on public.growth_moments;
create policy "growth moments insert contributors"
  on public.growth_moments for insert to authenticated
  with check (
    public.is_family_contributor(family_id)
    and created_by = auth.uid()
  );

drop policy if exists "growth moments update owner or admin" on public.growth_moments;
create policy "growth moments update owner or admin"
  on public.growth_moments for update to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  )
  with check (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "growth moments delete owner or admin" on public.growth_moments;
create policy "growth moments delete owner or admin"
  on public.growth_moments for delete to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "growth records read family" on public.growth_records;
create policy "growth records read family"
  on public.growth_records for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "growth records insert contributors" on public.growth_records;
create policy "growth records insert contributors"
  on public.growth_records for insert to authenticated
  with check (
    public.is_family_contributor(family_id)
    and created_by = auth.uid()
  );

drop policy if exists "growth records update owner or admin" on public.growth_records;
create policy "growth records update owner or admin"
  on public.growth_records for update to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  )
  with check (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "growth records delete owner or admin" on public.growth_records;
create policy "growth records delete owner or admin"
  on public.growth_records for delete to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "child health dismissals read family" on public.child_health_dismissals;
create policy "child health dismissals read family"
  on public.child_health_dismissals for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "child health dismissals insert family" on public.child_health_dismissals;
create policy "child health dismissals insert family"
  on public.child_health_dismissals for insert to authenticated
  with check (public.is_family_member(family_id));

drop policy if exists "child health dismissals delete family" on public.child_health_dismissals;
create policy "child health dismissals delete family"
  on public.child_health_dismissals for delete to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "child health read family" on public.child_health_events;
create policy "child health read family"
  on public.child_health_events for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "child health insert contributors" on public.child_health_events;
create policy "child health insert contributors"
  on public.child_health_events for insert to authenticated
  with check (
    public.is_family_contributor(family_id)
    and created_by = auth.uid()
  );

drop policy if exists "child health update owner or admin" on public.child_health_events;
create policy "child health update owner or admin"
  on public.child_health_events for update to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  )
  with check (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "child health delete owner or admin" on public.child_health_events;
create policy "child health delete owner or admin"
  on public.child_health_events for delete to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "assets read family" on public.assets;
create policy "assets read family"
  on public.assets for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "assets insert contributors" on public.assets;
create policy "assets insert contributors"
  on public.assets for insert to authenticated
  with check (
    public.is_family_contributor(family_id)
    and created_by = auth.uid()
    and public.asset_refs_valid(family_id, owner_member_id, category_id, source, storage_path)
  );

drop policy if exists "assets update owner or admin" on public.assets;
create policy "assets update owner or admin"
  on public.assets for update to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  )
  with check (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
    and public.asset_refs_valid(family_id, owner_member_id, category_id, source, storage_path)
  );

drop policy if exists "assets delete owner or admin" on public.assets;
create policy "assets delete owner or admin"
  on public.assets for delete to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = auth.uid() or public.is_family_admin(family_id))
  );

drop policy if exists "invites manage admins" on public.family_invites;
create policy "invites manage admins"
  on public.family_invites for all to authenticated
  using (public.is_family_admin(family_id))
  with check (public.is_family_admin(family_id) and invited_by = auth.uid());

drop policy if exists "activity read family" on public.activity_log;
create policy "activity read family"
  on public.activity_log for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "activity insert members" on public.activity_log;
create policy "activity insert members"
  on public.activity_log for insert to authenticated
  with check (public.is_family_member(family_id) and actor = auth.uid());

drop policy if exists "notes read family" on public.notes;
create policy "notes read family"
  on public.notes for select to authenticated
  using (public.is_family_member(family_id));

drop policy if exists "notes insert contributors" on public.notes;
create policy "notes insert contributors"
  on public.notes for insert to authenticated
  with check (public.is_family_contributor(family_id) and created_by = auth.uid());

drop policy if exists "notes update owner or admin" on public.notes;
create policy "notes update owner or admin"
  on public.notes for update to authenticated
  using (public.is_family_member(family_id) and (created_by = auth.uid() or public.is_family_admin(family_id)))
  with check (public.is_family_member(family_id) and (created_by = auth.uid() or public.is_family_admin(family_id)));

drop policy if exists "notes delete owner or admin" on public.notes;
create policy "notes delete owner or admin"
  on public.notes for delete to authenticated
  using (public.is_family_member(family_id) and (created_by = auth.uid() or public.is_family_admin(family_id)));

drop policy if exists "push_bindings read self" on public.push_bindings;
drop policy if exists "push_bindings insert self" on public.push_bindings;
drop policy if exists "push_bindings update self" on public.push_bindings;
drop policy if exists "push_bindings delete self" on public.push_bindings;

drop policy if exists "push_bindings read admins" on public.push_bindings;
create policy "push_bindings read admins"
  on public.push_bindings for select to authenticated
  using (public.is_family_admin(family_id));

drop policy if exists "push_bindings manage admins" on public.push_bindings;
create policy "push_bindings manage admins"
  on public.push_bindings for all to authenticated
  using (public.is_family_admin(family_id))
  with check (public.is_family_admin(family_id));

-- ---------- Data API grants ----------
-- 新版 Supabase 项目不会自动把 public 的表暴露给 Data API，
-- 必须显式授权。行级可见性仍由上面的 RLS 策略决定。

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;

-- Edge Functions 以 service_role 身份读写（绕过 RLS，但仍需表级授权）。
-- 定时推送函数会读取 push_bindings / notes / member_reminders / assets 等表。
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;

-- 推送记录只给 service_role（Edge Function）使用，客户端不可见。
revoke all on public.reminder_deliveries from anon, authenticated;
grant all on public.reminder_deliveries to service_role;
grant usage, select on sequence public.reminder_deliveries_id_seq to service_role;

-- ---------- Storage: static site ----------
-- 前端静态文件。公开桶，但 HTML 由 site Edge Function 代理输出，
-- 因为 Storage 会把 HTML 以 text/plain 返回。

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site', 'site', true, null, null)
on conflict (id) do update
set public = true;

-- ---------- Storage: encrypted vault ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vault', 'vault', false, 104857600, null)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit;

drop policy if exists "vault read family" on storage.objects;
create policy "vault read family"
  on storage.objects for select to authenticated
  using (bucket_id = 'vault' and public.is_family_member_folder(name));

drop policy if exists "vault insert contributors" on storage.objects;
create policy "vault insert contributors"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'vault'
    and public.is_family_contributor_folder(name)
    and split_part(name, '/', 2) = auth.uid()::text
  );

-- Admins may clean any family object. Contributors may remove their own
-- ciphertext (second path segment = uploader uid), which keeps the
-- compensating cleanup in vault.js usable if metadata insert is rejected.
drop policy if exists "vault delete admins" on storage.objects;
create policy "vault delete admins"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'vault'
    and public.is_family_member_folder(name)
    and (
      public.is_family_admin_folder(name)
      or split_part(name, '/', 2) = auth.uid()::text
    )
  );

-- ---------- Storage: plain files (unencrypted) ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 104857600, null)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit;

drop policy if exists "files read family" on storage.objects;
create policy "files read family"
  on storage.objects for select to authenticated
  using (bucket_id = 'files' and public.is_family_member_folder(name));

drop policy if exists "files insert contributors" on storage.objects;
create policy "files insert contributors"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'files'
    and public.is_family_contributor_folder(name)
    and split_part(name, '/', 2) = auth.uid()::text
  );

drop policy if exists "files delete admins" on storage.objects;
create policy "files delete admins"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'files'
    and public.is_family_member_folder(name)
    and (
      public.is_family_admin_folder(name)
      or split_part(name, '/', 2) = auth.uid()::text
    )
  );

-- 说明：Supabase Free 计划总存储为 1 GB，需在 Dashboard 监控；
-- 单个加密包 / 普通文件限制 100 MB，由 bucket 与前端共同校验。
