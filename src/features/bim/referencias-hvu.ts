import { z } from "zod";
import { lerSimbolos, type ObjetoPlano } from "@/features/bim/simbolos-planta";
import { conferirAlinhamento, type Controle } from "@/features/bim/alinhamento";

const dados = z.object({
  assinatura: z.string().startsWith("HVU-4|"),
  modelo: z.string(),
  vistas: z
    .array(z.object({ pdf: z.string(), pagina: z.number() }).passthrough())
    .max(100),
});
const vista = z.object({
  opcoes: z.object({
    area: z.tuple([
      z.number().min(0),
      z.number().min(0),
      z.number().max(2384),
      z.number().max(1684),
    ]),
  }),
  ajuste: z.object({
    modo: z.literal("Automático"),
    valido: z.literal(true),
    pares: z
      .array(z.tuple([z.number().int(), z.string(), z.boolean()]))
      .min(12)
      .max(1000),
  }),
  itens: z
    .array(
      z.object({
        i: z.number().int().nullish(),
        guid: z.string().nullish(),
        simbolo: z.unknown(),
        objeto: z
          .object({ xyz: z.tuple([z.number(), z.number(), z.number()]) })
          .nullish(),
      }),
    )
    .max(10000),
});

// O exportador HVU-4 grava os centros da pagina em pontos com origem inferior esquerda.
// Usar apenas identidades e referencias. Recalcular a matriz na cena atual.
export function proporRegistro(
  json: unknown,
  modelo: string,
  pdf: string,
  pagina: number,
  limites: number[],
  rotacao: number,
  objetos: (ObjetoPlano & { centro: { z: number } })[],
) {
  const d = dados.parse(json);
  const folhas = d.vistas.filter((f) => f.pdf === pdf && f.pagina === pagina);
  if (d.modelo !== modelo || folhas.length !== 1)
    throw Error("Revisão incompatível");
  const {
    itens,
    ajuste,
    opcoes: { area },
  } = vista.parse(folhas[0]);
  if (area[0] >= area[2] || area[1] >= area[3]) throw Error("Área inválida");
  const pontos = itens.filter((i) => i.i != null).sort((a, b) => a.i! - b.i!);
  if (pontos.some((p, i) => p.i !== i))
    throw Error("Símbolos duplicados ou ausentes");
  const simbolos = lerSimbolos(
    {
      versao: "HVU-4",
      modelo: { revisao: modelo },
      vistas: [{ pdf, pagina, pontos: pontos.map((p) => p.simbolo) }],
    },
    pdf,
    pagina,
    limites,
    rotacao,
    modelo,
  );
  const mapa = new Map(objetos.map((o) => [o.item.guid, o]));
  const usados = new Set<string>();
  const treino: Controle[] = [],
    teste: Controle[] = [];
  const cotas: number[] = [];
  for (const [i, guid, controle] of ajuste.pares) {
    const o = mapa.get(guid),
      par = pontos[i];
    if (
      !o ||
      !guid ||
      o.item.colide ||
      usados.has(guid) ||
      o.familia !== "Iluminação" ||
      par?.guid !== guid ||
      !par.objeto ||
      simbolos[i].familia !== o.familia
    )
      throw Error("Referência sem identidade única");
    usados.add(guid);
    cotas.push(o.centro.z - par.objeto.xyz[2] + (o.item.cota ?? 0));
    (controle ? teste : treino).push({
      pdf: simbolos[i].pdf,
      ifc: { ...o.centro },
    });
  }
  if (teste.length < 3 || treino.length < 8)
    throw Error("Amostra insuficiente");
  const pares = treino.concat(teste);
  const z = cotas.sort((a, b) => a - b)[Math.floor(cotas.length / 2)];
  for (const par of pares) par.ifc.z = z;
  const resultado = conferirAlinhamento(pares, teste.length);
  return { resultado, simbolos, objetos, pares, area };
}
