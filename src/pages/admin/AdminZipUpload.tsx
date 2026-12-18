import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AdminLayout } from "@/components/AdminLayout";
import { AspectRatioPicker, type AspectRatio } from "@/components/AspectRatioPicker";
import { DEFAULT_VIDEO_COVERS } from "@/lib/videoThumb";
import {
  ALL_PHOTO_LOCATION_KEYS,
  ALL_VIDEO_LOCATION_KEYS,
  PHOTO_LOCATIONS,
  VIDEO_LOCATIONS,
  generateZipUpdateReport,
  inspectZipArchive,
  runZipImport,
  type ZipImportProgress,
  type ZipImportResult,
  type ZipInspectionResult,
} from "@/lib/zipImport";
import { useToast } from "@/hooks/use-toast";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileArchive,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  RotateCcw,
  Sparkles,
  Upload,
  Video as VideoIcon,
  X,
} from "lucide-react";

export default function AdminZipUpload() {
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const { toast } = useToast();

  const [dragOver, setDragOver] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [zipFileName, setZipFileName] = useState("");
  const [inspection, setInspection] = useState<ZipInspectionResult | null>(null);

  const [photoLocations, setPhotoLocations] = useState<string[]>([...ALL_PHOTO_LOCATION_KEYS]);
  const [videoLocations, setVideoLocations] = useState<string[]>([...ALL_VIDEO_LOCATION_KEYS]);
  const [videoAspectMode, setVideoAspectMode] = useState<"auto" | "fixed">("auto");
  const [fixedVideoAspect, setFixedVideoAspect] = useState<AspectRatio>("16:9");

  const [showPhotoList, setShowPhotoList] = useState(false);
  const [showVideoList, setShowVideoList] = useState(false);
  const [showErrorList, setShowErrorList] = useState(true);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ZipImportProgress | null>(null);
  const [result, setResult] = useState<ZipImportResult | null>(null);
  const [reportText, setReportText] = useState("");
  const [reportCopied, setReportCopied] = useState(false);
  const [lastImportTargets, setLastImportTargets] = useState<{ photoLocations: string[]; videoLocations: string[]; zipFileName: string } | null>(null);

  const handleSelectZip = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".zip") && !file.type.includes("zip")) {
      toast({
        title: "Arquivo inválido",
        description: "Selecione um arquivo .zip contendo fotos e/ou vídeos.",
        variant: "destructive",
      });
      return;
    }

    setInspecting(true);
    setResult(null);
    setReportText("");
    setReportCopied(false);
    setProgress(null);
    setZipFileName(file.name);

    try {
      const inspected = await inspectZipArchive(file);
      setInspection(inspected);
      if (inspected.photos.length === 0 && inspected.videos.length === 0) {
        toast({
          title: "Nenhuma mídia encontrada no ZIP",
          description: "O arquivo não contém fotos (.jpg, .png, .webp...) nem vídeos (.mp4, .mov, .webm...).",
          variant: "destructive",
        });
      }
    } catch (err: any) {
      setInspection(null);
      toast({
        title: "Erro ao ler o arquivo ZIP",
        description: err?.message || "Verifique se o ZIP não está corrompido.",
        variant: "destructive",
      });
    } finally {
      setInspecting(false);
    }
  };

  const togglePhotoLocation = (key: string) => {
    setPhotoLocations((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleVideoLocation = (key: string) => {
    setVideoLocations((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleStartImport = async () => {
    if (!inspection || running) return;
    const totalMedia = inspection.photos.length + inspection.videos.length;
    if (totalMedia === 0) return;

    const effectivePhotoLocations = photoLocations.length ? photoLocations : [...ALL_PHOTO_LOCATION_KEYS];
    const effectiveVideoLocations = videoLocations.length ? videoLocations : [...ALL_VIDEO_LOCATION_KEYS];

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setResult(null);
    setReportText("");
    setReportCopied(false);

    try {
      const res = await runZipImport({
        inspection,
        photoLocations: effectivePhotoLocations,
        videoLocations: effectiveVideoLocations,
        videoAspectMode,
        fixedVideoAspect,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });

      setResult(res);
      setLastImportTargets({
        photoLocations: effectivePhotoLocations,
        videoLocations: effectiveVideoLocations,
        zipFileName,
      });
      if (res.photosUploaded > 0 || res.videosUploaded > 0) {
        setReportText(
          generateZipUpdateReport({
            photosUploaded: res.photosUploaded,
            videosUploaded: res.videosUploaded,
            photoLocations: effectivePhotoLocations,
            videoLocations: effectiveVideoLocations,
            zipFileName,
          })
        );
      }
      if (res.cancelled) {
        toast({
          title: "Importação cancelada",
          description: `${res.photosUploaded} foto(s) e ${res.videosUploaded} vídeo(s) já haviam sido enviados.`,
        });
      } else if (res.errors.length === 0) {
        toast({
          title: "✅ Site abastecido com sucesso!",
          description: `${res.photosUploaded} foto(s) e ${res.videosUploaded} vídeo(s) publicados.`,
        });
      } else {
        toast({
          title: "Importação concluída com avisos",
          description: `${res.photosUploaded} foto(s) e ${res.videosUploaded} vídeo(s) enviados; ${res.errors.length} falha(s).`,
          variant: "destructive",
        });
      }
    } catch (err: any) {
      toast({
        title: "Erro no abastecimento via ZIP",
        description: err?.message || "Não foi possível concluir o envio.",
        variant: "destructive",
      });
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleReset = () => {
    if (running) return;
    setInspection(null);
    setZipFileName("");
    setProgress(null);
    setResult(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const totalMedia = inspection ? inspection.photos.length + inspection.videos.length : 0;
  const overallPercent =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <AdminLayout title="Abastecer com ZIP">
      <div className="max-w-5xl space-y-6">
        {/* Intro */}
        <div className="bg-[#18181B] rounded-2xl p-6 border border-white/[0.07]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-primary text-xs font-heading uppercase tracking-wider">
                <FileArchive className="w-4 h-4" />
                Abastecimento Rápido em Lote
              </div>
              <h2 className="font-heading font-bold text-xl text-white">
                Envie um único .ZIP com fotos e vídeos misturados
              </h2>
              <p className="text-sm text-[#A1A1AA] max-w-2xl">
                O sistema separa automaticamente imagens e vídeos, publica as fotos em{" "}
                <span className="text-white font-medium">todas as categorias de fotos</span> e os vídeos em{" "}
                <span className="text-white font-medium">todas as categorias de vídeos</span> usando a{" "}
                <span className="text-primary font-medium">thumb padrão oficial do Le Ville Pet</span>.
              </p>
            </div>
            {inspection && !running && (
              <button
                type="button"
                onClick={handleReset}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-heading bg-[#27272A] text-[#ccc] hover:text-white transition-colors"
              >
                <X className="w-3.5 h-3.5" /> Trocar ZIP
              </button>
            )}
          </div>
        </div>

        {/* Passo 1: Dropzone */}
        <div className="bg-[#18181B] rounded-2xl p-6 border border-white/[0.07]">
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            className="hidden"
            disabled={running || inspecting}
            onChange={(e) => handleSelectZip(e.target.files?.[0])}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!running && !inspecting) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (!running && !inspecting) handleSelectZip(e.dataTransfer.files?.[0]);
            }}
            onClick={() => {
              if (!running && !inspecting) inputRef.current?.click();
            }}
            className={`rounded-xl border-2 border-dashed p-8 text-center transition-all ${
              running || inspecting
                ? "opacity-60 cursor-not-allowed border-[#27272A]"
                : dragOver
                  ? "border-primary bg-primary/10 cursor-pointer"
                  : "border-[#27272A] hover:border-primary/50 hover:bg-white/[0.02] cursor-pointer"
            }`}
          >
            {inspecting ? (
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
                <p className="text-sm text-white font-heading">Analisando conteúdo do ZIP…</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-primary/15 flex items-center justify-center">
                  <Upload className="w-6 h-6 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-heading font-semibold text-white">
                    {zipFileName ? `Selecionado: ${zipFileName}` : "Clique ou arraste seu arquivo .ZIP aqui"}
                  </p>
                  <p className="text-xs text-[#71717A] mt-1">
                    Aceita fotos (.jpg, .png, .webp, .gif, .avif) e vídeos (.mp4, .mov, .webm, .m4v) em qualquer pasta dentro do ZIP.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Passo 2: Resumo da Análise */}
        {inspection && (
          <div className="bg-[#18181B] rounded-2xl p-6 border border-white/[0.07] space-y-4">
            <h3 className="font-heading font-semibold text-sm text-[#A1A1AA]">
              2. Conteúdo Detectado no ZIP
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-[#111113] rounded-xl p-4 border border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                    <ImageIcon className="w-4 h-4 text-blue-400" /> Fotos encontradas
                  </span>
                  <span className="font-heading font-bold text-xl text-white">
                    {inspection.photos.length}
                  </span>
                </div>
                {inspection.photos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPhotoList((v) => !v)}
                    className="mt-2 flex items-center gap-1 text-[11px] text-primary hover:underline"
                  >
                    {showPhotoList ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    {showPhotoList ? "Ocultar lista" : "Ver arquivos"}
                  </button>
                )}
              </div>

              <div className="bg-[#111113] rounded-xl p-4 border border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                    <VideoIcon className="w-4 h-4 text-purple-400" /> Vídeos encontrados
                  </span>
                  <span className="font-heading font-bold text-xl text-white">
                    {inspection.videos.length}
                  </span>
                </div>
                {inspection.videos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowVideoList((v) => !v)}
                    className="mt-2 flex items-center gap-1 text-[11px] text-primary hover:underline"
                  >
                    {showVideoList ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    {showVideoList ? "Ocultar lista" : "Ver arquivos"}
                  </button>
                )}
              </div>

              <div className="bg-[#111113] rounded-xl p-4 border border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#A1A1AA]">Ignorados (sistema/outros)</span>
                  <span className="font-heading font-bold text-xl text-[#71717A]">
                    {inspection.ignored.length}
                  </span>
                </div>
                <p className="mt-2 text-[11px] text-[#71717A]">
                  Arquivos de sistema (__MACOSX, .DS_Store, etc.) são ignorados automaticamente.
                </p>
              </div>
            </div>

            {showPhotoList && inspection.photos.length > 0 && (
              <div className="bg-[#111113] rounded-xl p-3 border border-[#27272A] max-h-40 overflow-y-auto text-xs text-[#ccc] space-y-1">
                {inspection.photos.map((p) => (
                  <div key={p.path} className="truncate">🖼️ {p.path}</div>
                ))}
              </div>
            )}

            {showVideoList && inspection.videos.length > 0 && (
              <div className="bg-[#111113] rounded-xl p-3 border border-[#27272A] max-h-40 overflow-y-auto text-xs text-[#ccc] space-y-1">
                {inspection.videos.map((v) => (
                  <div key={v.path} className="truncate">🎬 {v.path}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Passo 3: Destinos & Thumb Padrão */}
        {inspection && totalMedia > 0 && (
          <div className="bg-[#18181B] rounded-2xl p-6 border border-white/[0.07] space-y-6">
            <h3 className="font-heading font-semibold text-sm text-[#A1A1AA]">
              3. Categorias de Destino & Thumb Padrão
            </h3>

            {/* Categorias das Fotos */}
            {inspection.photos.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-heading font-semibold text-white">
                    Categorias para as Fotos ({photoLocations.length}/{PHOTO_LOCATIONS.length} selecionadas)
                  </label>
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => setPhotoLocations([...ALL_PHOTO_LOCATION_KEYS])}
                    className="text-xs text-primary hover:underline disabled:opacity-50"
                  >
                    Selecionar todas
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {PHOTO_LOCATIONS.map((loc) => {
                    const active = photoLocations.includes(loc.key);
                    return (
                      <button
                        key={loc.key}
                        type="button"
                        disabled={running}
                        onClick={() => togglePhotoLocation(loc.key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-heading transition-colors disabled:opacity-60 ${
                          active
                            ? "bg-primary text-black font-semibold"
                            : "bg-[#27272A] text-[#A1A1AA] hover:text-white"
                        }`}
                      >
                        {active ? "✓ " : "+ "}
                        {loc.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Categorias dos Vídeos + Thumb Padrão */}
            {inspection.videos.length > 0 && (
              <div className="space-y-5 pt-4 border-t border-[#27272A]">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-heading font-semibold text-white">
                      Categorias para os Vídeos ({videoLocations.length}/{VIDEO_LOCATIONS.length} selecionadas)
                    </label>
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => setVideoLocations([...ALL_VIDEO_LOCATION_KEYS])}
                      className="text-xs text-primary hover:underline disabled:opacity-50"
                    >
                      Selecionar todas
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {VIDEO_LOCATIONS.map((loc) => {
                      const active = videoLocations.includes(loc.key);
                      return (
                        <button
                          key={loc.key}
                          type="button"
                          disabled={running}
                          onClick={() => toggleVideoLocation(loc.key)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-heading transition-colors disabled:opacity-60 ${
                            active
                              ? "bg-primary text-black font-semibold"
                              : "bg-[#27272A] text-[#A1A1AA] hover:text-white"
                          }`}
                        >
                          {active ? "✓ " : "+ "}
                          {loc.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Thumb padrão e proporção */}
                <div className="bg-[#111113] rounded-xl p-4 border border-[#27272A] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-heading font-semibold text-primary">
                        <Sparkles className="w-4 h-4" />
                        Thumbnail Padrão Automática Ativada
                      </div>
                      <p className="text-xs text-[#A1A1AA]">
                        Todos os vídeos serão publicados com a capa padrão oficial do Le Ville Pet na proporção correspondente.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {(["16:9", "1:1", "9:16"] as const).map((r) => (
                        <img
                          key={r}
                          src={DEFAULT_VIDEO_COVERS[r]}
                          alt={`Capa padrão ${r}`}
                          className="h-10 w-auto rounded border border-white/10 object-cover"
                        />
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs text-[#ccc] font-heading">Proporção dos vídeos:</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => setVideoAspectMode("auto")}
                        className={`px-3 py-2 rounded-lg text-xs font-heading transition-colors ${
                          videoAspectMode === "auto"
                            ? "bg-primary text-black font-semibold"
                            : "bg-[#27272A] text-[#A1A1AA] hover:text-white"
                        }`}
                      >
                        {videoAspectMode === "auto" ? "✓ " : ""}Detectar automaticamente (Recomendado)
                      </button>
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => setVideoAspectMode("fixed")}
                        className={`px-3 py-2 rounded-lg text-xs font-heading transition-colors ${
                          videoAspectMode === "fixed"
                            ? "bg-primary text-black font-semibold"
                            : "bg-[#27272A] text-[#A1A1AA] hover:text-white"
                        }`}
                      >
                        {videoAspectMode === "fixed" ? "✓ " : ""}Usar proporção fixa
                      </button>
                    </div>
                  </div>

                  {videoAspectMode === "fixed" && (
                    <AspectRatioPicker
                      value={fixedVideoAspect}
                      onChange={setFixedVideoAspect}
                      label="Proporção fixa para todos os vídeos do ZIP"
                    />
                  )}
                </div>
              </div>
            )}

            {/* Botão Principal / Progresso */}
            <div className="pt-2 space-y-4">
              {!running ? (
                <button
                  type="button"
                  onClick={handleStartImport}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-primary text-black font-heading font-bold text-sm hover:brightness-110 transition-all flex items-center justify-center gap-2"
                >
                  <FileArchive className="w-4 h-4" />
                  Abastecer Site com ZIP ({inspection.photos.length} foto{inspection.photos.length === 1 ? "" : "s"} +{" "}
                  {inspection.videos.length} vídeo{inspection.videos.length === 1 ? "" : "s"})
                </button>
              ) : (
                <div className="bg-[#111113] rounded-xl p-5 border border-primary/30 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-heading font-semibold text-white">
                      <Loader2 className="w-4 h-4 text-primary animate-spin" />
                      Enviando mídias ({progress?.done ?? 0} de {progress?.total ?? totalMedia})
                    </div>
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="px-3 py-1.5 rounded-lg text-xs font-heading bg-red-500/20 text-red-300 hover:bg-red-500/30 transition-colors"
                    >
                      Cancelar
                    </button>
                  </div>

                  <div className="w-full h-2.5 bg-[#27272A] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-200"
                      style={{ width: `${overallPercent}%` }}
                    />
                  </div>

                  {progress?.currentFile && (
                    <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
                      <span className="truncate max-w-md">Atual: {progress.currentFile}</span>
                      <span>{progress.currentFilePercent}%</span>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-4 text-xs text-[#ccc]">
                    <span>🖼️ Fotos enviadas: {progress?.photosDone ?? 0}</span>
                    <span>🎬 Vídeos enviados: {progress?.videosDone ?? 0}</span>
                    {(progress?.errors.length ?? 0) > 0 && (
                      <span className="text-red-400">⚠️ Erros: {progress?.errors.length}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Resultado Final */}
        {result && (
          <div
            className={`rounded-2xl p-6 border space-y-4 ${
              result.errors.length === 0 && !result.cancelled
                ? "bg-emerald-950/30 border-emerald-500/30"
                : "bg-[#18181B] border-primary/30"
            }`}
          >
            <div className="flex items-start gap-3">
              {result.errors.length === 0 && !result.cancelled ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-6 h-6 text-primary shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <h3 className="font-heading font-bold text-base text-white">
                  {result.cancelled
                    ? "Importação interrompida"
                    : result.errors.length === 0
                      ? "Abastecimento concluído!"
                      : "Abastecimento concluído com alguns avisos"}
                </h3>
                <p className="text-sm text-[#ccc]">
                  {result.photosUploaded} foto(s) e {result.videosUploaded} vídeo(s) adicionados ao site.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                to="/admin/fotos"
                className="px-4 py-2 rounded-lg text-xs font-heading font-semibold bg-[#27272A] text-white hover:bg-[#3f3f46] transition-colors"
              >
                Ver Fotos Publicadas
              </Link>
              <Link
                to="/admin/videos"
                className="px-4 py-2 rounded-lg text-xs font-heading font-semibold bg-[#27272A] text-white hover:bg-[#3f3f46] transition-colors"
              >
                Ver Vídeos Publicados
              </Link>
            </div>

            {result.errors.length > 0 && (
              <div className="pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowErrorList((v) => !v)}
                  className="flex items-center gap-1.5 text-xs text-red-400 font-heading"
                >
                  {showErrorList ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {result.errors.length} arquivo(s) com erro
                </button>
                {showErrorList && (
                  <ul className="mt-2 space-y-1 text-xs text-red-300 bg-[#111113] p-3 rounded-lg max-h-40 overflow-y-auto">
                    {result.errors.map((err, i) => (
                      <li key={i}>
                        <strong>{err.fileName}</strong>: {err.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {(result.photosUploaded > 0 || result.videosUploaded > 0) && (
              <div className="pt-4 border-t border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-heading font-bold text-sm text-white">
                      Relatório de Atualização para Enviar
                    </h4>
                    <p className="text-xs text-[#A1A1AA]">
                      Gerado automaticamente com os números e destinos deste ZIP. Edite se quiser e copie para enviar.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!lastImportTargets) return;
                        setReportText(
                          generateZipUpdateReport({
                            photosUploaded: result.photosUploaded,
                            videosUploaded: result.videosUploaded,
                            photoLocations: lastImportTargets.photoLocations,
                            videoLocations: lastImportTargets.videoLocations,
                            zipFileName: lastImportTargets.zipFileName,
                          })
                        );
                        setReportCopied(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-heading font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-white border border-white/10 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Regerar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(reportText);
                          setReportCopied(true);
                          toast({ title: "Relatório copiado!", description: "Cole no WhatsApp ou onde preferir." });
                          setTimeout(() => setReportCopied(false), 2500);
                        } catch {
                          toast({ title: "Não foi possível copiar automaticamente", variant: "destructive" });
                        }
                      }}
                      className="btn-primary inline-flex items-center gap-1.5 text-xs px-4 py-2"
                    >
                      {reportCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {reportCopied ? "Copiado!" : "Copiar Relatório"}
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(reportText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-heading font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Enviar no WhatsApp
                    </a>
                  </div>
                </div>

                <textarea
                  value={reportText}
                  onChange={(e) => setReportText(e.target.value)}
                  rows={14}
                  className="w-full rounded-xl bg-[#111113] border border-white/10 p-4 text-xs sm:text-sm text-zinc-100 leading-relaxed font-body focus:outline-none focus:border-primary/60"
                />
              </div>
            )}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
