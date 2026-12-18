"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

type TamanhoModal = "sm" | "md" | "lg" | "xl";

interface ModalProps {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  descricao?: string;
  children: ReactNode;
  tamanho?: TamanhoModal;
  folhaNoCelular?: boolean;
}

const estilosTamanho: Record<TamanhoModal, string> = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
};

export function Modal({
  aberto,
  aoFechar,
  titulo,
  descricao,
  children,
  tamanho = "md",
  folhaNoCelular = false,
}: ModalProps) {
  const tituloId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (aberto) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {}
      }
    } else {
      if (dialog.open) {
        try {
          dialog.close();
        } catch {}
      }
    }
  }, [aberto]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const aoCancelar = (e: Event) => {
      e.preventDefault();
      aoFechar();
    };

    dialog.addEventListener("cancel", aoCancelar);

    return () => {
      dialog.removeEventListener("cancel", aoCancelar);
    };
  }, [aoFechar]);

  useEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog?.open) {
        try {
          dialog.close();
        } catch {}
      }
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={tituloId}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          aoFechar();
        }
      }}
      className={cn(
        "backdrop:bg-superficie-900/60 backdrop:backdrop-blur-sm",
        "fixed left-1/2 top-1/2 m-0 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-borda bg-fundo-card p-0 shadow-2xl",
        estilosTamanho[tamanho],
        folhaNoCelular && "overflow-y-auto max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]",
        "[&[open]]:animate-[fadeIn_0.15s_ease-out]",
      )}
    >
      <div className="px-6 pt-6 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 id={tituloId} className="text-lg font-semibold text-superficie-900">
              {titulo}
            </h2>
            {descricao && (
              <p className="mt-1 text-sm text-superficie-500">{descricao}</p>
            )}
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-superficie-500 hover:bg-superficie-100 hover:text-superficie-700"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="px-6 pb-6 max-h-[70vh] overflow-y-auto">
        {children}
      </div>
    </dialog>
  );
}
