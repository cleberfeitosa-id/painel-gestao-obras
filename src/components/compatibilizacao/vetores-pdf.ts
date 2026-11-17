import { OPS } from "pdfjs-dist";

export interface PontoVetorPdf {
  x: number;
  y: number;
}

interface ListaOperadoresPdf {
  fnArray: number[];
  argsArray: unknown[][];
}

interface PaginaPdfComOperadores {
  getOperatorList(): Promise<ListaOperadoresPdf>;
  getViewport(opcoes: { scale: number }): {
    height: number;
    convertToViewportPoint(x: number, y: number): number[];
  };
}

type MatrizPdf = [number, number, number, number, number, number];

const MATRIZ_IDENTIDADE: MatrizPdf = [1, 0, 0, 1, 0, 0];
const OP_CAMINHO = { moveTo: 0, lineTo: 1, curveTo: 2, closePath: 3 };
const TOLERANCIA_DEDUPLICACAO_PT = 6;
const ANGULO_MINIMO_VERTICE_RAD = (12 * Math.PI) / 180;

function multiplicarMatrizes(a: MatrizPdf, b: MatrizPdf): MatrizPdf {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function comoNumeros(valor: unknown): number[] | null {
  if (!Array.isArray(valor) && !ArrayBuffer.isView(valor)) return null;
  const numeros = Array.from(valor as ArrayLike<unknown>);
  return numeros.every((item) => typeof item === "number") ? numeros as number[] : null;
}

function aplicarMatriz(matriz: MatrizPdf, x: number, y: number): PontoVetorPdf {
  return {
    x: matriz[0] * x + matriz[2] * y + matriz[4],
    y: matriz[1] * x + matriz[3] * y + matriz[5],
  };
}

function pontosDoCaminho(dados: number[]): PontoVetorPdf[] {
  const subcaminhos: PontoVetorPdf[][] = [];
  let subcaminho: PontoVetorPdf[] = [];
  let indice = 0;

  while (indice < dados.length) {
    const operacao = dados[indice++];
    if (operacao === OP_CAMINHO.moveTo) {
      if (subcaminho.length > 0) subcaminhos.push(subcaminho);
      subcaminho = [];
      const x = dados[indice++];
      const y = dados[indice++];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      subcaminho.push({ x, y });
      continue;
    }
    if (operacao === OP_CAMINHO.lineTo) {
      const x = dados[indice++];
      const y = dados[indice++];
      if (Number.isFinite(x) && Number.isFinite(y)) subcaminho.push({ x, y });
      continue;
    }
    if (operacao === OP_CAMINHO.curveTo) {
      indice += 4;
      const x = dados[indice++];
      const y = dados[indice++];
      if (Number.isFinite(x) && Number.isFinite(y)) subcaminho.push({ x, y });
      continue;
    }
    if (operacao !== OP_CAMINHO.closePath) break;
    if (subcaminho.length > 0) subcaminho.push(subcaminho[0]);
  }

  if (subcaminho.length > 0) subcaminhos.push(subcaminho);

  const pontos: PontoVetorPdf[] = [];
  for (const caminho of subcaminhos) {
    if (caminho.length <= 2) {
      pontos.push(...caminho);
      continue;
    }

    pontos.push(caminho[0]);
    for (let i = 1; i < caminho.length - 1; i += 1) {
      const anterior = caminho[i - 1];
      const atual = caminho[i];
      const seguinte = caminho[i + 1];
      const ax = atual.x - anterior.x;
      const ay = atual.y - anterior.y;
      const bx = seguinte.x - atual.x;
      const by = seguinte.y - atual.y;
      const comprimentoA = Math.hypot(ax, ay);
      const comprimentoB = Math.hypot(bx, by);
      if (comprimentoA === 0 || comprimentoB === 0) continue;
      const cosAngulo = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (comprimentoA * comprimentoB)));
      if (Math.acos(cosAngulo) >= ANGULO_MINIMO_VERTICE_RAD) pontos.push(atual);
    }
    pontos.push(caminho[caminho.length - 1]);
  }
  return pontos;
}

function dadosDoOperador(argumentos: unknown[]): number[] | null {
  const segmentos = argumentos.length > 1 ? argumentos[1] : null;
  if (!Array.isArray(segmentos)) return null;
  return segmentos.length > 0 ? comoNumeros(segmentos[0]) : null;
}

function caminhoEstaDesenhado(operador: unknown): boolean {
  return operador === OPS.stroke ||
    operador === OPS.closeStroke ||
    operador === OPS.fill ||
    operador === OPS.eoFill ||
    operador === OPS.fillStroke ||
    operador === OPS.eoFillStroke ||
    operador === OPS.closeFillStroke ||
    operador === OPS.closeEOFillStroke;
}

function deduplicarPontos(pontos: PontoVetorPdf[]): PontoVetorPdf[] {
  const celulas = new Map<string, PontoVetorPdf[]>();
  const resultado: PontoVetorPdf[] = [];
  const tamanhoCelula = TOLERANCIA_DEDUPLICACAO_PT;

  for (const ponto of pontos) {
    const celulaX = Math.floor(ponto.x / tamanhoCelula);
    const celulaY = Math.floor(ponto.y / tamanhoCelula);
    let duplicado = false;

    for (let x = celulaX - 1; x <= celulaX + 1 && !duplicado; x += 1) {
      for (let y = celulaY - 1; y <= celulaY + 1 && !duplicado; y += 1) {
        for (const existente of celulas.get(`${x}:${y}`) ?? []) {
          if (Math.hypot(ponto.x - existente.x, ponto.y - existente.y) < TOLERANCIA_DEDUPLICACAO_PT) {
            duplicado = true;
            break;
          }
        }
      }
    }

    if (duplicado) continue;
    resultado.push(ponto);
    const chaveCelula = `${celulaX}:${celulaY}`;
    const pontosCelula = celulas.get(chaveCelula) ?? [];
    pontosCelula.push(ponto);
    celulas.set(chaveCelula, pontosCelula);
  }

  return resultado;
}

/**
 * Extrai vértices e extremidades de caminhos vetoriais na coordenada PDF local
 * usada pelo viewer (origem inferior esquerda, considerando a rotação da página).
 */
export async function extrairVerticesVetoriaisPdf(
  pagina: PaginaPdfComOperadores,
): Promise<PontoVetorPdf[]> {
  const [lista, viewport] = await Promise.all([
    pagina.getOperatorList(),
    Promise.resolve(pagina.getViewport({ scale: 1 })),
  ]);
  const pontos: PontoVetorPdf[] = [];
  const pilhaMatrizes: MatrizPdf[] = [];
  let matriz: MatrizPdf = [...MATRIZ_IDENTIDADE];
  let dentroDeTexto = false;

  const adicionarCaminho = (argumentos: unknown[]) => {
    const dados = dadosDoOperador(argumentos);
    if (!dados) return;

    for (const ponto of pontosDoCaminho(dados)) {
      const noEspacoPagina = aplicarMatriz(matriz, ponto.x, ponto.y);
      const noViewport = viewport.convertToViewportPoint(noEspacoPagina.x, noEspacoPagina.y);
      const x = noViewport[0];
      const y = viewport.height - noViewport[1];
      if (Number.isFinite(x) && Number.isFinite(y)) pontos.push({ x, y });
    }
  };

  for (let indice = 0; indice < lista.fnArray.length; indice += 1) {
    const operador = lista.fnArray[indice];
    const argumentos = lista.argsArray[indice] ?? [];

    if (operador === OPS.save) {
      pilhaMatrizes.push([...matriz]);
    } else if (operador === OPS.restore) {
      matriz = pilhaMatrizes.pop() ?? [...MATRIZ_IDENTIDADE];
    } else if (operador === OPS.transform) {
      const transformacao = comoNumeros(argumentos);
      if (transformacao?.length === 6) {
        matriz = multiplicarMatrizes(matriz, transformacao as MatrizPdf);
      }
    } else if (operador === OPS.paintFormXObjectBegin) {
      pilhaMatrizes.push([...matriz]);
      const transformacao = comoNumeros(argumentos[0]);
      if (transformacao?.length === 6) {
        matriz = multiplicarMatrizes(matriz, transformacao as MatrizPdf);
      }
    } else if (operador === OPS.paintFormXObjectEnd) {
      matriz = pilhaMatrizes.pop() ?? [...MATRIZ_IDENTIDADE];
    } else if (operador === OPS.beginText) {
      dentroDeTexto = true;
    } else if (operador === OPS.endText) {
      dentroDeTexto = false;
    } else if (operador === OPS.constructPath) {
      if (!dentroDeTexto && caminhoEstaDesenhado(argumentos[0])) adicionarCaminho(argumentos);
    }
  }

  return deduplicarPontos(pontos);
}
