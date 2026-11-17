"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Document, Page, pdfjs } from "react-pdf";
import { Eye, EyeOff, ZoomIn, ZoomOut, AlertTriangle, Trash2, FileDown, Contrast, Crosshair, Crop } from "lucide-react";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import dynamic from "next/dynamic";

import { Botao, Cartao } from "@/components/ui";
import { CORES_CORREDOR, situacaoDaTarefa } from "@/lib/domain/rotulos";
import type {
  AprovacaoTarefa,
  RegiaoPdf,
  StatusTarefa,
  TipoLocalizacao,
} from "@/lib/supabase/database.types";
import type { DetalheLocalizacaoLevantamento } from "@/components/plantas/tipos";

const ModalExportarCompatibilizacao = dynamic(
  () => import("./modal-exportar-compatibilizacao").then((m) => m.ModalExportarCompatibilizacao),
  { ssr: false }
);
import { calcularMatrizTransformacao, normalizarRetanguloPdf, pontoMaisProximo, referenciasCompatibilizacaoValidas, type PontoCompatibilizacao, type RetanguloPdf } from "./math";
import { extrairVerticesVetoriaisPdf } from "./vetores-pdf";
import {
  adicionarPlantaCompatibilizacao,
  atualizarPlantaCompatibilizacao,
  removerPlantaCompatibilizacao,
  criarChoqueCompatibilizacao
} from "@/app/(protegido)/obras/[id]/compatibilizacoes/acoes";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

function hexParaRgbaCompor(hex: string, alfa: number): string {
  if (!hex) return `rgba(0, 0, 0, ${alfa})`;
  const h = hex.replace("#", "");
  const num = parseInt(h, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alfa})`;
}

export interface TarefaItem {
  id: string;
  titulo: string;
  status: StatusTarefa;
  aprovacao: AprovacaoTarefa;
  localizacao_tipo?: TipoLocalizacao;
  regiao?: RegiaoPdf;
  localizacao_detalhe?: DetalheLocalizacaoLevantamento;
  executor_id: string | null;
  planta_id: string;
  ponto_x: number | null;
  ponto_y: number | null;
  executores?: {
    id: string;
    nome: string;
  } | null;
  [key: string]: unknown;
}

export interface ChoqueItem {
  id: string;
  ponto_x: number;
  ponto_y: number;
  descricao: string;
  status?: string;
}

export interface PlantaItem {
  id: string;
  planta_id: string;
  pagina: number;
  e_base: boolean;
  ref1_x: number;
  ref1_y: number;
  ref2_x: number;
  ref2_y: number;
  cor_identificacao: string;
  opacidade: number;
  visivel: boolean;
  urlPdf: string | null;
  dimensoes: { largura: number; altura: number } | null;
  plantas: {
    id: string;
    nome: string;
  };
  [key: string]: unknown;
}

interface Props {
  obraNome: string;
  compatibilizacao: {
    id: string;
    nome: string;
    [key: string]: unknown;
  };
  plantasPreCarregadas: PlantaItem[];
  plantasDisponiveis: { id: string; nome: string }[];
  tarefas: TarefaItem[];
  choques: ChoqueItem[];
}

interface ResultadoSnap {
  ponto: PontoCompatibilizacao;
  fonte: "esta planta" | "outra planta";
  distancia: number;
  valido: boolean;
}

export default function VisualizadorCompatibilizacao({ obraNome, compatibilizacao, plantasPreCarregadas, plantasDisponiveis, tarefas, choques: choquesIniciais }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const composicaoRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  
  const [plantasComp, setPlantasComp] = useState<PlantaItem[]>(
    [...plantasPreCarregadas].sort((a, b) => (a.e_base === b.e_base ? 0 : a.e_base ? -1 : 1))
  );
  const [choques, setChoques] = useState<ChoqueItem[]>(choquesIniciais);
  const [marcandoRef, setMarcandoRef] = useState<{plantaId: string, refIndex: 1 | 2} | null>(null);
  const [referenciasPendentes, setReferenciasPendentes] = useState<{
    plantaId: string;
    ref1: PontoCompatibilizacao | null;
    ref2: PontoCompatibilizacao | null;
  } | null>(null);
  
  const [escala, setEscala] = useState(1);
  const [renderEscala, setRenderEscala] = useState(1);
  
  const [filtroExecutor, setFiltroExecutor] = useState("todos");
  const [statusSelecionados, setStatusSelecionados] = useState<Set<string>>(new Set(["pendente", "em_execucao", "concluido"]));
  const [plantasSelecionadas, setPlantasSelecionadas] = useState<Set<string>>(new Set(plantasPreCarregadas.map(p => p.planta_id)));
  const [transparenciaTarefas, setTransparenciaTarefas] = useState(0);
  const [transparenciaBordas, setTransparenciaBordas] = useState(0);
  const [modoChoque, setModoChoque] = useState(false);
  const [novoChoquePonto, setNovoChoquePonto] = useState<{x: number, y: number} | null>(null);
  const [descChoque, setDescChoque] = useState("");
  const [modalExportar, setModalExportar] = useState(false);
  const [plantaDestaque, setPlantaDestaque] = useState<string | null>(null);
  const [alterandoPlanta, setAlterandoPlanta] = useState(false);
  const [modoSelecaoViewport, setModoSelecaoViewport] = useState(false);
  const [viewportInicio, setViewportInicio] = useState<PontoCompatibilizacao | null>(null);
  const [viewportAtual, setViewportAtual] = useState<PontoCompatibilizacao | null>(null);
  const [viewportExportacao, setViewportExportacao] = useState<RetanguloPdf | null>(null);
  const [snapPreview, setSnapPreview] = useState<ResultadoSnap | null>(null);
  const [verticesVetoriais, setVerticesVetoriais] = useState<Record<string, PontoCompatibilizacao[]>>({});
  const [estadoVerticesVetoriais, setEstadoVerticesVetoriais] = useState<Record<string, "carregando" | "concluido" | "erro">>({});
  const extracoesVetoriaisEmAndamento = useRef(new Set<string>());

  const gruposTarefas = Array.from(new Set(tarefas.map(t => t.titulo))).sort();
  const [gruposVisiveis, setGruposVisiveis] = useState<Set<string>>(new Set(gruposTarefas));

  const alternarGrupo = (titulo: string) => {
    const novo = new Set(gruposVisiveis);
    if (novo.has(titulo)) novo.delete(titulo);
    else novo.add(titulo);
    setGruposVisiveis(novo);
  };

  const alternarStatus = (status: string) => {
    const novo = new Set(statusSelecionados);
    if (novo.has(status)) novo.delete(status);
    else novo.add(status);
    setStatusSelecionados(novo);
  };

  const alternarPlanta = (plantaId: string) => {
    const novo = new Set(plantasSelecionadas);
    if (novo.has(plantaId)) novo.delete(plantaId);
    else novo.add(plantaId);
    setPlantasSelecionadas(novo);
  };

  useEffect(() => {
    const timer = setTimeout(() => setRenderEscala(escala), 150);
    return () => clearTimeout(timer);
  }, [escala]);

  const plantaBase = plantasComp.find(p => p.e_base);

  const telaParaBasePdf = (clientX: number, clientY: number) => {
    if (!plantaBase?.dimensoes || !containerRef.current) return null;
    const rect = composicaoRef.current?.getBoundingClientRect() ?? containerRef.current.getBoundingClientRect();
    const cssX = (clientX - rect.left) / escala;
    const cssY = (clientY - rect.top) / escala;
    
    const pdfX = cssX;
    const pdfY = plantaBase.dimensoes.altura - cssY;
    
    return { x: pdfX, y: pdfY };
  };

  const matrizDaPlanta = useCallback((planta: PlantaItem) => {
    if (planta.e_base || !plantaBase?.dimensoes || !planta.dimensoes) {
      return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    }
        if (!referenciasCompatibilizacaoValidas(planta) || !referenciasCompatibilizacaoValidas(plantaBase)) {
      return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    }
    return calcularMatrizTransformacao(
      { x: plantaBase.ref1_x, y: plantaBase.dimensoes.altura - plantaBase.ref1_y },
      { x: plantaBase.ref2_x, y: plantaBase.dimensoes.altura - plantaBase.ref2_y },
      { x: planta.ref1_x, y: planta.dimensoes.altura - planta.ref1_y },
      { x: planta.ref2_x, y: planta.dimensoes.altura - planta.ref2_y },
    );
  }, [plantaBase]);

  const aplicarMatriz = useCallback((matriz: ReturnType<typeof matrizDaPlanta>, ponto: PontoCompatibilizacao) => ({
    x: matriz.a * ponto.x + matriz.c * ponto.y + matriz.e,
    y: matriz.b * ponto.x + matriz.d * ponto.y + matriz.f,
  }), []);

  const inverterMatriz = (matriz: ReturnType<typeof matrizDaPlanta>, ponto: PontoCompatibilizacao) => {
    const determinante = matriz.a * matriz.d - matriz.b * matriz.c;
    if (Math.abs(determinante) < 0.000001) return ponto;
    const x = ponto.x - matriz.e;
    const y = ponto.y - matriz.f;
    return {
      x: (matriz.d * x - matriz.c * y) / determinante,
      y: (-matriz.b * x + matriz.a * y) / determinante,
    };
  };

  const pontosDaPlanta = useCallback((planta: PlantaItem): PontoCompatibilizacao[] => {
    const pontos: PontoCompatibilizacao[] = [];
    const adicionar = (x: number | null | undefined, y: number | null | undefined) => {
      if (typeof x === "number" && typeof y === "number") pontos.push({ x, y });
    };
    adicionar(planta.ref1_x, planta.ref1_y);
    adicionar(planta.ref2_x, planta.ref2_y);
    (verticesVetoriais[planta.id] ?? []).forEach((ponto) => adicionar(ponto.x, ponto.y));
    tarefas.filter((t) => t.planta_id === planta.planta_id).forEach((t) => {
      adicionar(t.ponto_x, t.ponto_y);
      const vertices = t.localizacao_tipo === "regiao" && t.regiao?.vertices
        ? t.regiao.vertices
        : t.localizacao_detalhe?.pontos;
      if (Array.isArray(vertices)) vertices.forEach((p) => adicionar(p.x, p.y));
    });
    if (planta.e_base) choques.forEach((c) => adicionar(c.ponto_x, c.ponto_y));
    return pontos;
  }, [verticesVetoriais, tarefas, choques]);

  const indiceSnap = useMemo(() => {
    const tamanhoCelula = 32;
    const celulas = new Map<string, { plantaId: string; pontoLocal: PontoCompatibilizacao; pontoComposicao: PontoCompatibilizacao }[]>();
    const todos: { plantaId: string; pontoLocal: PontoCompatibilizacao; pontoComposicao: PontoCompatibilizacao }[] = [];
    const indicesLocais = new Map<string, { celulas: Map<string, PontoCompatibilizacao[]>; todos: PontoCompatibilizacao[] }>();

    for (const planta of plantasComp) {
      if (!planta.dimensoes) continue;
      const pontosLocais = verticesVetoriais[planta.id] ?? [];
      const celulasLocais = new Map<string, PontoCompatibilizacao[]>();
      for (const ponto of pontosLocais) {
        const chave = `${Math.floor(ponto.x / tamanhoCelula)}:${Math.floor(ponto.y / tamanhoCelula)}`;
        const itens = celulasLocais.get(chave) ?? [];
        itens.push(ponto);
        celulasLocais.set(chave, itens);
      }
      indicesLocais.set(planta.id, { celulas: celulasLocais, todos: pontosLocais });

      if (!planta.visivel) continue;
      const matriz = matrizDaPlanta(planta);
      for (const ponto of pontosDaPlanta(planta)) {
        const composicao = aplicarMatriz(matriz, {
          x: ponto.x,
          y: planta.dimensoes.altura - ponto.y,
        });
        const candidato = { plantaId: planta.id, pontoLocal: ponto, pontoComposicao: composicao };
        todos.push(candidato);
        const celulaX = Math.floor(composicao.x / tamanhoCelula);
        const celulaY = Math.floor(composicao.y / tamanhoCelula);
        const chaveCelula = `${celulaX}:${celulaY}`;
        const pontosCelula = celulas.get(chaveCelula) ?? [];
        pontosCelula.push(candidato);
        celulas.set(chaveCelula, pontosCelula);
      }
    }

    return { celulas, todos, indicesLocais, tamanhoCelula };
  }, [plantasComp, pontosDaPlanta, matrizDaPlanta, aplicarMatriz, verticesVetoriais]);

  const candidatosProximos = (ponto: PontoCompatibilizacao, raio: number) => {
    const { celulas, todos, tamanhoCelula } = indiceSnap;
    const minX = Math.floor((ponto.x - raio) / tamanhoCelula);
    const maxX = Math.floor((ponto.x + raio) / tamanhoCelula);
    const minY = Math.floor((ponto.y - raio) / tamanhoCelula);
    const maxY = Math.floor((ponto.y + raio) / tamanhoCelula);
    const quantidadeCelulas = (maxX - minX + 1) * (maxY - minY + 1);
    if (quantidadeCelulas > 64) return todos;

    const proximos: { plantaId: string; pontoLocal: PontoCompatibilizacao; pontoComposicao: PontoCompatibilizacao }[] = [];
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        proximos.push(...(celulas.get(`${x}:${y}`) ?? []));
      }
    }
    return proximos;
  };

  const verticesLocaisProximos = (plantaId: string, ponto: PontoCompatibilizacao, raio: number) => {
    const indice = indiceSnap.indicesLocais.get(plantaId);
    if (!indice) return [];
    const minX = Math.floor((ponto.x - raio) / indiceSnap.tamanhoCelula);
    const maxX = Math.floor((ponto.x + raio) / indiceSnap.tamanhoCelula);
    const minY = Math.floor((ponto.y - raio) / indiceSnap.tamanhoCelula);
    const maxY = Math.floor((ponto.y + raio) / indiceSnap.tamanhoCelula);
    const resultado: PontoCompatibilizacao[] = [];
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        resultado.push(...(indice.celulas.get(`${x}:${y}`) ?? []));
      }
    }
    return resultado;
  };

  const verticeLocalMaisProximo = (plantaId: string, ponto: PontoCompatibilizacao) => {
    const indice = indiceSnap.indicesLocais.get(plantaId);
    if (!indice) return null;
    const celulaCentralX = Math.floor(ponto.x / indiceSnap.tamanhoCelula);
    const celulaCentralY = Math.floor(ponto.y / indiceSnap.tamanhoCelula);
    let melhor: PontoCompatibilizacao | null = null;
    let menorDistancia = Number.POSITIVE_INFINITY;
    const planta = plantasComp.find((item) => item.id === plantaId);
    if (!planta?.dimensoes) return null;
    const maxAnel = Math.ceil(Math.max(planta.dimensoes.largura, planta.dimensoes.altura) / indiceSnap.tamanhoCelula);

    for (let anel = 0; anel <= maxAnel; anel += 1) {
      for (let x = celulaCentralX - anel; x <= celulaCentralX + anel; x += 1) {
        for (let y = celulaCentralY - anel; y <= celulaCentralY + anel; y += 1) {
          if (anel > 0 && x !== celulaCentralX - anel && x !== celulaCentralX + anel && y !== celulaCentralY - anel && y !== celulaCentralY + anel) continue;
          for (const candidato of indice.celulas.get(`${x}:${y}`) ?? []) {
            const distancia = Math.hypot(ponto.x - candidato.x, ponto.y - candidato.y);
            if (distancia < menorDistancia) {
              melhor = candidato;
              menorDistancia = distancia;
            }
          }
        }
      }

      const esquerda = ponto.x - (celulaCentralX - anel) * indiceSnap.tamanhoCelula;
      const direita = (celulaCentralX + anel + 1) * indiceSnap.tamanhoCelula - ponto.x;
      const baixo = ponto.y - (celulaCentralY - anel) * indiceSnap.tamanhoCelula;
      const cima = (celulaCentralY + anel + 1) * indiceSnap.tamanhoCelula - ponto.y;
      if (melhor && menorDistancia <= Math.min(esquerda, direita, baixo, cima)) break;
    }
    return melhor ? { ponto: melhor, distancia: menorDistancia } : null;
  };

  const pontoLocalDaTela = (e: Pick<MouseEvent, "clientX" | "clientY">, planta: PlantaItem) => {
    if (!planta.dimensoes) return null;
    const composicao = composicaoRef.current;
    if (!composicao) return null;
    const rect = composicao.getBoundingClientRect();
    const telaLocal = {
      x: (e.clientX - rect.left) / escala,
      y: (e.clientY - rect.top) / escala,
    };
    const localRenderizado = inverterMatriz(matrizDaPlanta(planta), telaLocal);
    return {
      x: localRenderizado.x,
      y: planta.dimensoes.altura - localRenderizado.y,
    };
  };

  const snapDaPlanta = (planta: PlantaItem, ponto: PontoCompatibilizacao): ResultadoSnap | null => {
    if (!planta.dimensoes || !plantaBase?.dimensoes) return null;
    const matrizAlvo = matrizDaPlanta(planta);
    const escalaAlvo = Math.hypot(matrizAlvo.a, matrizAlvo.b);
    const raioPdf = 24 / (escala * escalaAlvo);
    const candidatosLocais = verticesLocaisProximos(planta.id, ponto, raioPdf);
    const verticeLocal = pontoMaisProximo(ponto, candidatosLocais, raioPdf);
    if (verticeLocal) {
      return {
        ponto: verticeLocal,
        fonte: "esta planta",
        distancia: Math.hypot(ponto.x - verticeLocal.x, ponto.y - verticeLocal.y),
        valido: true,
      };
    }

    const maisProximoLocal = verticeLocalMaisProximo(planta.id, ponto);

    const pontoPagina = {
      x: ponto.x,
      y: planta.dimensoes.altura - ponto.y,
    };
    const pontoComposicao = aplicarMatriz(matrizAlvo, pontoPagina);
    let melhor: { plantaId: string; pontoLocal: PontoCompatibilizacao; pontoComposicao: PontoCompatibilizacao } | null = null;
    let menorDistancia = raioPdf;
    for (const candidato of candidatosProximos(pontoComposicao, raioPdf)) {
      if (candidato.plantaId === planta.id || plantasComp.find((item) => item.id === candidato.plantaId)?.visivel !== true) continue;
      const distancia = Math.hypot(
        pontoComposicao.x - candidato.pontoComposicao.x,
        pontoComposicao.y - candidato.pontoComposicao.y,
      );
      if (distancia < menorDistancia) {
        melhor = candidato;
        menorDistancia = distancia;
      }
    }
    if (!melhor) {
      return maisProximoLocal ? {
        ponto: maisProximoLocal.ponto,
        fonte: "esta planta",
        distancia: maisProximoLocal.distancia,
        valido: false,
      } : null;
    }
    const localComposicao = inverterMatriz(matrizAlvo, melhor.pontoComposicao);
    const pontoLocal = { x: localComposicao.x, y: planta.dimensoes.altura - localComposicao.y };
    const distancia = Math.hypot(pontoComposicao.x - melhor.pontoComposicao.x, pontoComposicao.y - melhor.pontoComposicao.y);
    return {
      ponto: pontoLocal,
      fonte: "outra planta",
      distancia,
      valido: distancia < raioPdf,
    };
  };

  const aoClicarPlanta = async (e: React.MouseEvent) => {
    if (modoSelecaoViewport) return;
    if (marcandoRef) {
      const planta = plantasComp.find((item) => item.id === marcandoRef.plantaId);
      if (!planta?.dimensoes) return;
      const pontoLocal = pontoLocalDaTela(e, planta);
      if (!pontoLocal) return;
      const resultadoSnap = snapDaPlanta(planta, pontoLocal);
      const ponto = resultadoSnap?.valido ? resultadoSnap.ponto : pontoLocal;
      void capturarReferencia(planta, marcandoRef.refIndex, ponto);
      return;
    }
    const pt = telaParaBasePdf(e.clientX, e.clientY);
    if (!pt) return;

    if (modoChoque && !novoChoquePonto) {
      setNovoChoquePonto(pt);
    }
  };

  const iniciarMarcacaoReferencia = (plantaId: string, refIndex: 1 | 2) => {
    setModoSelecaoViewport(false);
    setModoChoque(false);
    setReferenciasPendentes({ plantaId, ref1: null, ref2: null });
    setMarcandoRef({ plantaId, refIndex });
  };

  const capturarReferencia = async (planta: PlantaItem, refIndex: 1 | 2, ponto: PontoCompatibilizacao) => {
    const pendentes = referenciasPendentes?.plantaId === planta.id
      ? referenciasPendentes
      : { plantaId: planta.id, ref1: null, ref2: null };
    const atualizados = {
      ...pendentes,
      [refIndex === 1 ? "ref1" : "ref2"]: ponto,
    };
    const proximoIndex: 1 | 2 = refIndex === 1 ? 2 : 1;
    const proximoPonto = proximoIndex === 1 ? atualizados.ref1 : atualizados.ref2;

    if (proximoPonto && Math.hypot(proximoPonto.x - ponto.x, proximoPonto.y - ponto.y) < 1) {
      window.alert("Selecione dois vertices distintos para alinhar a planta.");
      return;
    }

    if (!proximoPonto) {
      setReferenciasPendentes(atualizados);
      setMarcandoRef({ plantaId: planta.id, refIndex: proximoIndex });
      return;
    }

    const dados = {
      ref1_x: atualizados.ref1!.x,
      ref1_y: atualizados.ref1!.y,
      ref2_x: atualizados.ref2!.x,
      ref2_y: atualizados.ref2!.y,
    };
    const resultado = await atualizarPlantaCompatibilizacao(planta.id, dados);
    if (resultado.error) {
      console.error("Erro ao salvar referencias da planta:", resultado.error);
      window.alert("Nao foi possivel salvar os pontos de referencia.");
      return;
    }
    setPlantasComp((anteriores) => anteriores.map((item) => item.id === planta.id ? { ...item, ...dados } : item));
    setReferenciasPendentes(null);
    setMarcandoRef(null);
  };

  const salvarChoque = async () => {
    if (!novoChoquePonto || !descChoque) return;
    const { error } = await criarChoqueCompatibilizacao(compatibilizacao.id, novoChoquePonto.x, novoChoquePonto.y, descChoque);
    if (!error) {
      setChoques([...choques, { 
        id: Math.random().toString(), 
        ponto_x: novoChoquePonto.x, 
        ponto_y: novoChoquePonto.y, 
        descricao: descChoque 
      }]);
      setNovoChoquePonto(null);
      setDescChoque("");
      setModoChoque(false);
    }
  };

  const addPlanta = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const plantaId = e.target.value;
    e.target.value = "";
    if (!plantaId || alterandoPlanta) return;

    setAlterandoPlanta(true);
    try {
      const resultado = await adicionarPlantaCompatibilizacao(compatibilizacao.id, plantaId);
      if (resultado.error) {
        console.error("Erro ao adicionar planta à compatibilização:", resultado.error);
        window.alert("Não foi possível adicionar a planta à compatibilização.");
        return;
      }
      router.refresh();
    } finally {
      setAlterandoPlanta(false);
    }
  };

  const removerPlanta = async (id: string) => {
    if (!confirm("Remover planta?")) return;
    setAlterandoPlanta(true);
    try {
      const resultado = await removerPlantaCompatibilizacao(id);
      if (resultado.error) {
        console.error("Erro ao remover planta da compatibilização:", resultado.error);
        window.alert("Não foi possível remover a planta da compatibilização.");
        return;
      }
      router.refresh();
    } finally {
      setAlterandoPlanta(false);
    }
  };

  const toggleVisivel = async (p: PlantaItem) => {
    const newVal = !p.visivel;
    setPlantasComp(prev => prev.map(x => x.id === p.id ? { ...x, visivel: newVal } : x));
    await atualizarPlantaCompatibilizacao(p.id, { visivel: newVal });
  };

  const updateOpacidade = async (p: PlantaItem, val: number) => {
    setPlantasComp(prev => prev.map(x => x.id === p.id ? { ...x, opacidade: val } : x));
    await atualizarPlantaCompatibilizacao(p.id, { opacidade: val });
  };

  const tarefasFiltradas = tarefas.filter((t) => {
    if (statusSelecionados.size > 0 && !statusSelecionados.has(t.status)) return false;
    if (filtroExecutor !== "todos" && t.executores?.nome !== filtroExecutor) return false;
    if (!gruposVisiveis.has(t.titulo)) return false;
    if (plantasSelecionadas.size > 0 && !plantasSelecionadas.has(t.planta_id)) return false;
    const plantaVisivel = plantasComp.find(p => p.planta_id === t.planta_id)?.visivel;
    if (!plantaVisivel) return false;
    return true;
  });

  const tarefasExportaveis = tarefasFiltradas.filter((t) => {
    const temPonto = t.ponto_x !== null && t.ponto_y !== null;
    const pontos = t.localizacao_tipo === "regiao" && t.regiao?.vertices
      ? t.regiao.vertices
      : t.localizacao_detalhe?.pontos;
    return temPonto || (Array.isArray(pontos) && pontos.length > 1);
  });

  const executores: string[] = Array.from(new Set(tarefas.map((t) => t.executores?.nome).filter(Boolean))) as string[];

  const safeRenderEscala = Math.min(renderEscala, 2.5);

  const filtroDaPlanta = (plantaId: string, indice: number) => {
    if (plantaDestaque === plantaId) return "grayscale(1) contrast(4)";

    const brilho = 0.72 + ((indice % 4) * 0.09);
    return `grayscale(1) contrast(1.15) brightness(${brilho.toFixed(2)})`;
  };

  return (
    <div className="flex h-full w-full bg-slate-50">
      <div className="w-80 flex-shrink-0 border-r bg-white flex flex-col h-full overflow-hidden">
        <div className="p-4 border-b space-y-4">
          <h2 className="font-semibold text-lg">Plantas ({plantasComp.length})</h2>
          <select className="w-full border rounded p-2 text-sm" onChange={addPlanta} value="" disabled={alterandoPlanta}>
            <option value="">+ Adicionar Planta</option>
            {plantasDisponiveis.filter((pd) => !plantasComp.find(pc => pc.planta_id === pd.id)).map((pd) => (
              <option key={pd.id} value={pd.id}>{pd.nome}</option>
            ))}
          </select>
        </div>
        
        <div className="flex-1 overflow-auto p-4 space-y-4">
          {plantasComp.map(p => (
            <Cartao key={p.id} className={`p-3 text-sm ${p.e_base ? 'border-primary' : ''} ${plantaDestaque === p.id ? 'ring-2 ring-slate-900' : ''}`}>
              <div className="flex items-center justify-between font-medium">
                <span className="truncate">{p.plantas.nome} {p.e_base && "(Base)"}</span>
                <div className="flex gap-1">
                  <Botao
                    variante="fantasma"
                    className={`h-6 w-6 p-0 ${plantaDestaque === p.id ? "text-slate-950" : "text-slate-500"}`}
                    onClick={() => setPlantaDestaque(plantaDestaque === p.id ? null : p.id)}
                    title={plantaDestaque === p.id ? "Remover destaque preto" : "Destacar planta em preto"}
                    aria-label={plantaDestaque === p.id ? "Remover destaque preto" : "Destacar planta em preto"}
                  >
                    <Contrast className="h-4 w-4" />
                  </Botao>
                  <Botao variante="fantasma" className="h-6 w-6 p-0" onClick={() => toggleVisivel(p)}>
                    {p.visivel ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </Botao>
                  {!p.e_base && (
                     <Botao variante="fantasma" className="h-6 w-6 p-0 text-red-500 hover:text-red-600 hover:bg-red-50" onClick={() => removerPlanta(p.id)} disabled={alterandoPlanta}>
                      <Trash2 className="h-4 w-4" />
                    </Botao>
                  )}
                </div>
              </div>
              <div className="mt-3 space-y-3">
                <div className="flex items-center gap-2">
                  <input type="color" value={p.cor_identificacao} onChange={(e) => {
                    setPlantasComp(prev => prev.map(x => x.id === p.id ? { ...x, cor_identificacao: e.target.value } : x));
                    atualizarPlantaCompatibilizacao(p.id, { cor_identificacao: e.target.value });
                  }} className="w-6 h-6 rounded" />
                  <input type="range" min="0" max="1" step="0.1" value={p.opacidade} 
                    onChange={(e) => updateOpacidade(p, parseFloat(e.target.value))} 
                    className="flex-1" />
                </div>
                {!p.e_base && (
                <div className="text-xs space-y-1">
                  <p className="text-muted-foreground mb-1">Alinhamento</p>
                  <p className="text-[10px] text-muted-foreground" role="status">
                    {estadoVerticesVetoriais[p.id] === "carregando"
                      ? "Lendo vertices vetoriais..."
                      : estadoVerticesVetoriais[p.id] === "erro"
                        ? "Nao foi possivel ler os vetores desta pagina."
                        : typeof verticesVetoriais[p.id] !== "undefined"
                          ? verticesVetoriais[p.id].length > 0
                            ? `Snap vetorial: ${verticesVetoriais[p.id].length} candidatos nesta pagina.`
                            : "Nenhum caminho vetorial detectado nesta pagina."
                          : "Aguardando carregamento da pagina para ler vetores."}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                      <Botao 
                        variante={marcandoRef?.plantaId === p.id && marcandoRef.refIndex === 1 ? "primario" : "contorno"} 
                        tamanho="sm"
                         onClick={() => iniciarMarcacaoReferencia(p.id, 1)}
                        className="text-[10px] h-6 px-1"
                      >
          {referenciasCompatibilizacaoValidas(p) ? "Ponto 1 (Ok)" : "Marcar Ponto 1"}
                      </Botao>
                      <Botao 
                        variante={marcandoRef?.plantaId === p.id && marcandoRef.refIndex === 2 ? "primario" : "contorno"} 
                        tamanho="sm"
                         onClick={() => iniciarMarcacaoReferencia(p.id, 2)}
                        className="text-[10px] h-6 px-1"
                      >
          {referenciasCompatibilizacaoValidas(p) ? "Ponto 2 (Ok)" : "Marcar Ponto 2"}
                      </Botao>
                    </div>
                  </div>
                )}
                {p.e_base && (
                  <div className="text-xs space-y-1">
                    <p className="text-muted-foreground mb-1">Alinhamento Base</p>
                    <p className="text-[10px] text-muted-foreground" role="status">
                      {estadoVerticesVetoriais[p.id] === "carregando"
                        ? "Lendo vertices vetoriais..."
                        : estadoVerticesVetoriais[p.id] === "erro"
                          ? "Nao foi possivel ler os vetores desta pagina."
                          : typeof verticesVetoriais[p.id] !== "undefined"
                            ? verticesVetoriais[p.id].length > 0
                              ? `Snap vetorial: ${verticesVetoriais[p.id].length} candidatos nesta pagina.`
                              : "Nenhum caminho vetorial detectado nesta pagina."
                            : "Aguardando carregamento da pagina para ler vetores."}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <Botao 
                        variante={marcandoRef?.plantaId === p.id && marcandoRef.refIndex === 1 ? "primario" : "contorno"} 
                        tamanho="sm"
                         onClick={() => iniciarMarcacaoReferencia(p.id, 1)}
                        className="text-[10px] h-6 px-1"
                      >
          {referenciasCompatibilizacaoValidas(p) ? "Ponto 1 (Ok)" : "Marcar Ponto 1"}
                      </Botao>
                      <Botao 
                        variante={marcandoRef?.plantaId === p.id && marcandoRef.refIndex === 2 ? "primario" : "contorno"} 
                        tamanho="sm"
                         onClick={() => iniciarMarcacaoReferencia(p.id, 2)}
                        className="text-[10px] h-6 px-1"
                      >
          {referenciasCompatibilizacaoValidas(p) ? "Ponto 2 (Ok)" : "Marcar Ponto 2"}
                      </Botao>
                    </div>
                  </div>
                )}
              </div>
            </Cartao>
          ))}

          <hr className="my-4"/>
          <h3 className="font-semibold mb-2">Filtros de Tarefas</h3>
          <div className="mb-2">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-slate-600">Status</span>
              <div className="flex gap-2">
                <button type="button" className="text-[10px] text-blue-600 hover:underline" onClick={() => setStatusSelecionados(new Set(["pendente", "em_execucao", "concluido"]))}>Todos</button>
                <button type="button" className="text-[10px] text-blue-600 hover:underline" onClick={() => setStatusSelecionados(new Set())}>Nenhum</button>
              </div>
            </div>
            <div className="space-y-1">
              {[
                { valor: "pendente", rotulo: "Não iniciada", cor: "bg-slate-400" },
                { valor: "em_execucao", rotulo: "Em execução", cor: "bg-amber-500" },
                { valor: "concluido", rotulo: "Concluído", cor: "bg-sky-500" },
              ].map(s => (
                <label key={s.valor} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={statusSelecionados.has(s.valor)}
                    onChange={() => alternarStatus(s.valor)}
                    className="rounded border-slate-300"
                  />
                  <span className={`w-2.5 h-2.5 rounded-full ${s.cor}`} />
                  <span>{s.rotulo}</span>
                </label>
              ))}
            </div>
          </div>
          <select className="w-full border rounded p-2 text-sm" value={filtroExecutor} onChange={e => setFiltroExecutor(e.target.value)}>
            <option value="todos">Todos os executores</option>
            {executores.map((ex: string) => <option key={ex} value={ex}>{ex}</option>)}
          </select>

          <div className="mt-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-slate-600">Plantas</span>
              <div className="flex gap-2">
                <button type="button" className="text-[10px] text-blue-600 hover:underline" onClick={() => setPlantasSelecionadas(new Set(plantasPreCarregadas.map(p => p.planta_id)))}>Todas</button>
                <button type="button" className="text-[10px] text-blue-600 hover:underline" onClick={() => setPlantasSelecionadas(new Set())}>Nenhuma</button>
              </div>
            </div>
            <div className="space-y-1">
              {plantasPreCarregadas.map(p => (
                <label key={p.planta_id} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={plantasSelecionadas.has(p.planta_id)}
                    onChange={() => alternarPlanta(p.planta_id)}
                    className="rounded border-slate-300"
                  />
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.cor_identificacao }} />
                  <span className="truncate">{p.plantas.nome}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="mt-3">
            <p className="text-xs font-medium text-slate-600 mb-1">Transparência das Tarefas</p>
            <input
              type="range"
              min={0}
              max={90}
              step={5}
              value={transparenciaTarefas}
              onChange={e => setTransparenciaTarefas(Number(e.target.value))}
              className="w-full"
            />
            <span className="text-[10px] text-slate-400">{transparenciaTarefas}%</span>
          </div>
          <div className="mt-2">
            <p className="text-xs font-medium text-slate-600 mb-1">Transparência das Bordas</p>
            <input
              type="range"
              min={0}
              max={90}
              step={5}
              value={transparenciaBordas}
              onChange={e => setTransparenciaBordas(Number(e.target.value))}
              className="w-full"
            />
            <span className="text-[10px] text-slate-400">{transparenciaBordas}%</span>
          </div>


          <hr className="my-4"/>
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-sm">Exibição / Exportação</h3>
            <div className="flex gap-2">
              <button 
                type="button" 
                className="text-[10px] text-blue-600 hover:underline"
                onClick={() => setGruposVisiveis(new Set(gruposTarefas))}
              >
                Todas
              </button>
              <button 
                type="button" 
                className="text-[10px] text-blue-600 hover:underline"
                onClick={() => setGruposVisiveis(new Set())}
              >
                Nenhuma
              </button>
            </div>
          </div>
          <div className="border rounded max-h-48 overflow-y-auto p-1 space-y-1">
            {gruposTarefas.length === 0 ? (
              <p className="p-3 text-center text-xs text-slate-500">
                Nenhuma tarefa disponível nesta compatibilização.
              </p>
            ) : (
              gruposTarefas.map(nome => {
                const qtd = tarefas.filter(t => t.titulo === nome).length;
                return (
                  <label key={nome} className="flex items-center gap-2 p-1.5 hover:bg-slate-50 rounded cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={gruposVisiveis.has(nome)}
                      onChange={() => alternarGrupo(nome)}
                      className="rounded border-slate-300"
                    />
                    <span className="truncate flex-1" title={nome}>{nome}</span>
                    <span className="text-slate-400">({qtd})</span>
                  </label>
                );
              })
            )}
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            {tarefas.length} {tarefas.length === 1 ? "tarefa" : "tarefas"} · {gruposTarefas.length} {gruposTarefas.length === 1 ? "grupo" : "grupos"} · {tarefasExportaveis.length} visíveis para exportação
          </p>
          {tarefas.length > 0 && tarefasFiltradas.length === 0 && (
            <p className="mt-1 text-xs text-amber-700">
              Nenhuma tarefa corresponde aos filtros atuais.
            </p>
          )}

          <hr className="my-4"/>
          <Botao 
            variante={modoChoque ? "perigo" : "contorno"} 
            className="w-full"
            onClick={() => { setModoChoque(!modoChoque); setMarcandoRef(null); setReferenciasPendentes(null); setSnapPreview(null); setModoSelecaoViewport(false); setNovoChoquePonto(null); }}
          >
            <AlertTriangle className="h-4 w-4 mr-2" />
            {modoChoque ? "Cancelar Choque" : "Sinalizar Choque"}
          </Botao>
          
           <Botao
             variante="contorno"
             className="w-full mt-2"
             onClick={() => { setModoSelecaoViewport((atual) => !atual); setModoChoque(false); setMarcandoRef(null); setReferenciasPendentes(null); setSnapPreview(null); setNovoChoquePonto(null); }}
           >
             <Crop className="h-4 w-4 mr-2" />
             {modoSelecaoViewport ? "Cancelar seleção de área" : "Selecionar área de exportação"}
           </Botao>
           {viewportExportacao && (
             <p className="mt-2 text-xs text-slate-600">Área de exportação selecionada. Você poderá recortar ou expandir para uma folha no próximo passo.</p>
           )}
           <Botao
             variante="contorno"
             className="w-full mt-2"
             onClick={() => setModalExportar(true)}
           >
             <FileDown className="h-4 w-4 mr-2" />
             Exportar em PDF
           </Botao>
        </div>
      </div>

      <div className="flex-1 flex flex-col relative overflow-hidden">
        <div className="absolute top-4 right-4 z-50 flex gap-2 bg-white p-1 rounded shadow">
          <Botao variante="fantasma" className="h-8 w-8 p-0" onClick={() => setEscala(e => e * 1.2)}><ZoomIn className="h-4 w-4"/></Botao>
          <Botao variante="fantasma" className="h-8 w-8 p-0" onClick={() => setEscala(e => e / 1.2)}><ZoomOut className="h-4 w-4"/></Botao>
        </div>

        {novoChoquePonto && (
          <div className="absolute top-4 left-4 z-50 bg-white p-4 rounded shadow-lg border w-80 space-y-3">
            <h4 className="font-semibold">Novo Ponto de Choque</h4>
            <div className="space-y-1">
              <label className="text-sm font-medium">Descrição do choque (ex: Tubulação x Viga)</label>
              <input 
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                placeholder="Descrição"
                value={descChoque} 
                onChange={e => setDescChoque(e.target.value)} 
                autoFocus 
              />
            </div>
            <Botao className="w-full" onClick={salvarChoque} disabled={!descChoque}>Salvar Choque</Botao>
          </div>
        )}

        {marcandoRef && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-blue-600 text-white px-4 py-2 rounded-full shadow-lg z-50 flex items-center gap-3">
            <span className="font-medium text-sm">
              Clique na prancha para marcar o Ponto {marcandoRef.refIndex === 1 ? '1' : '2'}; selecione também o outro ponto para concluir o alinhamento.
            </span>
            <span className={`rounded-full px-2 py-1 text-xs font-semibold ${snapPreview?.valido ? "bg-amber-300 text-slate-950" : "bg-blue-700 text-blue-100"}`}>
              {snapPreview?.valido
                ? `Snap: ${snapPreview.fonte} (${Math.round(snapPreview.distancia * escala)} px)`
                : snapPreview
                  ? `Mais próximo: ${Math.round(snapPreview.distancia * escala)} px · PDF (${Math.round(snapPreview.ponto.x)}, ${Math.round(snapPreview.ponto.y)})`
                  : "Procurando vértice..."}
            </span>
      <Botao variante="secundario" tamanho="sm" className="h-6 text-xs px-2" onClick={() => { setMarcandoRef(null); setReferenciasPendentes(null); setSnapPreview(null); }}>
              Cancelar
            </Botao>
          </div>
        )}

        <div 
           ref={containerRef}
           className={`flex-1 overflow-auto bg-slate-300 relative ${modoChoque || marcandoRef || modoSelecaoViewport ? 'cursor-crosshair' : 'cursor-grab'}`}
           onClick={aoClicarPlanta}
           onMouseMove={(e) => {
             if (!marcandoRef) return;
             const planta = plantasComp.find((item) => item.id === marcandoRef.plantaId);
             if (!planta?.dimensoes) return;
             const pontoLocal = pontoLocalDaTela(e, planta);
             if (pontoLocal) setSnapPreview(snapDaPlanta(planta, pontoLocal));
           }}
           onPointerDown={(e) => {
             if (!modoSelecaoViewport) return;
             e.currentTarget.setPointerCapture(e.pointerId);
             const ponto = telaParaBasePdf(e.clientX, e.clientY);
             if (ponto) {
               setViewportInicio(ponto);
               setViewportAtual(ponto);
             }
           }}
           onPointerMove={(e) => {
             if (!modoSelecaoViewport || !viewportInicio) return;
             const ponto = telaParaBasePdf(e.clientX, e.clientY);
             if (ponto) setViewportAtual(ponto);
           }}
           onPointerUp={(e) => {
             if (!modoSelecaoViewport || !viewportInicio) return;
             const ponto = telaParaBasePdf(e.clientX, e.clientY);
             if (ponto) {
               const caixa = normalizarRetanguloPdf(viewportInicio, ponto);
               if (caixa.maxX - caixa.minX > 10 && caixa.maxY - caixa.minY > 10) {
                 setViewportExportacao(caixa);
               }
             }
             setViewportInicio(null);
             setViewportAtual(null);
             if (e.currentTarget.hasPointerCapture(e.pointerId)) {
               e.currentTarget.releasePointerCapture(e.pointerId);
             }
           }}
           onPointerCancel={() => {
             setViewportInicio(null);
             setViewportAtual(null);
           }}
           >
           {plantaBase && plantaBase.urlPdf ? (
             <div
               ref={composicaoRef}
              className="relative m-auto"
              style={{
                width: plantaBase.dimensoes ? plantaBase.dimensoes.largura * escala : 'auto',
                height: plantaBase.dimensoes ? plantaBase.dimensoes.altura * escala : 'auto'
              }}
            >
              <div
                className="origin-top-left absolute top-0 left-0"
                style={{
                  transform: `scale(${escala / safeRenderEscala})`,
                  width: plantaBase.dimensoes ? plantaBase.dimensoes.largura * safeRenderEscala : 'auto',
                  height: plantaBase.dimensoes ? plantaBase.dimensoes.altura * safeRenderEscala : 'auto'
                }}
              >
                {plantasComp.map((p, indice) => {
                  if (!p.visivel || !p.urlPdf) return null;
                  
                  let matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
                   if (!p.e_base && p.ref1_x !== null && p.ref2_x !== null && plantaBase.ref1_x !== null && plantaBase.ref2_x !== null) {
                    const bH = plantaBase.dimensoes?.altura || 0;
                    const tH = p.dimensoes?.altura || 0;
                    if (bH && tH) {
                      matrix = calcularMatrizTransformacao(
                        { x: plantaBase.ref1_x, y: bH - plantaBase.ref1_y },
                        { x: plantaBase.ref2_x, y: bH - plantaBase.ref2_y },
                        { x: p.ref1_x, y: tH - p.ref1_y },
                        { x: p.ref2_x, y: tH - p.ref2_y }
                      );
                    }
                  }

                  return (
                    <div 
                      key={p.id}
                       className="absolute top-0 left-0 origin-top-left"
                       style={{
                         opacity: plantaDestaque === p.id ? 1 : p.opacidade,
                         zIndex: marcandoRef?.plantaId === p.id ? 40 : (p.e_base ? 10 : 20),
                         mixBlendMode: (marcandoRef?.plantaId === p.id) ? "normal" : "multiply",
                      transform: (p.e_base || !referenciasCompatibilizacaoValidas(p) || !referenciasCompatibilizacaoValidas(plantaBase)) ? 'none' : `matrix(${matrix.a}, ${matrix.b}, ${matrix.c}, ${matrix.d}, ${matrix.e * safeRenderEscala}, ${matrix.f * safeRenderEscala})`
                      }}
                      >
                       <div style={{ filter: filtroDaPlanta(p.id, indice) }}>
                         <Document file={p.urlPdf}>
                          <Page
                             pageNumber={p.pagina}
                             scale={safeRenderEscala}
                             renderTextLayer={false}
                             renderAnnotationLayer={false}
                            onLoadSuccess={async (page) => {
                              const vp = page.getViewport({ scale: 1 });
                              setPlantasComp(prev => prev.map(x =>
                                x.id === p.id ? { ...x, dimensoes: { largura: vp.width, altura: vp.height } } : x
                              ));
                              if (verticesVetoriais[p.id] || extracoesVetoriaisEmAndamento.current.has(p.id)) return;
                              extracoesVetoriaisEmAndamento.current.add(p.id);
                              setEstadoVerticesVetoriais((atual) => ({ ...atual, [p.id]: "carregando" }));
                              try {
                                const pontos = await extrairVerticesVetoriaisPdf(page);
                                setVerticesVetoriais((atual) => ({ ...atual, [p.id]: pontos }));
                                setEstadoVerticesVetoriais((atual) => ({ ...atual, [p.id]: "concluido" }));
                              } catch (error) {
                                console.warn("Falha ao extrair vertices vetoriais da planta:", error);
                                setVerticesVetoriais((atual) => ({ ...atual, [p.id]: [] }));
                                setEstadoVerticesVetoriais((atual) => ({ ...atual, [p.id]: "erro" }));
                              } finally {
                                extracoesVetoriaisEmAndamento.current.delete(p.id);
                              }
                            }}
                            onLoadError={(error) => {
                              console.warn("Falha ao carregar pagina PDF para snap:", error);
                              setEstadoVerticesVetoriais((atual) => ({ ...atual, [p.id]: "erro" }));
                            }}
                         />
                       </Document>
                       </div>
                      {p.dimensoes && p.ref1_x !== null && p.ref1_y !== null && (
                      <div 
                        className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center pointer-events-none z-50"
                        style={{ 
                          left: `${(p.ref1_x / p.dimensoes.largura) * 100}%`, 
                          top: `${((p.dimensoes.altura - p.ref1_y) / p.dimensoes.altura) * 100}%` 
                        }}
                      >
                        <div className="w-3 h-3 rounded-full border-2 border-white shadow-sm" style={{ backgroundColor: p.cor_identificacao }}></div>
                        <span className="text-[10px] font-bold mt-1 px-1.5 py-0.5 rounded shadow-sm text-white" style={{ backgroundColor: p.cor_identificacao }}>
                          P1
                        </span>
                      </div>
                    )}
                    {p.dimensoes && p.ref2_x !== null && p.ref2_y !== null && (
                      <div 
                        className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center pointer-events-none z-50"
                        style={{ 
                          left: `${(p.ref2_x / p.dimensoes.largura) * 100}%`, 
                          top: `${((p.dimensoes.altura - p.ref2_y) / p.dimensoes.altura) * 100}%` 
                        }}
                      >
                        <div className="w-3 h-3 rounded-full border-2 border-white shadow-sm" style={{ backgroundColor: p.cor_identificacao }}></div>
                        <span className="text-[10px] font-bold mt-1 px-1.5 py-0.5 rounded shadow-sm text-white" style={{ backgroundColor: p.cor_identificacao }}>
                          P2
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}

               <div className="absolute inset-0 z-[100] pointer-events-none">
                 {marcandoRef && snapPreview && (() => {
                    const p = plantasComp.find((planta) => planta.id === marcandoRef.plantaId);
                    if (!p?.dimensoes || !plantaBase?.dimensoes) return null;
                     const pontoPagina = {
                       x: snapPreview.ponto.x,
                       y: p.dimensoes.altura - snapPreview.ponto.y,
                     };
                     const pontoBase = aplicarMatriz(matrizDaPlanta(p), pontoPagina);
                    return (
                        <div className={`absolute -translate-x-1/2 -translate-y-1/2 z-[101] flex h-8 w-8 items-center justify-center rounded-full border-2 shadow-[0_0_0_4px_rgba(251,191,36,0.25)] ${snapPreview.valido ? "border-amber-400 bg-amber-300/40" : "border-slate-500 bg-white/50"}`} style={{ left: `${(pontoBase.x / plantaBase.dimensoes.largura) * 100}%`, top: `${(pontoBase.y / plantaBase.dimensoes.altura) * 100}%` }}>
                        <Crosshair className={`h-6 w-6 drop-shadow ${snapPreview.valido ? "text-amber-700" : "text-slate-600"}`} />
                      </div>
                   );
                 })()}
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none">
                  {tarefasFiltradas.map((t) => {
                    const plantaDaTarefa = plantasComp.find(p => p.planta_id === t.planta_id);
                    if (!plantaDaTarefa || !plantaDaTarefa.dimensoes || !plantaBase.dimensoes) return null;
                    
                    const tDimensoes = plantaDaTarefa.dimensoes;
                    const bDimensoes = plantaBase.dimensoes;

                    const bH = bDimensoes.altura;
                    const transformPoint = (x: number, y: number) => {
                      let px = x;
                      let py = tDimensoes.altura - y;
                       if (!plantaDaTarefa.e_base && plantaDaTarefa.ref1_x !== null && plantaDaTarefa.ref2_x !== null && plantaBase.ref1_x !== null && plantaBase.ref2_x !== null) {
                        const tH = tDimensoes.altura;
                        const mat = calcularMatrizTransformacao(
                          { x: plantaBase.ref1_x, y: bH - plantaBase.ref1_y },
                          { x: plantaBase.ref2_x, y: bH - plantaBase.ref2_y },
                          { x: plantaDaTarefa.ref1_x, y: tH - plantaDaTarefa.ref1_y! },
                          { x: plantaDaTarefa.ref2_x, y: tH - plantaDaTarefa.ref2_y! }
                        );
                         const novoPx = mat.a * px + mat.c * py + mat.e;
                         const novoPy = mat.b * px + mat.d * py + mat.f;
                         px = novoPx;
                         py = novoPy;
                      }
                      return {
                        xPct: (px / bDimensoes.largura) * 100,
                        yPct: (py / bH) * 100
                      };
                    };

                    const sit = situacaoDaTarefa({ status: t.status, aprovacao: t.aprovacao });
                    const corStatus = CORES_CORREDOR[sit] || "#2563eb";
                    const corPlanta = plantaDaTarefa.cor_identificacao || "#cbd5e1";

                    let pontos: {x: number, y: number}[] = [];
                    if (t.localizacao_tipo === "regiao" && t.regiao?.vertices) {
                      pontos = t.regiao.vertices;
                    } else if (t.localizacao_detalhe?.pontos && Array.isArray(t.localizacao_detalhe.pontos)) {
                      pontos = t.localizacao_detalhe.pontos;
                    }

                    let svgPolygon = null;
                    if (pontos.length > 1) {
                      const pointsStr = pontos.map(p => {
                        const pt = transformPoint(p.x, p.y);
                        return `${pt.xPct.toFixed(3)},${pt.yPct.toFixed(3)}`;
                      }).join(" ");
                      const isClosed = t.localizacao_tipo === "regiao" || t.localizacao_tipo === "area";
                      
                      const stkOpacity = 1 - (transparenciaBordas / 100);
                      svgPolygon = isClosed ? (
                        <polygon
                          points={pointsStr}
                          fill={corStatus}
                          fillOpacity={1 - (transparenciaTarefas / 100)}
                          stroke={corPlanta}
                          strokeOpacity={stkOpacity}
                          strokeWidth={0.5}
                          vectorEffect="non-scaling-stroke"
                        />
                      ) : (
                        <polyline
                          points={pointsStr}
                          fill="none"
                          stroke={corPlanta}
                          strokeOpacity={stkOpacity}
                          strokeWidth={2.5}
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    }

                    return <g key={t.id}>{svgPolygon}</g>;
                  })}
                </svg>

                {tarefasFiltradas.map((t) => {
                  const plantaDaTarefa = plantasComp.find(p => p.planta_id === t.planta_id);
                  if (!plantaDaTarefa || !plantaDaTarefa.dimensoes || !plantaBase.dimensoes) return null;

                  const tDimensoes = plantaDaTarefa.dimensoes;
                  const bDimensoes = plantaBase.dimensoes;

                  let px = t.ponto_x;
                  if (px === null) return null;
                  let py = tDimensoes.altura - t.ponto_y!;

                   if (!plantaDaTarefa.e_base && plantaDaTarefa.ref1_x !== null && plantaDaTarefa.ref2_x !== null && plantaBase.ref1_x !== null && plantaBase.ref2_x !== null) {
                    const bH = bDimensoes.altura;
                    const tH = tDimensoes.altura;
                    const mat = calcularMatrizTransformacao(
                      { x: plantaBase.ref1_x, y: bH - plantaBase.ref1_y },
                      { x: plantaBase.ref2_x, y: bH - plantaBase.ref2_y },
                      { x: plantaDaTarefa.ref1_x, y: tH - plantaDaTarefa.ref1_y! },
                      { x: plantaDaTarefa.ref2_x, y: tH - plantaDaTarefa.ref2_y! }
                    );
                    const nx = mat.a * px + mat.c * py + mat.e;
                    const ny = mat.b * px + mat.d * py + mat.f;
                    px = nx;
                    py = ny;
                  }

                  const esq = (px / bDimensoes.largura) * 100;
                  const topo = (py / bDimensoes.altura) * 100;

                  const sit = situacaoDaTarefa({ status: t.status, aprovacao: t.aprovacao });
                  const corStatus = CORES_CORREDOR[sit] || "#2563eb";
                  const isConcluido = t.status === 'concluido';

                  const corStatusRgba = hexParaRgbaCompor(corStatus, 1 - (transparenciaTarefas / 100));
                  const corBordaRgba = hexParaRgbaCompor(plantaDaTarefa.cor_identificacao || '#fff', 1 - (transparenciaBordas / 100));

                  return (
                    <div 
                      key={t.id} 
                      className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full w-5 h-5 flex items-center justify-center text-[10px] text-white font-bold pointer-events-auto cursor-pointer shadow-md hover:opacity-100 transition-opacity"
                      style={{ 
                        left: `${esq}%`, 
                        top: `${topo}%`, 
                        backgroundColor: corStatusRgba,
                        border: `2px solid ${corBordaRgba}`,
                      }}
                      title={`${t.titulo}\nStatus: ${t.status}\nExecutor: ${t.executores?.nome || 'N/A'}`}
                    >
                      {isConcluido ? 'V' : ''}
                    </div>
                  );
                })}

                {choques.map((c) => {
                  if (!plantaBase.dimensoes) return null;
                  const esq = (c.ponto_x / plantaBase.dimensoes.largura) * 100;
                  const topo = ((plantaBase.dimensoes.altura - c.ponto_y) / plantaBase.dimensoes.altura) * 100;

                  return (
                    <div 
                      key={c.id} 
                      className="absolute -translate-x-1/2 -translate-y-1/2 text-red-600 pointer-events-auto"
                      style={{ left: `${esq}%`, top: `${topo}%` }}
                      title={`Choque: ${c.descricao}`}
                    >
                      <AlertTriangle className="w-8 h-8 drop-shadow-md" fill="#fef08a" />
                    </div>
                  );
                })}

                 {novoChoquePonto && plantaBase.dimensoes && (
                  <div 
                    className="absolute -translate-x-1/2 -translate-y-1/2 text-red-600 animate-pulse"
                    style={{ 
                      left: `${(novoChoquePonto.x / plantaBase.dimensoes.largura) * 100}%`, 
                      top: `${((plantaBase.dimensoes.altura - novoChoquePonto.y) / plantaBase.dimensoes.altura) * 100}%` 
                    }}
                  >
                    <AlertTriangle className="w-8 h-8 drop-shadow-md" fill="#fef08a" />
                  </div>
                 )}
                 {modoSelecaoViewport && viewportInicio && viewportAtual && plantaBase.dimensoes && (() => {
                   const caixa = normalizarRetanguloPdf(viewportInicio, viewportAtual);
                   return <div className="absolute border-2 border-dashed border-amber-500 bg-amber-300/20" style={{ left: `${(caixa.minX / plantaBase.dimensoes.largura) * 100}%`, top: `${((plantaBase.dimensoes.altura - caixa.maxY) / plantaBase.dimensoes.altura) * 100}%`, width: `${((caixa.maxX - caixa.minX) / plantaBase.dimensoes.largura) * 100}%`, height: `${((caixa.maxY - caixa.minY) / plantaBase.dimensoes.altura) * 100}%` }} />;
                 })()}
              </div>
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-muted-foreground">
              Selecione uma planta base no painel lateral
            </div>
          )}
        </div>
      </div>
      {modalExportar && (
        <ModalExportarCompatibilizacao
          aberto={modalExportar}
          aoFechar={() => setModalExportar(false)}
          plantasComp={plantasComp}
          tarefas={tarefasFiltradas}
          choques={choques}
          compatibilizacaoNome={compatibilizacao.nome}
            obraNome={obraNome}
           transparenciaTarefas={transparenciaTarefas}
           transparenciaBordas={transparenciaBordas}
           plantaDestaque={plantaDestaque}
           viewportExportacao={viewportExportacao}
          />
      )}
    </div>
  );
}
