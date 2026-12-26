-- Web-push obavijesti: VAPID ključevi (generira ih aplikacija pri prvom korištenju), pretplate i dnevni dnevnik slanja
create table if not exists push_config (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null
);
create table if not exists push_subs (
  endpoint text primary key,
  user_id uuid not null references users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on push_subs(user_id);
create table if not exists push_log (
  kind text not null,
  day date not null,
  sent int not null default 0,
  failed int not null default 0,
  at timestamptz not null default now(),
  primary key (kind, day)
);
