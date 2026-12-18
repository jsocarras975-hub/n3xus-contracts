-- N3xUs Contracts schema (Neon Postgres)
-- Run once against a dedicated Neon project:
--   psql "$DATABASE_URL" -f db/schema.sql
-- or paste into the Neon SQL editor.

create extension if not exists pgcrypto;

create table if not exists envelopes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  client_name text not null,
  project_name text not null,
  fee_cents integer not null check (fee_cents >= 0),
  currency text not null default 'USD',
  message text,
  status text not null default 'draft'
    check (status in ('draft','sent','viewed','signed','expired','declined','voided')),
  expires_at timestamptz not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists signers (
  id uuid primary key default gen_random_uuid(),
  envelope_id uuid not null references envelopes(id) on delete cascade,
  name text not null,
  email text not null,
  role text not null default 'client',
  signing_order integer not null default 1,
  status text not null default 'pending'
    check (status in ('pending','viewed','signed','declined')),
  consent_at timestamptz,
  consent_text_version text,
  viewed_at timestamptz,
  signed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists signers_envelope_idx on signers(envelope_id);

-- Signature / initials / date / text fields placed on the document.
-- x/y/width/height are normalized 0..1 coordinates on the given page.
create table if not exists fields (
  id uuid primary key default gen_random_uuid(),
  envelope_id uuid not null references envelopes(id) on delete cascade,
  signer_id uuid not null references signers(id) on delete cascade,
  type text not null check (type in ('signature','initials','date','text')),
  label text not null,
  page integer not null default 1,
  x double precision not null default 0.1,
  y double precision not null default 0.1,
  width double precision not null default 0.35,
  height double precision not null default 0.08,
  required boolean not null default true,
  value text,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists fields_envelope_idx on fields(envelope_id);

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  envelope_id uuid not null references envelopes(id) on delete cascade,
  kind text not null check (kind in ('original','signed')),
  -- Private Vercel Blob location. Null when Blob is not configured;
  -- the built-in agreement can be regenerated from envelope data.
  blob_url text,
  blob_pathname text,
  sha256 text not null,
  size_bytes integer not null,
  created_at timestamptz not null default now()
);
create index if not exists documents_envelope_idx on documents(envelope_id);

-- Only the SHA-256 hash of a signing token is ever stored.
create table if not exists signing_tokens (
  id uuid primary key default gen_random_uuid(),
  envelope_id uuid not null references envelopes(id) on delete cascade,
  signer_id uuid not null references signers(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists signing_tokens_hash_idx on signing_tokens(token_hash);

-- Append-only audit trail: one row per event, never updated or deleted.
create table if not exists audit_events (
  id uuid primary key default gen_random_uuid(),
  envelope_id uuid not null references envelopes(id) on delete cascade,
  signer_id uuid references signers(id) on delete set null,
  event text not null
    check (event in ('created','sent','viewed','consented','signed','completed','declined','expired','voided','reminder_sent')),
  ip_address text,
  user_agent text,
  document_sha256 text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_events_envelope_idx on audit_events(envelope_id, created_at);

create or replace function forbid_audit_mutation() returns trigger as $$
begin
  raise exception 'audit_events is append-only';
end;
$$ language plpgsql;

drop trigger if exists audit_events_no_update on audit_events;
create trigger audit_events_no_update
  before update or delete on audit_events
  for each row execute function forbid_audit_mutation();
