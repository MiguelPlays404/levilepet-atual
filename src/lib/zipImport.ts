import JSZip from "jszip";
import { supabase } from "@/integrations/supabase/client";
import { invalidateCache } from "@/lib/dataCache";
import { logAudit } from "@/lib/audit";
import { aspectToOrientation, type AspectRatio } from "@/components/AspectRatioPicker";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const STORAGE_BUCKET = "levillepet-media";

export interface LocationOption {
  key: string;
  label: string;
}

export const PHOTO_LOCATIONS: LocationOption[] = [
  { key: "galeria", label: "Galeria Geral" },
  { key: "home", label: "Momentos da Home" },
  { key: "hotelzinho", label: "Hotelzinho" },
  { key: "conhecer", label: "Venha Nos Conhecer" },
  { key: "transporte", label: "🚐 Transporte" },
  { key: "destaques_home", label: "⭐ Destaques Home" },
  { key: "destaques_hotel", label: "⭐ Destaques Hotelzinho" },
];

export const ALL_PHOTO_LOCATION_KEYS: string[] = PHOTO_LOCATIONS.map((l) => l.key);

export const VIDEO_LOCATIONS: LocationOption[] = [
  { key: "geral", label: "Geral" },
  { key: "home", label: "Destaque na Home" },
  { key: "hotelzinho", label: "Hotelzinho" },
  { key: "conhecer", label: "Venha Nos Conhecer" },
  { key: "transporte", label: "Transporte" },
];

export const ALL_VIDEO_LOCATION_KEYS: string[] = VIDEO_LOCATIONS.map((l) => l.key);

export const PHOTO_MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
};

export const VIDEO_MIME_BY_EXT: Record<string, string> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  m4v: "video/x-m4v",
  ogg: "video/ogg",
  ogv: "video/ogg",
};

export type ZipMediaKind = "photo" | "video" | "ignored";

export interface ZipMediaEntry {
  path: string;
  fileName: string;
  ext: string;
  mime: string;
  kind: "photo" | "video";
  entry: JSZip.JSZipObject;
}

export interface ZipInspectionResult {
  zip: JSZip;
  photos: ZipMediaEntry[];
  videos: ZipMediaEntry[];
  ignored: string[];
}

export function primaryPhotoCategory(locations: string[]): string {
  return locations.find((l) => l !== "home") || "galeria";
}

export function primaryVideoCategory(locations: string[]): string {
  return locations.find((l) => l !== "home") || "geral";
}

/** Ignora diretórios, metadados do macOS (__MACOSX, ._*) e arquivos ocultos do sistema. */
export function shouldIgnoreZipEntry(path: string, isDir: boolean): boolean {
  if (isDir) return true;
  const normalized = path.replace(/\\/g, "/");
  const segments = normalized.split("/").filter(Boolean);
  if (segments.length === 0) return true;

  if (segments.some((seg) => seg === "__MACOSX")) return true;

  const fileName = segments[segments.length - 1];
  const lower = fileName.toLowerCase();
  if (fileName.startsWith("._") || fileName.startsWith(".")) return true;
  if (lower === "thumbs.db" || lower === "desktop.ini") return true;

  return false;
}

/** Classifica um arquivo dentro do ZIP como foto, vídeo ou ignorado pela extensão. */
export function classifyZipFile(path: string): {
  kind: ZipMediaKind;
  ext: string;
  mime: string;
  fileName: string;
} {
  const normalized = path.replace(/\\/g, "/");
  const segments = normalized.split("/").filter(Boolean);
  const fileName = segments[segments.length - 1] || normalized;

  if (shouldIgnoreZipEntry(normalized, false)) {
    return { kind: "ignored", ext: "", mime: "", fileName };
  }

  const dotIdx = fileName.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === fileName.length - 1) {
    return { kind: "ignored", ext: "", mime: "", fileName };
  }

  const ext = fileName.slice(dotIdx + 1).toLowerCase();
  if (PHOTO_MIME_BY_EXT[ext]) {
    return { kind: "photo", ext, mime: PHOTO_MIME_BY_EXT[ext], fileName };
  }
  if (VIDEO_MIME_BY_EXT[ext]) {
    return { kind: "video", ext, mime: VIDEO_MIME_BY_EXT[ext], fileName };
  }

  return { kind: "ignored", ext, mime: "", fileName };
}

/**
 * Lê apenas o índice do ZIP (sem extrair os blobs para a memória) e separa
 * fotos, vídeos e arquivos ignorados.
 */
export async function inspectZipArchive(file: File | Blob | ArrayBuffer | Uint8Array): Promise<ZipInspectionResult> {
  const zip = await JSZip.loadAsync(file);
  const photos: ZipMediaEntry[] = [];
  const videos: ZipMediaEntry[] = [];
  const ignored: string[] = [];

  const entries = Object.values(zip.files).sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (shouldIgnoreZipEntry(entry.name, entry.dir)) {
      if (!entry.dir) ignored.push(entry.name);
      continue;
    }

    const classified = classifyZipFile(entry.name);
    if (classified.kind === "photo") {
      photos.push({
        path: entry.name,
        fileName: classified.fileName,
        ext: classified.ext,
        mime: classified.mime,
        kind: "photo",
        entry,
      });
    } else if (classified.kind === "video") {
      videos.push({
        path: entry.name,
        fileName: classified.fileName,
        ext: classified.ext,
        mime: classified.mime,
        kind: "video",
        entry,
      });
    } else {
      ignored.push(entry.name);
    }
  }

  return { zip, photos, videos, ignored };
}

const ASPECT_RATIO_VALUES: { ratio: AspectRatio; value: number }[] = [
  { ratio: "16:9", value: 16 / 9 },
  { ratio: "4:3", value: 4 / 3 },
  { ratio: "1:1", value: 1 },
  { ratio: "3:4", value: 3 / 4 },
  { ratio: "9:16", value: 9 / 16 },
];

/** Mapeia dimensões (largura x altura) para a proporção suportada mais próxima. */
export function snapToAspectRatio(width: number, height: number): AspectRatio {
  if (!width || !height || width <= 0 || height <= 0) return "16:9";
  const actual = width / height;
  let best: AspectRatio = "16:9";
  let bestDiff = Infinity;
  for (const candidate of ASPECT_RATIO_VALUES) {
    const diff = Math.abs(actual - candidate.value);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate.ratio;
    }
  }
  return best;
}

/** Detecta a proporção real de um vídeo via elemento <video> offscreen (com timeout seguro). */
export function detectVideoAspectRatio(blob: Blob, fallback: AspectRatio = "16:9"): Promise<AspectRatio> {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return Promise.resolve(fallback);
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (ar: AspectRatio) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(ar);
    };

    const timer = setTimeout(() => finish(fallback), 4000);

    video.onloadedmetadata = () => {
      finish(snapToAspectRatio(video.videoWidth, video.videoHeight));
    };
    video.onerror = () => finish(fallback);

    video.src = objectUrl;
  });
}

function getUploadErrorMessage(responseText: string): string {
  try {
    const parsed = JSON.parse(responseText);
    return parsed.message || parsed.error || responseText;
  } catch {
    return responseText || "Falha no upload";
  }
}

/** Envia um Blob para o Supabase Storage usando XHR para reportar progresso e permitir cancelamento. */
export async function uploadBlobToStorage(
  blob: Blob,
  path: string,
  contentType: string,
  accessToken: string,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal
): Promise<string> {
  const url = `${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${path}`;

  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Upload cancelado"));
      return;
    }

    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    signal?.addEventListener("abort", onAbort, { once: true });

    xhr.open("POST", url, true);
    xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    xhr.setRequestHeader("apikey", SUPABASE_KEY);
    xhr.setRequestHeader("x-upsert", "true");
    xhr.setRequestHeader("Content-Type", contentType || "application/octet-stream");

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener("abort", onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
        resolve(data.publicUrl);
      } else {
        reject(new Error(getUploadErrorMessage(xhr.responseText)));
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener("abort", onAbort);
      reject(new Error("Falha de rede durante o envio"));
    };

    xhr.onabort = () => {
      signal?.removeEventListener("abort", onAbort);
      reject(new Error("Upload cancelado"));
    };

    xhr.send(blob);
  });
}

export interface ZipImportError {
  fileName: string;
  kind: "photo" | "video";
  message: string;
}

export interface ZipImportProgress {
  currentFile: string;
  currentFilePercent: number;
  done: number;
  total: number;
  photosDone: number;
  videosDone: number;
  errors: ZipImportError[];
}

export interface RunZipImportOptions {
  inspection: ZipInspectionResult;
  photoLocations: string[];
  videoLocations: string[];
  videoAspectMode: "auto" | "fixed";
  fixedVideoAspect: AspectRatio;
  signal?: AbortSignal;
  onProgress?: (progress: ZipImportProgress) => void;
}

export interface ZipImportResult {
  photosUploaded: number;
  videosUploaded: number;
  errors: ZipImportError[];
  cancelled: boolean;
}

export interface ZipUpdateReportInput {
  photosUploaded: number;
  videosUploaded: number;
  photoLocations: string[];
  videoLocations: string[];
  zipFileName?: string;
}

/**
 * Gera o relatório semanal formatado (estilo M Vortex Studio) com base
 * exatamente no que foi importado pelo ZIP e para quais seções foi direcionado.
 */
export function generateZipUpdateReport({
  photosUploaded,
  videosUploaded,
  photoLocations,
  videoLocations,
  zipFileName,
}: ZipUpdateReportInput): string {
  const hasPhoto = photosUploaded > 0;
  const hasVideo = videosUploaded > 0;
  const pSet = new Set(hasPhoto ? photoLocations : []);
  const vSet = new Set(hasVideo ? videoLocations : []);

  const lines: string[] = ["✨📢 **RELATÓRIO SEMANAL DE ATUALIZAÇÃO**"];
  if (zipFileName) {
    lines.push(`📦 Pacote processado: **${zipFileName}**`);
  }

  // Fotos — Galeria Geral e Home
  if (hasPhoto && pSet.has("galeria")) {
    lines.push(
      `\n📸 Durante esta semana, foram adicionadas **${photosUploaded} ${photosUploaded === 1 ? "nova foto" : "novas fotos"}** à **Galeria Geral**, ampliando o acervo de conteúdos e mantendo a plataforma sempre atualizada.`
    );
  } else if (hasPhoto && pSet.has("home")) {
    lines.push(
      `\n📸 Durante esta semana, foram adicionadas **${photosUploaded} ${photosUploaded === 1 ? "nova foto" : "novas fotos"}** aos **Momentos da Home**, mantendo a página inicial sempre atualizada.`
    );
  }

  // Destaques Home
  if (hasPhoto && pSet.has("destaques_home")) {
    lines.push(
      `\n🌟 Na seção **Destaque da Semana** da página inicial, foram adicionadas **${photosUploaded} ${photosUploaded === 1 ? "nova foto" : "novas fotos"}**, destacando os conteúdos mais recentes para os visitantes.`
    );
  }

  // Destaques Hotelzinho
  if (hasPhoto && pSet.has("destaques_hotel")) {
    lines.push(
      `\n⭐ Na seção **Destaques do Hotelzinho**, foram adicionadas **${photosUploaded} ${photosUploaded === 1 ? "nova foto" : "novas fotos"}**, mantendo essa área em evidência.`
    );
  }

  // Venha Nos Conhecer
  if ((hasPhoto && pSet.has("conhecer")) || (hasVideo && vSet.has("conhecer"))) {
    const parts: string[] = [];
    if (hasPhoto && pSet.has("conhecer")) parts.push(`**${photosUploaded} ${photosUploaded === 1 ? "foto" : "fotos"}**`);
    if (hasVideo && vSet.has("conhecer")) parts.push(`**${videosUploaded} ${videosUploaded === 1 ? "vídeo" : "vídeos"}**`);
    lines.push(
      `\n🐾 Na página **Venha Nos Conhecer**, foram publicados ${parts.join(" e ")}, apresentando o espaço aos visitantes.`
    );
  }

  // Vídeos
  if (hasVideo) {
    const videoTargets = VIDEO_LOCATIONS.filter((l) => vSet.has(l.key)).map((l) => l.label);
    const targetSuffix = videoTargets.length > 0 ? ` (${videoTargets.join(", ")})` : "";
    lines.push(
      `\n🎥 Também foram publicados **${videosUploaded} ${videosUploaded === 1 ? "novo vídeo" : "novos vídeos"}**${targetSuffix}, proporcionando uma experiência mais dinâmica e interativa.`
    );
  }

  // Hotelzinho
  const hotelPhotos = hasPhoto && pSet.has("hotelzinho") ? photosUploaded : 0;
  const hotelVideos = hasVideo && vSet.has("hotelzinho") ? videosUploaded : 0;
  lines.push("\n🏨 **Hotelzinho**");
  if (hotelPhotos > 0 || hotelVideos > 0) {
    const parts: string[] = [];
    if (hotelPhotos > 0) parts.push(`**${hotelPhotos} ${hotelPhotos === 1 ? "nova foto" : "novas fotos"}**`);
    if (hotelVideos > 0) parts.push(`**${hotelVideos} ${hotelVideos === 1 ? "novo vídeo" : "novos vídeos"}**`);
    lines.push(`✅ Foram adicionados ${parts.join(" e ")} para atualização da página **Hotelzinho**.`);
  } else {
    lines.push("🚫 Nesta semana, **não foram recebidas novas fotos ou vídeos** para atualização da página Hotelzinho.");
  }

  // Transporte
  const transpPhotos = hasPhoto && pSet.has("transporte") ? photosUploaded : 0;
  const transpVideos = hasVideo && vSet.has("transporte") ? videosUploaded : 0;
  lines.push("\n🚐 **Transporte**");
  if (transpPhotos > 0 || transpVideos > 0) {
    const parts: string[] = [];
    if (transpPhotos > 0) parts.push(`**${transpPhotos} ${transpPhotos === 1 ? "nova foto" : "novas fotos"}**`);
    if (transpVideos > 0) parts.push(`**${transpVideos} ${transpVideos === 1 ? "novo vídeo" : "novos vídeos"}**`);
    lines.push(`✅ Foram adicionados ${parts.join(" e ")} para atualização da página **Transporte**.`);
  } else {
    lines.push("🚫 Também **não foram recebidas novas fotos ou vídeos** para atualização da página Transporte.");
  }

  // Conteúdos pendentes para próximas atualizações
  const missing: string[] = [];
  if (hotelPhotos === 0 && hotelVideos === 0) {
    missing.push("• 📸 Fotos e vídeos para a página **Hotelzinho**.");
  }
  if (transpPhotos === 0 && transpVideos === 0) {
    missing.push("• 📸 Fotos e vídeos para a página **Transporte**.");
  }
  if (!pSet.has("destaques_hotel")) {
    missing.push("• ⭐ Novas imagens para os **Destaques do Hotelzinho**, mantendo essa seção sempre ativa e atualizada.");
  }
  if (!pSet.has("destaques_home")) {
    missing.push("• 🌟 Novas imagens para os **Destaques da Semana** da página inicial.");
  }
  if (!hasVideo) {
    missing.push("• 🎥 Novos vídeos para manter o site ainda mais dinâmico.");
  }

  if (missing.length > 0) {
    lines.push("\n📌 **Conteúdos necessários para as próximas atualizações:**");
    lines.push(...missing);
  } else {
    lines.push("\n📌 **Status geral:** Todas as seções principais receberam conteúdos novos nesta atualização!");
  }

  lines.push(
    "\n📊 O sistema da **M Vortex Studio** continuará monitorando a plataforma e acompanhando a movimentação dos conteúdos para manter o site sempre moderno, organizado e atualizado.",
    "\n🖤💛 A equipe da **M Vortex Studio** agradece pela confiança e permanece à disposição para continuar oferecendo a melhor experiência digital aos visitantes do **levillepet.com.br**."
  );

  return lines.join("\n");
}

async function runPool<T>(
  items: T[],
  limit: number,
  signal: AbortSignal | undefined,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const count = Math.min(limit, items.length);
  const runners = Array.from({ length: count }, async () => {
    while (cursor < items.length) {
      if (signal?.aborted) return;
      const item = items[cursor++];
      await worker(item);
    }
  });
  await Promise.all(runners);
}

/**
 * Executa o abastecimento completo a partir de um ZIP:
 * - Extrai cada mídia sob demanda (1 blob por vez por slot) para economizar memória
 * - Envia fotos para todas as categorias selecionadas
 * - Envia vídeos para todas as categorias selecionadas com thumbnail padrão (`thumbnail_url: ""`)
 */
export async function runZipImport(options: RunZipImportOptions): Promise<ZipImportResult> {
  const {
    inspection,
    photoLocations,
    videoLocations,
    videoAspectMode,
    fixedVideoAspect,
    signal,
    onProgress,
  } = options;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error("Sessão expirada. Faça login novamente no painel admin.");
  }
  const accessToken = session.access_token;

  const safePhotoLocations = photoLocations.length ? photoLocations : [...ALL_PHOTO_LOCATION_KEYS];
  const safeVideoLocations = videoLocations.length ? videoLocations : [...ALL_VIDEO_LOCATION_KEYS];

  const total = inspection.photos.length + inspection.videos.length;
  let done = 0;
  let photosDone = 0;
  let videosDone = 0;
  let currentFile = "";
  let currentFilePercent = 0;
  const errors: ZipImportError[] = [];

  const emitProgress = () => {
    onProgress?.({
      currentFile,
      currentFilePercent,
      done,
      total,
      photosDone,
      videosDone,
      errors: [...errors],
    });
  };

  emitProgress();

  try {
    await runPool(inspection.photos, 2, signal, async (item) => {
      if (signal?.aborted) return;
      currentFile = item.fileName;
      currentFilePercent = 0;
      emitProgress();

      try {
        const rawBlob = await item.entry.async("blob");
        const typedBlob = new Blob([rawBlob], { type: item.mime });
        const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${item.ext}`;
        const storagePath = `photos/${primaryPhotoCategory(safePhotoLocations)}/${safeName}`;

        const publicUrl = await uploadBlobToStorage(
          typedBlob,
          storagePath,
          item.mime,
          accessToken,
          (pct) => {
            currentFile = item.fileName;
            currentFilePercent = pct;
            emitProgress();
          },
          signal
        );

        const { error } = await supabase.from("photos").insert({
          title: "",
          image_url: publicUrl,
          category: primaryPhotoCategory(safePhotoLocations),
          locations: safePhotoLocations,
          is_featured: safePhotoLocations.includes("home"),
          is_active: true,
        });
        if (error) throw error;

        photosDone++;
      } catch (err: any) {
        if (!signal?.aborted) {
          errors.push({
            fileName: item.fileName,
            kind: "photo",
            message: err?.message || "Erro ao enviar foto",
          });
        }
      } finally {
        if (!signal?.aborted) {
          done++;
          emitProgress();
        }
      }
    });

    await runPool(inspection.videos, 1, signal, async (item) => {
      if (signal?.aborted) return;
      currentFile = item.fileName;
      currentFilePercent = 0;
      emitProgress();

      try {
        const rawBlob = await item.entry.async("blob");
        const typedBlob = new Blob([rawBlob], { type: item.mime });
        const aspectRatio =
          videoAspectMode === "auto"
            ? await detectVideoAspectRatio(typedBlob, fixedVideoAspect)
            : fixedVideoAspect;

        const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${item.ext}`;
        const storagePath = `videos/${primaryVideoCategory(safeVideoLocations)}/${safeName}`;

        const publicUrl = await uploadBlobToStorage(
          typedBlob,
          storagePath,
          item.mime,
          accessToken,
          (pct) => {
            currentFile = item.fileName;
            currentFilePercent = pct;
            emitProgress();
          },
          signal
        );

        const { error } = await supabase.from("videos").insert({
          title: "",
          video_url: publicUrl,
          video_type: "upload",
          thumbnail_url: "", // usa a thumb padrão oficial do Le Ville Pet
          category: primaryVideoCategory(safeVideoLocations),
          locations: safeVideoLocations,
          is_featured: safeVideoLocations.includes("home"),
          orientation: aspectToOrientation(aspectRatio),
          aspect_ratio: aspectRatio,
          likes_count: 0,
          is_active: true,
          published_at: new Date().toISOString(),
        });
        if (error) throw error;

        videosDone++;
      } catch (err: any) {
        if (!signal?.aborted) {
          errors.push({
            fileName: item.fileName,
            kind: "video",
            message: err?.message || "Erro ao enviar vídeo",
          });
        }
      } finally {
        if (!signal?.aborted) {
          done++;
          emitProgress();
        }
      }
    });
  } finally {
    invalidateCache("photos_active");
    invalidateCache("videos_active");
    void logAudit({
      action: "zip_bulk_import",
      entity: "media",
      details: {
        photos_uploaded: photosDone,
        videos_uploaded: videosDone,
        errors_count: errors.length,
        cancelled: Boolean(signal?.aborted),
        photo_locations: safePhotoLocations,
        video_locations: safeVideoLocations,
      },
    });
  }

  return {
    photosUploaded: photosDone,
    videosUploaded: videosDone,
    errors,
    cancelled: Boolean(signal?.aborted),
  };
}
