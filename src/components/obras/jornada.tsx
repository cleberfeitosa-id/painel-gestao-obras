"use client";

import { useEffect, useEffectEvent, useRef, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Botao } from "@/components/ui";
import { retornoModulo, type ModuloObra } from "@/lib/navegacao";
import { comRetorno } from "@/lib/jornada-obras";

// Os filtros viajam na URL. A posicao e local a esta aba, por tela de origem.
export function LinkJornada({
  href,
  children,
  className,
  vista,
  prefetch,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  vista?: string;
  prefetch?: boolean;
}) {
  const rota = usePathname();
  const params = useSearchParams();
  const origem = params.size ? `${rota}?${params}` : rota;
  const ref = useRef<HTMLAnchorElement>(null);
  return (
    <Link
      ref={ref}
      prefetch={prefetch}
      href={comRetorno(href, origem)}
      className={className}
      data-jornada={href}
      onNavigate={() => {
        try {
          sessionStorage.setItem(
            `jornada:${rota}`,
            JSON.stringify({
              indice: Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-jornada]"))
                .filter((a) => a.dataset.jornada === href)
                .indexOf(ref.current!),
              origem,
              href,
              y: window.scrollY,
              topo: ref.current?.getBoundingClientRect().top,
              vista,
            }),
          );
        } catch {
          /* A URL continua suficiente sem armazenamento local. */
        }
      }}
    >
      {children}
    </Link>
  );
}

// Os controles da origem precisam ser repostos antes de localizar o link no DOM.
export function useRetomarVista(restaurar: (vista: string) => void) {
  const rota = usePathname();
  const params = useSearchParams();
  const retomar = useEffectEvent(restaurar);
  useEffect(() => {
    const origem = params.size ? `${rota}?${params}` : rota;
    try {
      const salvo = JSON.parse(sessionStorage.getItem(`jornada:${rota}`) ?? "null");
      if (salvo?.origem === origem && typeof salvo.vista === "string") retomar(salvo.vista);
    } catch {
      /* A vista local e opcional. */
    }
  }, [rota, params]);
}

export function RetomarPosicao() {
  const rota = usePathname();
  const params = useSearchParams();
  const aviso = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (aviso.current) aviso.current.hidden = true;
    const chave = `jornada:${rota}`;
    const origem = params.size ? `${rota}?${params}` : rota;
    try {
      const salvo = JSON.parse(sessionStorage.getItem(chave) ?? "null");
      if (salvo?.origem !== origem) return;
      const frame = requestAnimationFrame(() => {
        sessionStorage.removeItem(chave);
        const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-jornada]")).filter(
          (a) => a.dataset.jornada === salvo.href,
        );
        const link = links[salvo.indice]?.getClientRects().length
          ? links[salvo.indice]
          : links.find((a) => a.getClientRects().length);
        if (link) {
          link.focus({ preventScroll: true });
          window.scrollBy({ top: link.getBoundingClientRect().top - salvo.topo, behavior: "instant" });
        } else {
          window.scrollTo({ top: salvo.y, behavior: "instant" });
          if (aviso.current) {
            aviso.current.hidden = false;
            aviso.current.focus({ preventScroll: true });
          }
        }
      });
      return () => cancelAnimationFrame(frame);
    } catch {
      /* Sem posicao salva. */
    }
  }, [rota, params]);
  return (
    <p ref={aviso} hidden tabIndex={-1} role="status" className="rounded-lg bg-info-fundo p-3 text-sm">
      O item não aparece mais nesta lista. Os filtros foram mantidos.
    </p>
  );
}

export function VoltarJornada({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-azul-700 hover:underline"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {children}
    </Link>
  );
}

export function FalhaConsulta({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-perigo/30 bg-perigo/5 p-4 text-sm"
    >
      {children}
      <Botao variante="contorno" carregando={pendente} onClick={() => iniciar(() => router.refresh())}>
        <RefreshCw aria-hidden className="size-4" />
        Tentar novamente
      </Botao>
    </div>
  );
}

// No IFC o proprio visualizador define tamanho, icone e texto do atalho.
export function VoltarModulo({
  modulo,
  obra,
  children,
  className,
}: {
  modulo: ModuloObra;
  obra: string;
  children?: ReactNode;
  className?: string;
}) {
  const params = useSearchParams();
  const { href, rotulo } = retornoModulo(params.get("voltar"), modulo, obra);
  if (children) {
    return (
      <Link href={href} aria-label={rotulo} title={rotulo} className={className}>
        {children}
      </Link>
    );
  }
  return <VoltarJornada href={href}>{rotulo}</VoltarJornada>;
}
