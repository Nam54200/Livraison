create table if not exists public.courses (
  id text primary key,
  title text not null,
  remark text not null default '',
  urgent boolean not null default false,
  period text not null default 'matin' check (period in ('matin', 'apres_midi')),
  status text not null default 'a_faire' check (status in ('a_faire', 'en_cours', 'termine')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  started_at timestamptz null,
  completed_at timestamptz null
);

alter table public.courses enable row level security;

create index if not exists courses_period_status_idx
  on public.courses (period, status, created_at desc);

create or replace function public.set_courses_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists courses_set_updated_at on public.courses;

create trigger courses_set_updated_at
  before update on public.courses
  for each row
  execute function public.set_courses_updated_at();
