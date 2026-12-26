-- Multilingual expansion: allow all 11 Sarvam-supported languages in the
-- tables that store an app language code.
-- Supported codes: hi, en, bn, gu, kn, ml, mr, od, pa, ta, te.

alter table public.quiz_bank
  drop constraint if exists quiz_bank_language_check;
alter table public.quiz_bank
  add constraint quiz_bank_language_check
  check (language in ('hi', 'en', 'bn', 'gu', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te'));

alter table public.word_cache
  drop constraint if exists word_cache_language_check;
alter table public.word_cache
  add constraint word_cache_language_check
  check (language in ('hi', 'en', 'bn', 'gu', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te'));

alter table public.custom_passages
  drop constraint if exists custom_passages_lang_check;
alter table public.custom_passages
  add constraint custom_passages_lang_check
  check (lang in ('hi', 'en', 'bn', 'gu', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te'));
