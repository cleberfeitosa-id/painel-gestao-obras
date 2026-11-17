"use client";

import { PDFDocument, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix, StandardFonts, BlendMode, degrees, PDFPage, PDFName, PDFStream, moveTo, lineTo, fillAndStroke, stroke, closePath, setFillingRgbColor, setStrokingRgbColor, setLineWidth, setGraphicsState } from "pdf-lib";
import { calcularMatrizTransformacao, expandirRetanguloParaProporcao, type RetanguloPdf } from "@/components/compatibilizacao/math";
import type { ChoqueItem, PlantaItem, TarefaItem } from "@/components/compatibilizacao/visualizador-compatibilizacao";

const CORES_STATUS_HEX: Record<string, string> = {
  pendente: "#94a3b8",
  em_execucao: "#f59e0b",
  concluido: "#10b981",
  aprovado: "#10b981",
  reprovado: "#ef4444",
};

export type TamanhoFolhaCompatibilizacao = "livre" | "A0" | "A1" | "A2" | "A3";
export type OrientacaoCompatibilizacao = "paisagem" | "retrato";

export interface OpcoesExportacaoCompatibilizacao {
  viewport?: RetanguloPdf | null;
  tamanhoFolha: TamanhoFolhaCompatibilizacao;
  orientacao: OrientacaoCompatibilizacao;
}

const DIMENSOES_FOLHA_PT: Record<Exclude<TamanhoFolhaCompatibilizacao, "livre">, { largura: number; altura: number }> = {
  A0: { largura: 3370.39, altura: 2383.94 },
  A1: { largura: 2383.94, altura: 1683.78 },
  A2: { largura: 1683.78, altura: 1190.55 },
  A3: { largura: 1190.55, altura: 841.89 },
};

export async function exportarCompatibilizacaoPdf(
  plantasComp: PlantaItem[],
  tarefas: TarefaItem[],
  choques: ChoqueItem[],
  compatibilizacaoNome: string,
  obraNome: string,
  transparenciaTarefas = 0,
  transparenciaBordas = 0,
  plantaDestaque: string | null = null,
  aoProgresso?: (etapa: string, pct: number) => void,
  opcoes: OpcoesExportacaoCompatibilizacao = {
    tamanhoFolha: "livre",
    orientacao: "paisagem",
  },
): Promise<{ blob: Blob; url: string }> {
  const notificar = (etapa: string, pct: number) => {
    if (aoProgresso) aoProgresso(etapa, pct);
  };

  const plantaBase = plantasComp.find(p => p.e_base);
  if (!plantaBase) throw new Error("Planta base não encontrada");

  const sobrepostas = plantasComp.filter(p => !p.e_base && p.visivel && p.urlPdf);
  const totalPlantas = 1 + sobrepostas.length;
  
  type RenderedPlan = {
    isBase: boolean;
    p: PlantaItem;
    doc: PDFDocument;
    pdfPage: PDFPage;
    dim: { largura: number; altura: number; angle: number };
    mat?: { a: number; b: number; c: number; d: number; e: number; f: number };
  };
  const renderedPlans: RenderedPlan[] = [];
  
  notificar("Baixando planta base...", 5);
  const getPageDimensions = (page: PDFPage) => {
    const angle = page.getRotation().angle;
    let w = page.getWidth();
    let h = page.getHeight();
    if (angle === 90 || angle === 270) {
      w = page.getHeight();
      h = page.getWidth();
    }
    return { largura: w, altura: h, angle };
  };

  if (!plantaBase.urlPdf) throw new Error("URL da planta base não encontrada");
  const baseUrlPdf = plantaBase.urlPdf;
  const baseBytes = await fetch(baseUrlPdf).then(res => res.arrayBuffer());
  const baseDoc = await PDFDocument.load(baseBytes);
  const basePdfPage = baseDoc.getPage(plantaBase.pagina - 1);
  const bH_orig = getPageDimensions(basePdfPage);

  renderedPlans.push({ isBase: true, p: plantaBase, doc: baseDoc, pdfPage: basePdfPage, dim: bH_orig });

  let index = 0;
  for (const p of sobrepostas) {
    index++;
    notificar(`Baixando sobreposição ${index}/${sobrepostas.length}...`, 5 + (30 * index / totalPlantas));
    
    if (!p.urlPdf) continue;
    const urlPdf = p.urlPdf;
    const pBytes = await fetch(urlPdf).then(res => res.arrayBuffer());
    const pDoc = await PDFDocument.load(pBytes);
    const pPdfPage = pDoc.getPage(p.pagina - 1);
    const pDim = getPageDimensions(pPdfPage);
    
    renderedPlans.push({ isBase: false, p, doc: pDoc, pdfPage: pPdfPage, dim: pDim });
  }

  notificar("Calculando alinhamento vetorial...", 35);
  
  let minX = 0;
  let minY = 0;
  let maxX = bH_orig.largura;
  let maxY = bH_orig.altura;

  for (const rp of renderedPlans) {
    if (rp.isBase) continue;
    const p = rp.p;
    if (p.ref1_x !== null && p.ref2_x !== null && plantaBase.ref1_x !== null && plantaBase.ref2_x !== null) {
      const mat = calcularMatrizTransformacao(
        { x: plantaBase.ref1_x, y: plantaBase.ref1_y },
        { x: plantaBase.ref2_x, y: plantaBase.ref2_y },
        { x: p.ref1_x, y: p.ref1_y },
        { x: p.ref2_x, y: p.ref2_y }
      );
      
      rp.mat = mat;

      const corners = [
        { x: 0, y: 0 },
        { x: rp.dim.largura, y: 0 },
        { x: rp.dim.largura, y: rp.dim.altura },
        { x: 0, y: rp.dim.altura }
      ];

      for (const pt of corners) {
        const nx = mat.a * pt.x + mat.c * pt.y + mat.e;
        const ny = mat.b * pt.x + mat.d * pt.y + mat.f;
        if (nx < minX) minX = nx;
        if (nx > maxX) maxX = nx;
        if (ny < minY) minY = ny;
        if (ny > maxY) maxY = ny;
      }
    } else {
       if (rp.dim.largura > maxX) maxX = rp.dim.largura;
       if (rp.dim.altura > maxY) maxY = rp.dim.altura;
    }
  }

  const padding = opcoes.viewport ? 0 : 50;
  const composicao: RetanguloPdf = opcoes.viewport ?? { minX, minY, maxX, maxY };
  let viewport = {
    minX: composicao.minX - padding,
    minY: composicao.minY - padding,
    maxX: composicao.maxX + padding,
    maxY: composicao.maxY + padding,
  };

  const dimensoesFolha = opcoes.tamanhoFolha === "livre"
    ? null
    : DIMENSOES_FOLHA_PT[opcoes.tamanhoFolha];
  const larguraFolha = dimensoesFolha
    ? (opcoes.orientacao === "paisagem" ? Math.max(dimensoesFolha.largura, dimensoesFolha.altura) : Math.min(dimensoesFolha.largura, dimensoesFolha.altura))
    : viewport.maxX - viewport.minX;
  const alturaFolha = dimensoesFolha
    ? (opcoes.orientacao === "paisagem" ? Math.min(dimensoesFolha.largura, dimensoesFolha.altura) : Math.max(dimensoesFolha.largura, dimensoesFolha.altura))
    : viewport.maxY - viewport.minY;

  if (dimensoesFolha) {
    viewport = expandirRetanguloParaProporcao(viewport, larguraFolha / alturaFolha);
  }

  const viewportWidth = viewport.maxX - viewport.minX;
  const viewportHeight = viewport.maxY - viewport.minY;
  const escalaSaida = Math.min(larguraFolha / viewportWidth, alturaFolha / viewportHeight);
  const deslocamentoX = (larguraFolha - viewportWidth * escalaSaida) / 2;
  const deslocamentoY = (alturaFolha - viewportHeight * escalaSaida) / 2;

  notificar("Montando documento PDF vetorial...", 40);

  const finalDoc = await PDFDocument.create();
  const fontBold = await finalDoc.embedFont(StandardFonts.HelveticaBold);
  const fontNormal = await finalDoc.embedFont(StandardFonts.Helvetica);

   const finalPage = finalDoc.addPage([larguraFolha, alturaFolha]);

  // Aplica o deslocamento global
  finalPage.pushOperators(
    pushGraphicsState(),
     concatTransformationMatrix(escalaSaida, 0, 0, escalaSaida, deslocamentoX - viewport.minX * escalaSaida, deslocamentoY - viewport.minY * escalaSaida)
  );

  notificar("Embutindo páginas vetoriais...", 50);

  for (const rp of renderedPlans) {
    const embeddedPage = await finalDoc.embedPage(rp.pdfPage);

    try {
      await finalDoc.flush();
      const xobj = finalDoc.context.lookupMaybe(embeddedPage.ref, PDFStream);
      if (xobj) {
        const groupDict = finalDoc.context.obj({ Type: "Group", S: "Transparency", I: true, K: false });
        xobj.dict.set(PDFName.of("Group"), groupDict);
      }
    } catch (e) {
      console.warn("Aviso: Falha ao aplicar Transparency Group", e);
    }

    finalPage.pushOperators(pushGraphicsState());
    
    if (!rp.isBase && rp.mat) {
      finalPage.pushOperators(
        concatTransformationMatrix(rp.mat.a, rp.mat.b, rp.mat.c, rp.mat.d, rp.mat.e, rp.mat.f)
      );
    }

    const angle = rp.dim.angle;
    let dx = 0;
    let dy = 0;
    if (angle === 90) dy = rp.dim.altura;
    if (angle === 180) { dx = rp.dim.largura; dy = rp.dim.altura; }
    if (angle === 270) dx = rp.dim.largura;

    const destacada = plantaDestaque === rp.p.id;
    finalPage.drawPage(embeddedPage, {
      x: dx,
      y: dy,
      rotate: degrees(-angle),
      opacity: destacada ? 1.0 : (rp.p.opacidade ?? 0.5),
      blendMode: destacada ? BlendMode.Normal : BlendMode.Multiply,
    });
    
    finalPage.pushOperators(popGraphicsState());
  }

  notificar("Desenhando choques e tarefas...", 65);

  choques.forEach(c => {
    const px = c.ponto_x;
    const py = c.ponto_y;

    const size = 15;

    // Draw triangle for choque
    finalPage.pushOperators(pushGraphicsState());
    
    // Draw yellow triangle with red border
    finalPage.pushOperators(
      setFillingRgbColor(254/255, 240/255, 138/255),
      setStrokingRgbColor(220/255, 38/255, 38/255),
      setLineWidth(2),
      moveTo(px, py + size),
      lineTo(px + size, py - size * 0.5),
      lineTo(px - size, py - size * 0.5),
      closePath(),
      fillAndStroke()
    );
    
    finalPage.drawText("!", {
      x: px - (size * 0.25),
      y: py - (size * 0.1),
      size: size * 1.2,
      font: fontBold,
      color: rgb(220/255, 38/255, 38/255)
    });
    
    finalPage.pushOperators(popGraphicsState());
  });

  const parseHexToRgbArray = (hex: string) => {
    if (!hex) return [0, 0, 1];
    const h = hex.replace('#', '');
    return [
      parseInt(h.substring(0,2), 16)/255,
      parseInt(h.substring(2,4), 16)/255,
      parseInt(h.substring(4,6), 16)/255
    ];
  };

  const alphaTarefa = 1 - (transparenciaTarefas / 100);
  const alphaBorda = 1 - (transparenciaBordas / 100);
  const gsTarefaKey = finalPage.node.newExtGState("GS", finalDoc.context.obj({
    Type: "ExtGState",
    ca: alphaTarefa,
    CA: alphaBorda,
  }));

  tarefas.forEach(t => {
    const plantaDaTarefa = plantasComp.find(p => p.planta_id === t.planta_id);
    if (!plantaDaTarefa || !plantaDaTarefa.dimensoes || !plantaDaTarefa.visivel) return;

    const transformPoint = (x: number, y: number) => {
      if (!plantaDaTarefa.e_base && plantaDaTarefa.ref1_x !== null && plantaDaTarefa.ref2_x !== null && plantaBase.ref1_x !== null && plantaBase.ref2_x !== null) {
        const mat = calcularMatrizTransformacao(
          { x: plantaBase.ref1_x, y: plantaBase.ref1_y },
          { x: plantaBase.ref2_x, y: plantaBase.ref2_y },
          { x: plantaDaTarefa.ref1_x, y: plantaDaTarefa.ref1_y },
          { x: plantaDaTarefa.ref2_x, y: plantaDaTarefa.ref2_y }
        );
        return {
          x: mat.a * x + mat.c * y + mat.e,
          y: mat.b * x + mat.d * y + mat.f
        };
      }
      return { x, y };
    };

    const corPlanta = parseHexToRgbArray(plantaDaTarefa.cor_identificacao || "#2563eb");
    const corStatusHex = CORES_STATUS_HEX[t.status] || "#2563eb";
    const corStatus = parseHexToRgbArray(corStatusHex);

    let pontos: {x: number, y: number}[] = [];
    if (t.localizacao_tipo === "regiao" && t.regiao?.vertices) {
      pontos = t.regiao.vertices;
    } else if (t.localizacao_detalhe?.pontos && Array.isArray(t.localizacao_detalhe.pontos)) {
      pontos = t.localizacao_detalhe.pontos;
    }

    if (pontos.length > 1) {
      const tfPontos = pontos.map(p => transformPoint(p.x, p.y));
      
      finalPage.pushOperators(
        pushGraphicsState(),
        setGraphicsState(gsTarefaKey),
        setFillingRgbColor(corStatus[0], corStatus[1], corStatus[2]),
        setStrokingRgbColor(corPlanta[0], corPlanta[1], corPlanta[2]),
        setLineWidth(1.5),
        moveTo(tfPontos[0].x, tfPontos[0].y)
      );

      for (let i = 1; i < tfPontos.length; i++) {
        finalPage.pushOperators(lineTo(tfPontos[i].x, tfPontos[i].y));
      }

      const isClosed = t.localizacao_tipo === "regiao" || t.localizacao_tipo === "area";
      if (isClosed) {
        finalPage.pushOperators(closePath(), fillAndStroke());
      } else {
        finalPage.pushOperators(stroke());
      }
      finalPage.pushOperators(popGraphicsState());
    }
    
    if (t.ponto_x !== null && t.ponto_y !== null) {
      const center = transformPoint(t.ponto_x, t.ponto_y);
      const size = 10;

      finalPage.drawCircle({
        x: center.x,
        y: center.y,
        size: size,
        color: rgb(corStatus[0], corStatus[1], corStatus[2]),
        borderColor: rgb(corPlanta[0], corPlanta[1], corPlanta[2]),
        borderWidth: 1.5,
        opacity: alphaTarefa,
        borderOpacity: alphaBorda,
      });
    }
  });

  // Remove o deslocamento global para desenhar a legenda no canto da página fixa
  finalPage.pushOperators(popGraphicsState());

  notificar("Adicionando legendas...", 80);

  // Desenhar a legenda de choques se houver choques
  if (choques.length > 0) {
    const legendMargin = 20;
    const legendPadding = 15;
    const lineHeight = 16;
    const titleSize = 14;
    const textSize = 10;
    
    let maxTextWidth = fontBold.widthOfTextAtSize("Legenda de Choques", titleSize);
    
    const legendItems = choques.map((c, i) => {
      const text = `${i + 1}. ${c.descricao}`;
      const width = fontNormal.widthOfTextAtSize(text, textSize);
      if (width > maxTextWidth) maxTextWidth = width;
      return text;
    });
    
    const boxWidth = maxTextWidth + 30 + legendPadding * 2; // +30 pro ícone/espaço
    const boxHeight = legendPadding * 2 + titleSize + 10 + (legendItems.length * lineHeight);
    
    // Posição no canto superior direito (PDF coordinates: 0,0 is bottom-left)
     const boxX = larguraFolha - boxWidth - legendMargin;
     const boxY = alturaFolha - boxHeight - legendMargin;
    
    // Fundo da legenda
    finalPage.drawRectangle({
      x: boxX,
      y: boxY,
      width: boxWidth,
      height: boxHeight,
      color: rgb(1, 1, 1),
      borderColor: rgb(0, 0, 0),
      borderWidth: 1,
      opacity: 0.9,
    });
    
    // Título
    finalPage.drawText("Legenda de Choques", {
      x: boxX + legendPadding,
      y: boxY + boxHeight - legendPadding - titleSize + 2,
      font: fontBold,
      size: titleSize,
      color: rgb(0, 0, 0)
    });
    
    // Itens
    legendItems.forEach((text, i) => {
      const itemY = boxY + boxHeight - legendPadding - titleSize - 10 - (i * lineHeight) - 10;
      
      // Ícone (mini triângulo)
      const px = boxX + legendPadding + 5;
      const py = itemY + 3;
      const size = 5;
      
      finalPage.pushOperators(pushGraphicsState());
      finalPage.pushOperators(
        setFillingRgbColor(254/255, 240/255, 138/255),
        setStrokingRgbColor(220/255, 38/255, 38/255),
        setLineWidth(1),
        moveTo(px, py + size),
        lineTo(px + size, py - size * 0.5),
        lineTo(px - size, py - size * 0.5),
        closePath(),
        fillAndStroke(),
        popGraphicsState()
      );
      
      // Texto
      finalPage.drawText(text, {
        x: boxX + legendPadding + 20,
        y: itemY,
        font: fontNormal,
        size: textSize,
        color: rgb(0, 0, 0)
      });
    });
    
    // Adicionar um número aos ícones no mapa também!
    // Para facilitar a associação com a legenda
    finalPage.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(escalaSaida, 0, 0, escalaSaida, deslocamentoX - viewport.minX * escalaSaida, deslocamentoY - viewport.minY * escalaSaida)
    );
    choques.forEach((c, i) => {
      const px = c.ponto_x;
      const py = c.ponto_y;
      
      finalPage.drawText(`${i + 1}`, {
        x: px - 3,
        y: py + 15,
        size: 10,
        font: fontBold,
        color: rgb(0, 0, 0) // texto preto acima do triângulo
      });
    });
     finalPage.pushOperators(popGraphicsState());
  }

  notificar("Finalizando PDF...", 90);
  const pdfBytes = await finalDoc.save();
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);

  return { blob, url };
}
