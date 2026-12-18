import { useState } from "react";
import { AdminLayout } from "@/components/AdminLayout";
import { ExternalLink, RefreshCw, Maximize2, Minimize2, HardDrive } from "lucide-react";

const FOTOS_DRIVE_URL = "https://le-ville-fotos-app.netlify.app/";

export default function AdminFotosDrive() {
  const [iframeKey, setIframeKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  const handleReload = () => {
    setLoading(true);
    setIframeKey((k) => k + 1);
  };

  return (
    <AdminLayout title="Central de Fotos (Drive)">
      <div className={expanded ? "fixed inset-4 z-50 flex flex-col bg-[#09090B] rounded-2xl border border-primary/30 shadow-2xl p-4" : "space-y-4"}>
        {/* Barra de ações */}
        <div className="bg-[#18181B] border border-white/[0.08] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h2 className="font-heading font-semibold text-sm text-white">
                Central de Fotos conectada ao Google Drive
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Receba e baixe as fotos e vídeos enviados pelo Le Ville Pet. Se precisar autenticar no Google Drive pela primeira vez, clique em <strong className="text-white">Abrir em nova aba</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReload}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-heading font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-white border border-white/[0.08] transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Recarregar
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-heading font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-white border border-white/[0.08] transition-colors"
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {expanded ? "Reduzir" : "Expandir"}
            </button>

            <a
              href={FOTOS_DRIVE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary inline-flex items-center gap-2 text-xs px-4 py-2"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Abrir em nova aba
            </a>
          </div>
        </div>

        {/* Iframe da Central de Fotos */}
        <div
          className={`relative w-full rounded-2xl overflow-hidden border border-white/[0.08] bg-[#111113] ${
            expanded ? "flex-1 mt-3" : "h-[calc(100vh-230px)] min-h-[620px]"
          }`}
        >
          {loading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#111113]/90">
              <div className="w-8 h-8 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
              <p className="text-xs text-[#A1A1AA] font-heading tracking-wider uppercase">
                Carregando Central de Fotos…
              </p>
            </div>
          )}

          <iframe
            key={iframeKey}
            src={FOTOS_DRIVE_URL}
            title="Central de Fotos Le Ville Pet (Google Drive)"
            className="w-full h-full border-0 bg-white"
            allow="clipboard-read; clipboard-write; fullscreen"
            referrerPolicy="no-referrer-when-downgrade"
            onLoad={() => setLoading(false)}
          />
        </div>
      </div>
    </AdminLayout>
  );
}
