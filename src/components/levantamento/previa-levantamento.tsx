"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MiniaturaPlanta } from "@/components/relatorios/miniatura-planta-dinamica";
import { pdfParaPercentual } from "@/lib/pdf/coordenadas";
import type { ItemLevantamento } from "@/lib/levantamento/tipos";
import type { LevantamentoComRelacoes } from "./lista-levantamentos";

export function PreviaLevantamento({
  item,
}: {
  item: LevantamentoComRelacoes;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [visivel, mostrar] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entrada]) => {
        if (entrada.isIntersecting) {
          mostrar(true);
          observer.disconnect();
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const itens = (Array.isArray(item.itens)
    ? item.itens
    : []) as unknown as ItemLevantamento[];
  return (
    <Link
      ref={ref}
      href={"/levantamento/" + item.id}
      prefetch={false}
      aria-label={"Abrir prévia do levantamento " + item.nome}
      className="relative grid h-52 place-items-center overflow-hidden rounded-t-xl border-b border-borda bg-superficie-50 [&_figure]:h-full [&_figure]:w-full"
    >
      {item.urlPdf && visivel ? (
        <MiniaturaPlanta
          urlPdf={item.urlPdf}
          titulo={item.tituloPlanta ?? item.nome}
          compact
          pageNumber={item.pagina}
          marcadores={[]}
          sobreposicao={({ largura, altura }) =>
            itens.map((i, n) => {
              if (!Array.isArray(i?.pontos) || !i.pontos.length) return null;
              const pts = i.pontos.map((p) =>
                pdfParaPercentual(p, largura, altura),
              );
              const cor = /^#[0-9a-f]{6}$/i.test(i.cor) ? i.cor : "#0369a1";
              if (pts.length === 1)
                return (
                  <circle
                    key={n}
                    cx={pts[0].esquerda}
                    cy={pts[0].topo}
                    r="0.98"
                    fill={cor}
                    stroke="white"
                    strokeWidth="0.25"
                  />
                );
              const Forma = i.tipo === "area" ? "polygon" : "polyline";
              return (
                <Forma
                  key={n}
                  points={pts.map((p) => p.esquerda + "," + p.topo).join(" ")}
                  stroke={cor}
                  fill={i.tipo === "area" ? cor : "none"}
                  fillOpacity=".2"
                  strokeWidth="1.65"
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                />
              );
            })
          }
        />
      ) : (
        <span className="text-sm text-superficie-500">
          {item.urlPdf
            ? "Carregando prévia…"
            : "Prévia indisponível · Abrir levantamento"}
        </span>
      )}
      <span className="absolute bottom-2 left-3 rounded bg-superficie-900/85 px-2 py-1 text-xs font-medium text-white">
        Página {item.pagina}
      </span>
    </Link>
  );
}
