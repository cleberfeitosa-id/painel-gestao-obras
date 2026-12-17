"use client";

import { useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { Spinner } from "@/components/ui";
import { corredorDaPolilinha, deslocarPolilinha, limitesDaRegiao, pdfParaPercentual } from "@/lib/pdf/coordenadas";
import { CORES_CORREDOR, situacaoDaTarefa, SITUACAO_TAREFA } from "@/lib/domain/rotulos";
import { agruparMarcadoresPorNome, calcularEspacamentoCircuito, obterLinhasCondutoresCircuito, resumirGeometriasPlanta, resumirTotaisGeometriaPorSituacao, type LinhaQuantitativoPlanta } from "@/lib/painel/visualizacao";
import { cn } from "@/lib/utils";
import type {
  AprovacaoTarefa,
  RegiaoPdf,
  StatusTarefa,
  TipoLocalizacao,
} from "@/lib/supabase/database.types";
import type { DetalheLocalizacaoLevantamento } from "@/components/plantas/tipos";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export type MarcadorPlanta = {
  numero: number;
  titulo: string;
  localizacao_tipo: TipoLocalizacao;
  ponto_x: number | null;
  ponto_y: number | null;
  regiao: RegiaoPdf | null;
  localizacao_detalhe?: DetalheLocalizacaoLevantamento | null;
  status: StatusTarefa;
  aprovacao: AprovacaoTarefa;
};

type Dimensoes = { largura: number; altura: number };

function Numeracao({
  numero,
  cor,
  compact,
}: {
  numero: number;
  cor: string;
  compact: boolean;
}) {
  return (
    <span
      className={cn(
        "marcador-planta-badge flex items-center justify-center rounded-full font-bold text-white shadow ring-1 ring-white/80",
        compact
          ? "h-[clamp(4px,1.6cqi,6px)] w-[clamp(4px,1.6cqi,6px)] text-[0px] ring-0 shadow-none"
          : "h-2 w-2 text-[0px] ring-0 shadow-none",
        cor,
      )}
    >
      {numero}
    </span>
  );
}

export function MiniaturaPlanta({
  urlPdf,
  titulo,
  pageNumber,
  marcadores,
  compact = false,
  quantitativos = [],
  mostrarQuantitativos = false,
  sobreposicao,
}: {
  urlPdf: string;
  titulo: string;
  pageNumber: number;
  marcadores: MarcadorPlanta[];
  compact?: boolean;
  quantitativos?: LinhaQuantitativoPlanta[];
  mostrarQuantitativos?: boolean;
  sobreposicao?: (dimensoes: Dimensoes) => React.ReactNode;
}) {
  const envoltorioRef = useRef<HTMLDivElement>(null);
  const [dimensoes, setDimensoes] = useState<Dimensoes | null>(null);
  const [imagemUrl, setImagemUrl] = useState<string | null>(null);
  const [erro, setErro] = useState(false);

  const capturarCanvas = () => {
    const canvas = envoltorioRef.current?.querySelector("canvas");
    if (canvas && !imagemUrl) setImagemUrl(canvas.toDataURL("image/png"));
  };

  const pronto = imagemUrl !== null && dimensoes !== null;

  return (
    <figure className={cn("quebra-evitar", compact ? "" : "space-y-2")}>
      {!compact && (
        <figcaption className="text-sm font-semibold text-superficie-800">
          {titulo}
        </figcaption>
      )}

      <div className={cn("rounded-lg border border-borda bg-superficie-50", compact ? "flex h-full items-center justify-center overflow-hidden p-1.5" : "p-2")}>
        {!pronto ? (
          <div ref={envoltorioRef}>
            {erro ? (
              <p className="p-6 text-center text-sm text-superficie-500">
                Não foi possível carregar a planta.
              </p>
            ) : (
              <Document
                file={urlPdf}
                onLoadError={() => setErro(true)}
                loading={
                  <div className={cn("flex items-center justify-center", compact ? "min-h-[140px]" : "min-h-[220px]")}>
                    <Spinner tamanho="md" />
                  </div>
                }
                error={
                  <p className="p-6 text-center text-sm text-superficie-500">
                    Não foi possível carregar a planta.
                  </p>
                }
              >
                <Page
                  pageNumber={pageNumber}
                  renderTextLayer={false}
                  renderAnnotationLayer={false}
                  width={compact ? 260 : 640}
                  onLoadSuccess={(page) => {
                    const vp = page.getViewport({ scale: 1 });
                    setDimensoes({ largura: vp.width, altura: vp.height });
                  }}
                  onRenderSuccess={capturarCanvas}
                />
              </Document>
            )}
          </div>
        ) : null}

        {pronto && (
          <div className={cn("relative", compact ? "w-fit max-w-full" : "w-full")}>
            <img
              src={imagemUrl}
              alt={titulo}
              className={cn(
                "rounded border border-borda",
                compact ? "max-h-[210px] max-w-full w-auto" : "w-full",
              )}
            />
            <div className="absolute inset-0">
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
              >
                {sobreposicao?.(dimensoes)}
                {marcadores.flatMap((marcador) => {
                  const situacao = situacaoDaTarefa({ status: marcador.status, aprovacao: marcador.aprovacao });
                  const cor = CORES_CORREDOR[situacao];
                  const paraPontosSvg = (pontos: { x: number; y: number }[]) => pontos
                    .map((ponto) => {
                      const posicao = pdfParaPercentual(ponto, dimensoes.largura, dimensoes.altura);
                      return `${posicao.esquerda.toFixed(3)},${posicao.topo.toFixed(3)}`;
                    })
                    .join(" ");

                  if (marcador.localizacao_tipo === "distancia") {
                    const pontos = marcador.localizacao_detalhe?.pontos ?? [];
                    return pontos.length >= 2
                      ? [<polyline key={marcador.numero} points={paraPontosSvg(pontos)} fill="none" stroke={cor} strokeWidth={compact ? 0.75 : 1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />]
                      : [];
                  }
                  if (marcador.localizacao_tipo === "circuito") {
                    const segmentos = marcador.localizacao_detalhe?.segmentos?.filter((segmento) => segmento.pontos.length >= 2) ?? [];
                    const pontos = marcador.localizacao_detalhe?.pontos ?? [];
                    const geometrias = segmentos.length > 0 ? segmentos.map((segmento) => segmento.pontos) : pontos.length >= 2 ? [pontos] : [];
                    const condutores = obterLinhasCondutoresCircuito(marcador.localizacao_detalhe);
                    const { gap, larguraCorredor } = calcularEspacamentoCircuito(
                      dimensoes.largura,
                      compact,
                      condutores.length,
                    );
                    return geometrias.flatMap((linha, indice) => {
                      const corredor = corredorDaPolilinha(linha, larguraCorredor);
                      const corredorSvg = paraPontosSvg(corredor);
                      return [
                        <polygon key={`${marcador.numero}-corredor-${indice}`} points={corredorSvg} fill={cor} fillOpacity={compact ? 0.5 : 0.6} stroke={cor} strokeWidth={compact ? 0.5 : 0.75} vectorEffect="non-scaling-stroke" />,
                        ...condutores.map((condutor, indiceCondutor) => {
                          const offset = (indiceCondutor - (condutores.length - 1) / 2) * gap;
                          const deslocada = deslocarPolilinha(linha, offset);
                          const pathData = deslocada.map((ponto, indicePonto) => {
                            const posicao = pdfParaPercentual(ponto, dimensoes.largura, dimensoes.altura);
                            return `${indicePonto === 0 ? "M" : "L"} ${posicao.esquerda.toFixed(3)} ${posicao.topo.toFixed(3)}`;
                          }).join(" ");
                          return (
                            <g key={`${marcador.numero}-${indice}-${indiceCondutor}`}>
                              {condutor.strokeContrast && <path d={pathData} fill="none" stroke="#0f172a" strokeWidth={compact ? 2 : 3} opacity={0.7} vectorEffect="non-scaling-stroke" />}
                              <path d={pathData} fill="none" stroke={condutor.cor} strokeWidth={compact ? 1 : condutor.largura} strokeDasharray={condutor.dash} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                            </g>
                          );
                        }),
                      ];
                    });
                  }
                  if (marcador.localizacao_tipo === "area") {
                    const pontos = marcador.localizacao_detalhe?.pontos ?? [];
                    return pontos.length >= 3
                      ? [<polygon key={marcador.numero} points={paraPontosSvg(pontos)} fill={cor} fillOpacity={0.18} stroke={cor} strokeWidth={compact ? 0.75 : 1.25} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />]
                      : [];
                  }
                  return [];
                })}
              </svg>
              {marcadores
                .filter(
                  (m) =>
                    (m.localizacao_tipo === "ponto" || m.localizacao_tipo === "descida") &&
                    m.ponto_x != null &&
                    m.ponto_y != null,
                )
                .map((m) => {
                  const pos = pdfParaPercentual(
                    { x: m.ponto_x!, y: m.ponto_y! },
                    dimensoes.largura,
                    dimensoes.altura,
                  );
                  const cor = SITUACAO_TAREFA[
                    situacaoDaTarefa({ status: m.status, aprovacao: m.aprovacao })
                  ].pino;
                  return (
                    <div
                      key={m.numero}
                      className="absolute -translate-x-1/2 -translate-y-1/2"
                      style={{ left: `${pos.esquerda}%`, top: `${pos.topo}%` }}
                    >
                      <Numeracao numero={m.numero} cor={cor} compact={compact} />
                    </div>
                  );
                })}
              {marcadores
                .filter(
                  (m) => m.localizacao_tipo === "regiao" && m.regiao,
                )
                .map((m) => {
                  const limites = limitesDaRegiao(m.regiao!);
                  if (!limites) return null;
                  const canto1 = pdfParaPercentual(
                    { x: limites.x, y: limites.y },
                    dimensoes.largura,
                    dimensoes.altura,
                  );
                  const canto2 = pdfParaPercentual(
                    { x: limites.x + limites.largura, y: limites.y + limites.altura },
                    dimensoes.largura,
                    dimensoes.altura,
                  );
                  const cor = SITUACAO_TAREFA[
                    situacaoDaTarefa({ status: m.status, aprovacao: m.aprovacao })
                  ].regiao;
                  return (
                    <div
                      key={m.numero}
                      className={cn("absolute", compact ? "border" : "border-2", cor)}
                      style={{
                        left: `${Math.min(canto1.esquerda, canto2.esquerda)}%`,
                        top: `${Math.min(canto1.topo, canto2.topo)}%`,
                        width: `${Math.abs(canto2.esquerda - canto1.esquerda)}%`,
                        height: `${Math.abs(canto2.topo - canto1.topo)}%`,
                      }}
                    >
                      <span className="absolute -left-2 -top-2">
                        <Numeracao
                          numero={m.numero}
                          compact={compact}
                          cor={
                            SITUACAO_TAREFA[
                              situacaoDaTarefa({
                                status: m.status,
                                aprovacao: m.aprovacao,
                              })
                            ].pino
                          }
                        />
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {!compact && mostrarQuantitativos && quantitativos.length > 0 && (
        <div className="space-y-3">
          {(() => {
            const resumo = resumirGeometriasPlanta(marcadores);
            const totais = [
              resumo.distanciaMetros > 0 && `${resumo.distanciaMetros.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m em distâncias`,
              resumo.comprimentoCircuitosMetros > 0 && `${resumo.comprimentoCircuitosMetros.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m de circuitos`,
              resumo.quantidadeCabos > 0 && `${resumo.quantidadeCabos} trechos`,
              resumo.comprimentoCabosMetros > 0 && `${resumo.comprimentoCabosMetros.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m de cabos`,
            ].filter(Boolean) as string[];
            return totais.length > 0 ? (
              <ul aria-label="Totais de geometria" className="flex flex-wrap gap-2">
                {totais.map((total) => <li key={total} className="rounded-full bg-superficie-100 px-2.5 py-1 text-xs font-medium text-superficie-700">{total}</li>)}
              </ul>
            ) : null;
          })()}
          <div className="overflow-x-auto rounded-lg border border-borda">
            <table className="w-full text-left text-xs text-superficie-600">
              <thead className="border-b border-borda bg-superficie-50 text-[11px] font-medium uppercase tracking-wide text-superficie-500">
                <tr>
                  <th scope="col" className="px-3 py-2">Condutor / tipo</th>
                  <th scope="col" className="px-3 py-2">Cor</th>
                  <th scope="col" className="px-3 py-2">Situação</th>
                  <th scope="col" className="px-3 py-2 text-right">Trechos</th>
                  <th scope="col" className="px-3 py-2 text-right">Comprimento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-superficie-100">
                {quantitativos.map((linha) => (
                  <tr key={linha.chave}>
                    <th scope="row" className="px-3 py-2 font-medium text-superficie-700">{linha.tipo}</th>
                    <td className="px-3 py-2">
                      {linha.cor ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border border-borda" style={{ backgroundColor: linha.cor }} />{linha.corNome}</span> : "—"}
                    </td>
                    <td className="px-3 py-2"><span className={`inline-flex rounded-full px-2 py-0.5 ${SITUACAO_TAREFA[linha.situacao].classe}`}>{SITUACAO_TAREFA[linha.situacao].rotulo}</span></td>
                    <td className="px-3 py-2 text-right tabular-nums">{linha.quantidadePinos ?? (linha.quantidadeCabos || "—")}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{linha.comprimentoMetros.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto rounded-lg border border-borda">
            <table className="w-full text-left text-xs text-superficie-600">
              <caption className="px-3 py-2 text-left text-xs font-semibold text-superficie-800">Totais por situação</caption>
              <thead className="border-y border-borda bg-superficie-50 text-[11px] font-medium uppercase tracking-wide text-superficie-500">
                <tr>
                  <th scope="col" className="px-3 py-2">Situação</th>
                  <th scope="col" className="px-3 py-2 text-right">Pinos</th>
                  <th scope="col" className="px-3 py-2 text-right">Distâncias</th>
                  <th scope="col" className="px-3 py-2 text-right">Circuitos</th>
                  <th scope="col" className="px-3 py-2 text-right">Trechos</th>
                  <th scope="col" className="px-3 py-2 text-right">Metragem de cabos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-superficie-100">
                {resumirTotaisGeometriaPorSituacao(marcadores).map((total) => (
                  <tr key={total.situacao}>
                    <th scope="row" className="px-3 py-2 font-medium text-superficie-700">{SITUACAO_TAREFA[total.situacao].rotulo}</th>
                    <td className="px-3 py-2 text-right tabular-nums">{total.quantidadePinos || "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{total.distanciaMetros ? `${total.distanciaMetros.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m` : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{total.comprimentoCircuitosMetros ? `${total.comprimentoCircuitosMetros.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m` : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{total.quantidadeCabos || "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{total.comprimentoCabosMetros ? `${total.comprimentoCabosMetros.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!compact && marcadores.length > 0 && (
        <div className="space-y-3">
          <ol className="space-y-2 text-xs text-superficie-600">
          {agruparMarcadoresPorNome(marcadores).map((grupo) => {
            const m = grupo.marcadores[0];
            const sit = situacaoDaTarefa({
              status: m.status,
              aprovacao: m.aprovacao,
            });
            return (
              <li key={grupo.chave} className="rounded-md border border-borda bg-white px-3 py-2">
                <div className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-superficie-300 text-[9px] font-bold text-white">
                  {grupo.quantidade}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-superficie-800">
                    {grupo.titulo}
                  </span>
                  {grupo.quantidade > 1 && <span className="ml-1 text-superficie-500">× {grupo.quantidade}</span>}
                  <span className="ml-1 text-superficie-500">
                    · {SITUACAO_TAREFA[sit].rotulo}
                  </span>
                </span>
                </div>
                {grupo.quantidade > 1 && (
                  <ul className="mt-1.5 ml-6 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-superficie-500">
                    {grupo.marcadores.map((marcador) => {
                      const situacao = situacaoDaTarefa({ status: marcador.status, aprovacao: marcador.aprovacao });
                      return <li key={marcador.numero}>#{marcador.numero} · {SITUACAO_TAREFA[situacao].rotulo}</li>;
                    })}
                  </ul>
                )}
              </li>
            );
          })}
          </ol>
        </div>
      )}
    </figure>
  );
}
