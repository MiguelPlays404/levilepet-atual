// RoutePersistence foi removido — era a causa do bug de "não volta ao início"
// e do flash de tela branca. O componente foi substituído por um hook simples
// que não bloqueia o render.

import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const LAST_PATH_KEY = "levillepet_last_path";

const PUBLIC_PATHS = [
  "/",
  "/hotelzinho",
  "/transporte",
  "/venha-nos-conhecer",
  "/localizacao",
  "/fotos",
  "/videos",
  "/albuns",
  "/siga-nos",
  "/fale-conosco",
];

// Hook que rastreia a rota atual sem redirecionar acessos diretos à Home
export function useRoutePersistence() {
  const location = useLocation();

  // Tracking contínuo da rota atual
  useEffect(() => {
    if (PUBLIC_PATHS.includes(location.pathname)) {
      try {
        localStorage.setItem(LAST_PATH_KEY, location.pathname);
      } catch { /* ignore */ }
    }
  }, [location.pathname]);
}

// Componente wrapper que NÃO bloqueia o render — só rastreia
export function RoutePersistence({ children }: { children: React.ReactNode }) {
  useRoutePersistence();
  return <>{children}</>;
}
