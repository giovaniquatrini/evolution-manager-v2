// Modificado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager): logo local da Evolution e botão do menu no celular. Ver NOSSO-MANAGER.md.
import { DoorOpen, Menu, X } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useFetchInstance } from "@/lib/queries/instance/fetchInstance";
import { logout } from "@/lib/queries/token";
import { cn } from "@/lib/utils";

import { LanguageToggle } from "./language-toggle";
import { ModeToggle } from "./mode-toggle";
import { Avatar, AvatarImage } from "./ui/avatar";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader } from "./ui/dialog";

type HeaderProps = {
  instanceId?: string;
  /** Celular: botão que abre a gaveta do menu. */
  onMenu?: () => void;
  /** Dentro da gaveta do celular: sem a foto da instância, com botão de fechar. */
  inDrawer?: boolean;
  onClose?: () => void;
};

function Header({ instanceId, onMenu, inDrawer, onClose }: HeaderProps) {
  const [logoutConfirmation, setLogoutConfirmation] = useState(false);
  const navigate = useNavigate();

  const handleClose = () => {
    logout();
    navigate("/manager/login");
  };

  const navigateToDashboard = () => {
    navigate("/manager/");
  };

  const { data: instance } = useFetchInstance({ instanceId });

  return (
    <header className={cn("flex items-center justify-between px-4 py-2", inDrawer && "flex-wrap gap-2 border-b border-border px-3")}>
      {onMenu && (
        <Button variant="ghost" size="icon" className="-ml-2 mr-1 md:hidden" onClick={onMenu} aria-label="Menu">
          <Menu size="20" />
        </Button>
      )}
      <Link to="/manager" onClick={navigateToDashboard} className={cn("flex h-8 items-center gap-4", onMenu && "mr-auto md:mr-0")}>
        <img src="/assets/images/evolution-logo.png" alt="Evolution API" className="h-full rounded-md" />
      </Link>
      <div className={cn("flex items-center gap-4", (onMenu || inDrawer) && "gap-2 md:gap-4")}>
        {instanceId && !inDrawer && (
          <Avatar className="h-8 w-8">
            <AvatarImage src={instance?.profilePicUrl || "/assets/images/evolution-logo.png"} alt={instance?.name} />
          </Avatar>
        )}
        <LanguageToggle />
        <ModeToggle />
        <Button onClick={() => setLogoutConfirmation(true)} variant="destructive" size="icon">
          <DoorOpen size="18" />
        </Button>
        {inDrawer && onClose && (
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar menu">
            <X size="18" />
          </Button>
        )}
      </div>

      {logoutConfirmation && (
        <Dialog onOpenChange={setLogoutConfirmation} open={logoutConfirmation}>
          <DialogContent>
            <DialogClose />
            <DialogHeader>Deseja realmente sair?</DialogHeader>
            <DialogFooter>
              <div className="flex items-center gap-4">
                <Button onClick={() => setLogoutConfirmation(false)} size="sm" variant="outline">
                  Cancelar
                </Button>
                <Button onClick={handleClose} variant="destructive">
                  Sair
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </header>
  );
}

export { Header };
