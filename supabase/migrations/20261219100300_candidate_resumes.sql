begin;

create table public.candidate_resumes (
  candidate_id uuid primary key references public.candidates(id) on delete cascade,
  extracted_text text not null check (char_length(extracted_text) between 1 and 30000),
  summary jsonb not null check (jsonb_typeof(summary) = 'object'),
  filename text not null check (char_length(filename) between 1 and 255),
  byte_size integer not null check (byte_size between 1 and 5242880),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.candidate_resumes enable row level security;
revoke all on public.candidate_resumes from public, anon, authenticated;
grant select, insert, update, delete on public.candidate_resumes to service_role;

commit;
