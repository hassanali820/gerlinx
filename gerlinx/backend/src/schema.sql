-- Applied by the backend on every start (idempotent).

create table if not exists users (
  id               uuid primary key default gen_random_uuid(),
  email            text not null unique,
  password_hash    text not null,
  full_name        text not null,
  date_of_birth    date not null,
  city             text not null,
  mobile_number    text not null,
  reset_token_hash text,
  reset_expires_at timestamptz,
  created_at       timestamptz not null default now()
);

create table if not exists exam_attempts (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references users(id) on delete cascade,
  stripe_session_id text unique,
  paid              boolean not null default false,
  completed         boolean not null default false,
  grading_locked    boolean not null default false,  -- stops double submission while grading
  questions         jsonb,
  total_score       integer,
  passed            boolean,
  cefr_level        text,
  evaluation        jsonb,
  created_at        timestamptz not null default now(),
  started_at        timestamptz,
  completed_at      timestamptz
);

create index if not exists exam_attempts_user_idx on exam_attempts(user_id);

-- Admin panel: a fixed roll number per student, and what each payment actually was.
alter table users add column if not exists roll_number bigserial;
create unique index if not exists users_roll_number_idx on users(roll_number);
alter table exam_attempts add column if not exists paid_at timestamptz;
alter table exam_attempts add column if not exists amount_cents integer;
alter table exam_attempts add column if not exists currency text;
create index if not exists exam_attempts_created_idx on exam_attempts(created_at desc);

-- Admins log in on the normal login page; this flag decides who sees the admin panel.
alter table users add column if not exists is_admin boolean not null default false;

-- When grading started, so a lock left behind by a crash or restart can expire.
alter table exam_attempts add column if not exists grading_locked_at timestamptz;

-- Admin-editable settings (payment price, methods, on/off). One JSON value per key.
create table if not exists settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- Payment details per attempt. card = Stripe; easypaisa / jazzcash = manual transfer the admin verifies.
alter table exam_attempts add column if not exists payment_method   text;        -- card | easypaisa | jazzcash
alter table exam_attempts add column if not exists payment_status   text;        -- manual only: pending | approved | rejected
alter table exam_attempts add column if not exists amount_eur_cents integer;     -- value in EUR (PKR converted at the rate of the day)
alter table exam_attempts add column if not exists payer_number     text;        -- sender's Easypaisa / JazzCash number
alter table exam_attempts add column if not exists transaction_ref  text;        -- transaction ID (TID) from the payment SMS
alter table exam_attempts add column if not exists review_note      text;        -- reason shown to the candidate on rejection
alter table exam_attempts add column if not exists submitted_at     timestamptz;
alter table exam_attempts add column if not exists reviewed_at      timestamptz;
update exam_attempts set payment_method = 'card' where payment_method is null;
-- The same transaction ID cannot be used for two tests (unless the earlier one was rejected).
create unique index if not exists exam_attempts_txref_idx
  on exam_attempts(payment_method, lower(transaction_ref))
  where transaction_ref is not null and payment_status <> 'rejected';
create index if not exists exam_attempts_pending_idx on exam_attempts(payment_status) where payment_status = 'pending';

-- Optional screenshot of a manual payment, kept apart so attempt queries stay small.
create table if not exists payment_proofs (
  attempt_id uuid primary key references exam_attempts(id) on delete cascade,
  mime       text not null,
  data       bytea not null
);
