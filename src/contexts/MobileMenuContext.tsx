// Adicionado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager): menu em gaveta no celular. Ver NOSSO-MANAGER.md.
import { createContext, useContext } from "react";

/** Abre a gaveta do menu no celular (a tela de chat tem o próprio botão no topo). */
export const MobileMenuContext = createContext<() => void>(() => {});
export const useOpenMobileMenu = () => useContext(MobileMenuContext);
