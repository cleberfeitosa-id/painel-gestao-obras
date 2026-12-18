"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronRight, HardHat, LogOut } from "lucide-react";
import { contextoNavegacao } from "@/lib/navegacao";
import { GRUPOS } from "@/components/layout/navegacao";
import { sair } from "@/app/login/acoes";
import { Avatar, Botao, LogoAplicacao } from "@/components/ui";
import { PAPEL_USUARIO } from "@/lib/domain/rotulos";
import type { PerfilRow } from "@/lib/supabase/database.types";

interface CabecalhoProps {
  perfil: PerfilRow;
}

export function Cabecalho({ perfil }: CabecalhoProps) {
  const rota = usePathname();
  const { atual, obra, seletor } = contextoNavegacao(rota, useSearchParams());
  const grupo = GRUPOS.find((g) => g.itens.some((i) => i.chave === atual));
  const item = grupo?.itens.find((i) => i.chave === atual);
  const papelRotulo = PAPEL_USUARIO[perfil.papel]?.rotulo ?? perfil.papel;

  return (
    <header className="nao-imprimir sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-borda bg-fundo-card px-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center pl-12 lg:hidden">
        <LogoAplicacao variante="horizontal" className="h-6 w-auto max-w-full" />
      </div>

      {grupo && item && (
        <div className="hidden items-center gap-2 text-sm text-superficie-600 lg:flex">
          {obra && rota !== `/obras/${obra}` ? (
            <Link
              href={`/obras/${obra}`}
              className="inline-flex min-h-11 items-center gap-2 font-medium hover:text-azul-700"
            >
              <HardHat aria-hidden className="size-4" /> Resumo da obra
            </Link>
          ) : (
            grupo.titulo
          )}
          <ChevronRight aria-hidden className="size-4 text-superficie-400" />
          <span className="font-semibold text-texto">{item.rotulo}</span>
          {seletor && (
            <>
              <ChevronRight aria-hidden className="size-4 text-superficie-400" /> Escolher obra
            </>
          )}
        </div>
      )}
      <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
        <div className="hidden min-w-0 text-right sm:block">
          <p className="max-w-52 truncate text-sm font-medium text-superficie-900">{perfil.nome}</p>
          <p className="text-xs text-superficie-500">{papelRotulo}</p>
        </div>
        <Avatar nome={perfil.nome} tamanho="md" />

        <form action={sair}>
          <Botao type="submit" variante="fantasma" className="px-2 sm:px-3">
            <LogOut aria-hidden className="size-4" /> Sair
          </Botao>
        </form>
      </div>
    </header>
  );
}
