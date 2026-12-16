begin;

alter table public.links
  alter column text drop default,
  alter column text set not null,
  alter column tags set default '{}'::text[],
  drop constraint if exists links_text_check,
  drop constraint if exists links_tags_check,
  drop constraint if exists links_tags_count_1_to_4,
  add constraint links_text_check
    check (text ~ '[^[:space:]]' and char_length(text) <= 2000),
  add constraint links_tags_check
    check (cardinality(tags) <= 4);

commit;
