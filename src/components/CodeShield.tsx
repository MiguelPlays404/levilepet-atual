import { useEffect } from "react";

/**
 * CodeShield — camada de dissuasão contra inspeção casual do código.
 *
 * Bloqueia: menu de contexto, F12, Ctrl/Cmd+Shift+I/J/C/K/E, Ctrl/Cmd+U (view-source),
 * Ctrl/Cmd+S / P / A, arrasto de imagens, seleção em massa, colagem de
 * `javascript:`/`view-source:` na barra.
 * Não detecta DevTools pelo tamanho da janela: isso bloqueia visitantes legítimos.
 *
 * Observação honesta: nenhum site consegue impedir 100% o view-source — o
 * navegador é do usuário e o HTML/JS precisa chegar até ele. Isto eleva muito
 * a barreira; a proteção real dos dados continua sendo RLS + validação no
 * servidor (nada sensível trafega no bundle).
 */
const MESSAGE = "Le Ville Pet tem seus códigos e direitos reservados.";

function showNotice() {
  const id = "lvp-code-shield-notice";
  if (document.getElementById(id)) return;
  const el = document.createElement("div");
  el.id = id;
  el.setAttribute("role", "status");
  el.textContent = MESSAGE;
  el.style.cssText = [
    "position:fixed", "left:50%", "top:24px", "transform:translateX(-50%)",
    "z-index:2147483647", "background:#09090B", "color:#F5C000",
    "border:1px solid rgba(245,192,0,.45)", "border-radius:12px",
    "padding:12px 18px", "font:600 13px/1.4 Inter,system-ui,sans-serif",
    "box-shadow:0 10px 40px rgba(0,0,0,.5)", "max-width:90vw", "text-align:center",
  ].join(";");
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

export function CodeShield() {
  useEffect(() => {
    if (import.meta.env.DEV) return; // não atrapalha o desenvolvimento

    const onContextMenu = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable='true']")) return;
      e.preventDefault();
      showNotice();
    };

    const isEditable = (t: EventTarget | null) =>
      !!(t as HTMLElement | null)?.closest?.("input, textarea, [contenteditable='true']");

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key?.toLowerCase?.() ?? "";
      const mod = e.ctrlKey || e.metaKey;
      const editable = isEditable(e.target);
      const blocked =
        e.key === "F12" ||
        (e.ctrlKey && e.shiftKey && k === "c") ||
        (mod && e.shiftKey && ["i", "j", "c", "k", "e", "m"].includes(k)) ||
        (mod && e.altKey && ["i", "j", "u", "c"].includes(k)) ||
        (mod && ["u", "s", "p"].includes(k)) ||
        (mod && k === "a" && !editable);
      if (blocked) {
        e.preventDefault();
        e.stopImmediatePropagation();
        showNotice();
      }
    };

    const onDragStart = (e: DragEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "IMG" || tag === "VIDEO") e.preventDefault();
    };

    const onCopy = (e: ClipboardEvent) => {
      if (isEditable(e.target)) return;
      const sel = window.getSelection?.()?.toString() ?? "";
      if (sel.length > 240) {
        e.preventDefault();
        showNotice();
      }
    };

    const onSelectStart = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (isEditable(t)) return;
      if (t?.closest("[data-allow-select]")) return;
      e.preventDefault();
    };

    const onAuxClick = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault(); // clique do meio (abrir em nova aba/colar)
    };

    // CSS de reforço (seleção e arrasto)
    const style = document.createElement("style");
    style.textContent =
      `body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}` +
      `input,textarea,[contenteditable='true'],[data-allow-select]{-webkit-user-select:text;user-select:text}` +
      `img,video{-webkit-user-drag:none;user-drag:none}` +
      `@media print{body{display:none!important}}`;
    document.head.appendChild(style);

    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("dragstart", onDragStart);
    document.addEventListener("copy", onCopy, true);
    document.addEventListener("selectstart", onSelectStart);
    document.addEventListener("auxclick", onAuxClick, true);

    return () => {
      style.remove();
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("dragstart", onDragStart);
      document.removeEventListener("copy", onCopy, true);
      document.removeEventListener("selectstart", onSelectStart);
      document.removeEventListener("auxclick", onAuxClick, true);
    };
  }, []);

  return null;
}
