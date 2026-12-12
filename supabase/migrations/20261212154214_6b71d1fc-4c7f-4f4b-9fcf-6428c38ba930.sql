-- Uma curtida por vídeo e dispositivo, inclusive para registros antigos.
CREATE UNIQUE INDEX IF NOT EXISTS video_likes_video_device_unique
ON public.video_likes (video_id, COALESCE(device_id, user_identifier));

-- Escrita pública limitada a dados válidos e vídeos ativos.
CREATE POLICY "public_insert_valid_video_likes"
ON public.video_likes FOR INSERT
TO anon, authenticated
WITH CHECK (
  device_id IS NOT NULL
  AND device_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND user_identifier IS NULL
  AND EXISTS (
    SELECT 1 FROM public.videos
    WHERE videos.id = video_likes.video_id
      AND videos.is_active = true
  )
);

-- A função pública passa a obedecer às permissões do chamador.
CREATE OR REPLACE FUNCTION public.like_video(_video_id uuid, _device_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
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

  INSERT INTO public.video_likes (video_id, device_id)
  VALUES (_video_id, _device_id)
  ON CONFLICT DO NOTHING;
END;
$$;

-- O contador é mantido por gatilho interno, sem função pública privilegiada.
CREATE OR REPLACE FUNCTION public.sync_video_likes_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.videos
    SET likes_count = COALESCE(likes_count, 0) + 1
    WHERE id = NEW.video_id;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    UPDATE public.videos
    SET likes_count = GREATEST(COALESCE(likes_count, 0) - 1, 0)
    WHERE id = OLD.video_id;
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS sync_video_likes_count_trigger ON public.video_likes;
CREATE TRIGGER sync_video_likes_count_trigger
AFTER INSERT OR DELETE ON public.video_likes
FOR EACH ROW EXECUTE FUNCTION public.sync_video_likes_count();

-- A remoção não atualiza mais o contador diretamente: o gatilho faz isso uma vez.
CREATE OR REPLACE FUNCTION public.unlike_video(_video_id uuid, _device_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF _video_id IS NULL
     OR _device_id IS NULL
     OR _device_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'invalid input';
  END IF;

  DELETE FROM public.video_likes
  WHERE video_id = _video_id
    AND (device_id = _device_id OR user_identifier = _device_id);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_video_likes_count() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.like_video(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.unlike_video(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.like_video(uuid, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unlike_video(uuid, text) TO anon, authenticated, service_role;