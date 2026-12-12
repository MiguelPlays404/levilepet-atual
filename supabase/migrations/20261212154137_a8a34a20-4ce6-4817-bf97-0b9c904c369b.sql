-- Configuração publicada: somente o registro público conhecido fica acessível.
DROP POLICY IF EXISTS "public_read_site_config" ON public.site_config;
DROP POLICY IF EXISTS "site_config_public_read" ON public.site_config;
CREATE POLICY "public_read_published_site_config"
ON public.site_config FOR SELECT
TO anon, authenticated
USING (id = '79a8c4b8-3cd0-4d6c-8c42-e489275dde57'::uuid);

-- Conteúdo de transporte: somente o registro público conhecido fica acessível.
DROP POLICY IF EXISTS "public_read_transporte_content" ON public.transporte_content;
DROP POLICY IF EXISTS "transporte_content_public_read" ON public.transporte_content;
CREATE POLICY "public_read_published_transporte_content"
ON public.transporte_content FOR SELECT
TO anon, authenticated
USING (id = '3e939c25-621e-4916-8519-d6f00ba26238'::uuid);

-- O guia é gerenciado apenas no painel e não possui consumo público no site.
DROP POLICY IF EXISTS "guia_articles_public_read" ON public.guia_articles;
DROP POLICY IF EXISTS "public_read_guia_articles" ON public.guia_articles;

-- Visitantes só podem ler vagas ativas.
DROP POLICY IF EXISTS "public_read_vagas" ON public.vagas;
DROP POLICY IF EXISTS "vagas_public_read" ON public.vagas;
CREATE POLICY "public_read_active_vagas"
ON public.vagas FOR SELECT
TO anon, authenticated
USING (is_active = true);

-- Visitantes só podem ler destaques ativos, publicados e não expirados.
DROP POLICY IF EXISTS "hoje_no_le_ville_public_read" ON public.hoje_no_le_ville;
DROP POLICY IF EXISTS "public_read_hoje_no_le_ville" ON public.hoje_no_le_ville;
CREATE POLICY "public_read_visible_hoje_no_le_ville"
ON public.hoje_no_le_ville FOR SELECT
TO anon, authenticated
USING (
  is_active = true
  AND published_at IS NOT NULL
  AND published_at <= now()
  AND (expires_at IS NULL OR expires_at > now())
);

-- Curtidas não expõem mais identificadores nem aceitam escrita direta de visitantes.
DROP POLICY IF EXISTS "public_insert_video_likes" ON public.video_likes;
DROP POLICY IF EXISTS "public_read_video_likes" ON public.video_likes;
DROP POLICY IF EXISTS "video_likes_anon_insert" ON public.video_likes;
DROP POLICY IF EXISTS "video_likes_public_read" ON public.video_likes;
DROP POLICY IF EXISTS "admin_delete_video_likes" ON public.video_likes;
CREATE POLICY "admin_manage_video_likes"
ON public.video_likes FOR ALL
TO authenticated
USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')))
WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
REVOKE SELECT, INSERT ON public.video_likes FROM anon;

-- Registra uma curtida validada e mantém o contador no banco, de forma atômica.
CREATE OR REPLACE FUNCTION public.like_video(_video_id uuid, _device_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_like_id uuid;
BEGIN
  IF _video_id IS NULL
     OR _device_id IS NULL
     OR _device_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'invalid input';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.videos
    WHERE id = _video_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'video unavailable';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(_video_id::text || ':' || _device_id, 0)
  );

  SELECT id INTO v_like_id
  FROM public.video_likes
  WHERE video_id = _video_id
    AND (device_id = _device_id OR user_identifier = _device_id)
  LIMIT 1;

  IF v_like_id IS NOT NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.video_likes (video_id, device_id)
  VALUES (_video_id, _device_id);

  UPDATE public.videos
  SET likes_count = COALESCE(likes_count, 0) + 1
  WHERE id = _video_id;
END;
$$;

-- Remove somente a curtida do dispositivo informado e ajusta o contador.
CREATE OR REPLACE FUNCTION public.unlike_video(_video_id uuid, _device_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_like_id uuid;
BEGIN
  IF _video_id IS NULL
     OR _device_id IS NULL
     OR _device_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'invalid input';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(_video_id::text || ':' || _device_id, 0)
  );

  DELETE FROM public.video_likes
  WHERE video_id = _video_id
    AND (device_id = _device_id OR user_identifier = _device_id)
  RETURNING id INTO v_like_id;

  IF v_like_id IS NOT NULL THEN
    UPDATE public.videos
    SET likes_count = GREATEST(COALESCE(likes_count, 0) - 1, 0)
    WHERE id = _video_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.like_video(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.unlike_video(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.like_video(uuid, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unlike_video(uuid, text) TO anon, authenticated, service_role;