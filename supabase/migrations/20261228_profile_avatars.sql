-- Run once in Supabase SQL Editor to enable profile photo uploads for an existing project.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', true, 2097152, array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Profile avatars are public" on storage.objects;
create policy "Profile avatars are public" on storage.objects for select to anon, authenticated
  using (bucket_id = 'profile-avatars');
drop policy if exists "Users upload their own profile avatar" on storage.objects;
create policy "Users upload their own profile avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users update their own profile avatar" on storage.objects;
create policy "Users update their own profile avatar" on storage.objects for update to authenticated
  using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users delete their own profile avatar" on storage.objects;
create policy "Users delete their own profile avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
