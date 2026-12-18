"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { contextoNavegacao, destinoModulo, moduloObra } from "@/lib/navegacao";
import { Botao, LogoAplicacao } from "@/components/ui";
import type { PapelUsuario } from "@/lib/supabase/database.types";
import { GRUPOS } from "@/components/layout/navegacao";

interface BarraLateralProps {
  papel: PapelUsuario;
  ifc: "oculto" | "seletor" | "direto";
}

export function BarraLateral({ papel, ifc }: BarraLateralProps) {
  const rota = usePathname();
  const params = useSearchParams();
  const { obra, atual, seletor } = contextoNavegacao(rota, params);
  const [aberto, setAberto] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  const gatilho = useRef<HTMLButtonElement>(null);

  // Ao mudar de largura, nao deixar um dialogo invisivel bloqueando a pagina.
  useEffect(() => {
    if (!aberto) return;
    const desktop = window.matchMedia("(min-width: 64rem)");
    const fechar = () => menu.current?.close();
    desktop.addEventListener("change", fechar);
    window.addEventListener("popstate", fechar);
    return () => {
      desktop.removeEventListener("change", fechar);
      window.removeEventListener("popstate", fechar);
    };
  }, [aberto]);

  function destino(chave: string) {
    const raizModulo = obra && rota === `/obras/${obra}/${chave}`;
    if (seletor === chave || raizModulo || (!seletor && rota === `/${chave}`)) {
      return params.size ? `${rota}?${params}` : rota;
    }
    const modulo = moduloObra(chave);
    if (modulo) {
      return destinoModulo(modulo, modulo === "bim" && ifc === "seletor" ? null : obra);
    }
    if (obra && (chave === "tarefas" || chave === "plantas")) return `/${chave}?obra=${obra}`;
    return `/${chave}`;
  }

  const navegacao = (
    <nav aria-label="Navegação principal" className="space-y-4 px-3 py-4">
      {GRUPOS.map(({ titulo, itens }) => (
        <div key={titulo}>
          <p
            aria-hidden
            className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-widest text-superficie-500"
          >
            {titulo}
          </p>
          <ul aria-label={titulo}>
            {itens.map(({ chave, rotulo, icone: Icone }) => {
              if (chave === "usuarios" && papel !== "admin") return null;
              if (chave === "bim" && ifc === "oculto") return null;
              const ativo = atual === chave;
              return (
                <li key={chave}>
                  <Link
                    href={destino(chave)}
                    prefetch={chave === "bim" ? false : undefined}
                    onNavigate={() => menu.current?.close()}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm",
                      ativo
                        ? "bg-azul-50 font-semibold text-azul-800"
                        : "font-medium text-superficie-600 hover:bg-superficie-100 hover:text-superficie-900",
                    )}
                    aria-current={ativo ? "page" : undefined}
                  >
                    <Icone
                      aria-hidden
                      className="size-[18px] shrink-0"
                      strokeWidth={ativo ? 2.25 : 1.8}
                    />
                    {rotulo}
                    {ativo && <span aria-hidden className="ml-auto size-1.5 rounded-full bg-azul-600" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <aside className="nao-imprimir fixed inset-y-0 left-0 z-50 hidden w-56 flex-col overflow-y-auto border-r border-borda bg-fundo-card lg:flex">
        <Link
          href="/painel"
          aria-label="Ir ao painel"
          className="flex h-16 shrink-0 items-center justify-center border-b border-borda"
        >
          <LogoAplicacao variante="completa" className="h-11 w-auto max-w-[124px]" />
        </Link>
        {navegacao}
      </aside>
      <Botao
        ref={gatilho}
        type="button"
        variante="contorno"
        onClick={() => {
          menu.current?.showModal();
          setAberto(true);
        }}
        className="nao-imprimir fixed top-2.5 left-3 z-30 size-11 bg-fundo-card p-0 lg:hidden"
        aria-label="Abrir menu"
        aria-controls="menu-movel"
        aria-expanded={aberto}
        aria-haspopup="dialog"
        data-menu-trigger
      >
        <Menu aria-hidden className="size-5" />
      </Botao>
      <dialog
        id="menu-movel"
        aria-label="Menu principal"
        ref={menu}
        onClose={() => {
          setAberto(false);
          gatilho.current?.focus({ preventScroll: true });
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="nao-imprimir fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[90vw] overflow-hidden bg-fundo-card text-texto shadow-xl backdrop:bg-superficie-900/45"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-borda px-4">
            <span className="text-base font-semibold">Navegação</span>
            <Botao
              type="button"
              variante="fantasma"
              className="size-11 p-0"
              aria-label="Fechar menu"
              onClick={() => menu.current?.close()}
            >
              <X aria-hidden className="size-5" />
            </Botao>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
            {aberto && navegacao}
          </div>
        </div>
      </dialog>
    </>
  );
}
