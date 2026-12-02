export type OpcoesRegistroSprint = {
  titulo?: string;
  implementado?: string[];
  verificacoes?: string[];
};

export function calcularProximaVersaoPatch(versao: string): string;
export function resolverRaizRepositorio(urlScript: string): string;
export function proximoNumeroSprint(nomes: string[]): number;
export function filtrarArquivosDoSprint(caminhos: string[]): string[];
export function registrarSprint(
  root?: string,
  opcoes?: OpcoesRegistroSprint,
): Promise<{ numero: number; versao: string; branch: string; caminho: string }>;
