// Proxy público de mídias: serve arquivos do bucket privado "levillepet-media"
// URL: /functions/v1/media/levillepet-media/<caminho/do/arquivo.ext>
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.58.0";

const BUCKET = "levillepet-media";

const ALLOWED_ORIGINS = new Set([
  "https://levillepet.com.br",
  "https://www.levillepet.com.br",
  "http://localhost:8080",
  "http://localhost:5173",
]);

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^https:\/\/[a-z0-9-]+\.(lovable\.app|lovableproject\.com)$/i.test(origin);
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const allowOrigin = isAllowedOrigin(origin) ? origin! : "https://levillepet.com.br";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, range",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Vary": "Origin",
  };
}

function sanitizeMediaPath(rawPathname: string): string | null {
  let path = decodeURIComponent(rawPathname).replace(/^.*\/media\/?/, "");
  if (path.startsWith(`${BUCKET}/`)) path = path.slice(BUCKET.length + 1);
  path = path.replace(/^\/+/, "");
  if (!path || path.includes("..") || path.includes("\\") || path.includes("//") || /[\x00-\x1f\x7f]/.test(path)) {
    return null;
  }
  return path;
}

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

function contentTypeFor(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
    gif: "image/gif", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon",
    mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/x-m4v",
  };
  return map[ext] ?? "application/octet-stream";
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const path = sanitizeMediaPath(url.pathname);
    if (!path) return new Response("Invalid path", { status: 400, headers: corsHeaders });

    const { data, error } = await admin.storage.from(BUCKET).download(path);
    if (error || !data) {
      return new Response("Not found", { status: 404, headers: corsHeaders });
    }

    const contentType = data.type && data.type !== "application/octet-stream" ? data.type : contentTypeFor(path);
    const extraHeaders: Record<string, string> = {
      "X-Content-Type-Options": "nosniff",
    };
    if (contentType === "image/svg+xml" || path.toLowerCase().endsWith(".svg")) {
      extraHeaders["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'";
    }

    return new Response(data, {
      headers: {
        ...corsHeaders,
        ...extraHeaders,
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (_e) {
    return new Response("Error", { status: 500, headers: corsHeaders });
  }
});
