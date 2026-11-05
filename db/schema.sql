create table if not exists plans (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  place text,
  starts_at timestamptz not null,
  deadline timestamptz not null,
  min_people int not null check (min_people between 2 and 30),
  organiser_name text not null,
  manage_token text not null,
  from_slug text,
  created_at timestamptz not null default now()
);

create table if not exists responses (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references plans(id) on delete cascade,
  name text not null,
  name_key text not null,
  answer text not null check (answer in ('yes','maybe','no')),
  client_id text not null,
  updated_at timestamptz not null default now(),
  unique (plan_id, name_key),
  unique (plan_id, client_id)
);

-- The app talks to these tables only from the server with the service key.
alter table plans enable row level security;
alter table responses enable row level security;
