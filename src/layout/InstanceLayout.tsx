// Modificado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager): menu em gaveta no celular. Ver NOSSO-MANAGER.md.
import React, { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";

import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Sidebar } from "@/components/sidebar";
import { ScrollArea } from "@/components/ui/scroll-area";

import { InstanceProvider } from "@/contexts/InstanceContext";
import { MobileMenuContext } from "@/contexts/MobileMenuContext";

import { cn } from "@/lib/utils";

interface LayoutProps {
  children: React.ReactNode;
}

function InstanceLayout({ children }: LayoutProps) {
  const { instanceId } = useParams<{ instanceId: string }>();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  // No celular a tela de chat ocupa a tela inteira e traz o próprio topo (seletor de instância + menu).
  const isChat = /\/instance\/[^/]+\/chat(\/|$)/.test(pathname);

  // Escolheu um item do menu: fecha a gaveta.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  return (
    <InstanceProvider>
      <MobileMenuContext.Provider value={() => setMenuOpen(true)}>
        <div className="flex h-screen flex-col">
          <div className={cn(isChat && "hidden md:block")}>
            <Header instanceId={instanceId} onMenu={() => setMenuOpen(true)} />
          </div>

          <div className="flex min-h-[calc(100vh_-_56px)] flex-1 flex-col md:flex-row">
            <ScrollArea className="mr-2 hidden py-6 md:block md:w-64">
              <div className="flex h-full">
                <Sidebar />
              </div>
            </ScrollArea>
            <ScrollArea className="w-full">
              <div className="flex h-full flex-col">
                <div className={cn("my-2 flex flex-1 flex-col gap-2 pl-2 pr-4", isChat && "my-0 pl-0 pr-0 md:my-2 md:pl-2 md:pr-4")}>{children}</div>
                <Footer />
              </div>
            </ScrollArea>
          </div>
        </div>

        {/* Gaveta do celular: cabeçalho (logo, idioma, tema, sair) e os itens do menu. */}
        {menuOpen && (
          <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <button type="button" aria-label="Fechar menu" className="absolute inset-0 bg-black/60" onClick={() => setMenuOpen(false)} />
            <div className="absolute inset-y-0 left-0 flex w-[85vw] max-w-xs flex-col overflow-y-auto border-r border-border bg-background pb-6">
              <Header instanceId={instanceId} inDrawer onClose={() => setMenuOpen(false)} />
              <div className="flex pt-4">
                <Sidebar />
              </div>
            </div>
          </div>
        )}
      </MobileMenuContext.Provider>
    </InstanceProvider>
  );
}

export { InstanceLayout };
