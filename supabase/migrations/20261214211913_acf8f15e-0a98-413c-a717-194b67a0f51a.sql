DROP POLICY IF EXISTS albums_public_read ON public.albums;
DROP POLICY IF EXISTS public_read_albums ON public.albums;
CREATE POLICY albums_public_read ON public.albums FOR SELECT TO anon, authenticated USING (is_active = true AND (publish_at IS NULL OR publish_at <= now()) AND (expire_at IS NULL OR expire_at > now()));
DROP POLICY IF EXISTS photos_public_read ON public.photos;
DROP POLICY IF EXISTS public_read_photos ON public.photos;
CREATE POLICY photos_public_read ON public.photos FOR SELECT TO anon, authenticated USING (is_active = true AND (publish_at IS NULL OR publish_at <= now()));
DROP POLICY IF EXISTS videos_public_read ON public.videos;
DROP POLICY IF EXISTS public_read_videos ON public.videos;
CREATE POLICY videos_public_read ON public.videos FOR SELECT TO anon, authenticated USING (is_active = true AND (publish_at IS NULL OR publish_at <= now()));
-- Item URLs must not bypass the parent album's visibility.
DROP POLICY IF EXISTS album_items_public_read ON public.album_items;
DROP POLICY IF EXISTS public_read_album_items ON public.album_items;
CREATE POLICY album_items_public_read ON public.album_items FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM public.albums a WHERE a.id = album_items.album_id AND a.is_active = true AND (a.publish_at IS NULL OR a.publish_at <= now()) AND (a.expire_at IS NULL OR a.expire_at > now())));
-- Existing authenticated administrator ALL policies remain unchanged.
DO $test$
DECLARE
  a uuid[] := ARRAY[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  p uuid[] := ARRAY[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  v uuid[] := ARRAY[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  admin_id uuid;
  original_role text := current_user;
  role_name text;
  n integer;
BEGIN
  SELECT user_id INTO admin_id FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  IF admin_id IS NULL THEN RAISE EXCEPTION 'Admin visibility test requires an existing administrator'; END IF;
  BEGIN
    INSERT INTO public.albums(id, title, is_active, publish_at, expire_at) VALUES
      (a[1], 'RLS test published', true, now() - interval '1 day', now() + interval '1 day'),
      (a[2], 'RLS test inactive', false, NULL, NULL),
      (a[3], 'RLS test future', true, now() + interval '1 day', NULL),
      (a[4], 'RLS test expired', true, NULL, now() - interval '1 day');
    INSERT INTO public.album_items(album_id, media_type, source_type, media_url)
      SELECT unnest(a), 'photo', 'upload', 'rls-test';
    INSERT INTO public.photos(id, title, is_active, publish_at) VALUES
      (p[1], 'RLS test published', true, NULL),
      (p[2], 'RLS test inactive', false, NULL),
      (p[3], 'RLS test future', true, now() + interval '1 day');
    INSERT INTO public.videos(id, title, is_active, publish_at) VALUES
      (v[1], 'RLS test published', true, NULL),
      (v[2], 'RLS test inactive', false, NULL),
      (v[3], 'RLS test future', true, now() + interval '1 day');
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '{}', true);
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      EXECUTE format('SET LOCAL ROLE %I', role_name);
      SELECT count(*) INTO n FROM public.albums WHERE id = ANY(a);
      IF n <> 1 THEN RAISE EXCEPTION '% sees % albums, expected 1', role_name, n; END IF;
      SELECT count(*) INTO n FROM public.album_items WHERE album_id = ANY(a);
      IF n <> 1 THEN RAISE EXCEPTION '% sees % album items, expected 1', role_name, n; END IF;
      SELECT count(*) INTO n FROM public.photos WHERE id = ANY(p);
      IF n <> 1 THEN RAISE EXCEPTION '% sees % photos, expected 1', role_name, n; END IF;
      SELECT count(*) INTO n FROM public.videos WHERE id = ANY(v);
      IF n <> 1 THEN RAISE EXCEPTION '% sees % videos, expected 1', role_name, n; END IF;
      EXECUTE format('SET LOCAL ROLE %I', original_role);
    END LOOP;
    PERFORM set_config('request.jwt.claim.sub', admin_id::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id)::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO n FROM public.albums WHERE id = ANY(a);
    IF n <> 4 THEN RAISE EXCEPTION 'Admin cannot read hidden albums'; END IF;
    SELECT count(*) INTO n FROM public.album_items WHERE album_id = ANY(a);
    IF n <> 4 THEN RAISE EXCEPTION 'Admin cannot read hidden album items'; END IF;
    SELECT count(*) INTO n FROM public.photos WHERE id = ANY(p);
    IF n <> 3 THEN RAISE EXCEPTION 'Admin cannot read hidden photos'; END IF;
    SELECT count(*) INTO n FROM public.videos WHERE id = ANY(v);
    IF n <> 3 THEN RAISE EXCEPTION 'Admin cannot read hidden videos'; END IF;
    RAISE EXCEPTION SQLSTATE 'ZX001' USING MESSAGE = 'Visibility tests passed; rollback fixtures';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN
    RAISE NOTICE 'PASS: visitors and regular users see only published media; administrators see all fixtures';
  END;
END
$test$;