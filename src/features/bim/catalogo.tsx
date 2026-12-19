import type { Condicao } from "./propriedades-ifc";
import { classeSalva } from "./filtros-explorador";
import { buscarOpcoes, type Recorte } from "./filtros-explorador";
import { Botao } from "@/components/ui/botao";
import { useState } from "react";
import { BookmarkPlus, Pencil, Trash2 } from "lucide-react";
import { z } from "zod";
import type { Servico } from "@/features/bim/execucao";

export type Filtro = {
  servico: Servico;
  busca: string;
  local: string;
  classe: string;
  origem: string;
  disciplina: string;
  eletrica: string;
  caminho: string[];
  criterios?: Recorte;
  propriedades?: Condicao[];
  redes?: boolean;
  agrupar?: "sistema" | "dn" | "classe" | "tipo" | "local" | "origem" | "pecas";
};
const esquema = z.array(
  z.object({
    nome: z.string(),
    servico: z.string(),
    busca: z.string(),
    local: z.string(),
    classe: z.string(),
    origem: z.string().default(""),
    disciplina: z.string().default(""),
    eletrica: z.string().default(""),
    redes: z.boolean().optional(),
    propriedades: z
      .array(
        z.object({
          nome: z.string(),
          conjunto: z.string(),
          unidade: z.string(),
          numerica: z.boolean(),
          valor: z.union([z.string(), z.number(), z.null()]),
        }),
      )
      .optional(),
    criterios: z
      .object({
        tipo: z.string(),
        material: z.string(),
        dn: z.string(),
        sistema: z.string(),
        combinacao: z.string(),
        comercial: z.string(),
        dadoDn: z.string(),
        conferencia: z.string(),
      })
      .partial()
      .optional(),
    agrupar: z
      .enum(["sistema", "dn", "classe", "tipo", "local", "origem", "pecas"])
      .optional(),
    caminho: z.array(z.string()).default([]),
  }),
);
function ler(chave: string) {
  try {
    return esquema.parse(JSON.parse(localStorage.getItem(chave) ?? "[]"));
  } catch {
    return [];
  }
}
export function Catalogo({
  sha,
  opcoes,
  filtro,
  aplicar,
}: {
  sha: string;
  opcoes: Map<Servico, string>;
  filtro: Filtro;
  aplicar: (f: Filtro) => void;
}) {
  const chave = "ifc:consultas:v1:" + sha;
  const [lista, salvar] = useState(() => (sha ? ler(chave) : []));
  const [ativa, ativar] = useState("");
  const [nome, nomear] = useState("");
  const [editar, abrir] = useState<"nova" | "editar" | "excluir">();
  const [erro, avisar] = useState("");
  const validas = lista.filter((f) => opcoes.has(f.servico as Servico));
  const [busca, buscar] = useState("");
  const [limite, limitar] = useState(12);
  const exibidas = buscarOpcoes(
    validas.map((x, i) => ({ nome: x.nome, id: "", n: i })),
    busca,
  );
  const [substituir, escolher] = useState(false);
  function preparar(modo: "excluir" | "editar" | "nova", titulo = "") {
    ativar(titulo);
    nomear(titulo);
    escolher(false);
    avisar("");
    abrir(modo);
  }
  function gravar() {
    const titulo = nome.trim();
    const outras =
      editar === "nova" ? lista : lista.filter((f) => f.nome !== ativa);
    if (
      editar !== "excluir" &&
      (!titulo ||
        outras.some((f) => f.nome.toLowerCase() === titulo.toLowerCase()))
    ) {
      avisar("Escolha um nome único.");
      return;
    }
    const original = lista.find((c) => c.nome === ativa);
    const dados =
      editar === "editar" && !substituir && original ? original : filtro;
    const nova =
      editar === "excluir" ? outras : [{ ...dados, nome: titulo }, ...outras];
    try {
      localStorage.setItem(chave, JSON.stringify(nova));
    } catch {
      avisar("Não foi possível salvar neste navegador.");
      return;
    }
    salvar(nova);
    buscar("");
    limitar(12);
    ativar(editar === "excluir" ? "" : titulo);
    abrir(undefined);
    avisar("");
  }
  return (
    <>
      {sha && (
        <div className="ex-salvas">
          {!editar ? (
            <>
              <Botao className="ex-principal" onClick={() => preparar("nova")}>
                <BookmarkPlus />
                Salvar consulta atual
              </Botao>
              <p className="ex-nota">
                Disponíveis neste navegador e nesta revisão. Abrir uma consulta
                substitui os filtros atuais.
              </p>
              {validas.length > 8 && (
                <label className="busca">
                  <input
                    aria-label="Buscar consultas salvas"
                    type="search"
                    placeholder="Buscar por nome"
                    value={busca}
                    onChange={(e) => {
                      buscar(e.target.value);
                      limitar(12);
                    }}
                  />
                </label>
              )}
              {!exibidas.length && (
                <p role="status">
                  {busca
                    ? "Nenhuma consulta com esse nome."
                    : "Nenhuma consulta salva ainda."}
                </p>
              )}
              {exibidas.slice(0, limite).map(({ n }) => {
                const f = validas[n];
                return (
                  <div className="ex-registro" key={f.nome}>
                    <button
                      className="ex-linha"
                      onClick={() =>
                        aplicar({
                          ...f,
                          classe: classeSalva(f),
                          servico: f.servico as Servico,
                        })
                      }
                    >
                      <span>{f.nome}</span>
                    </button>
                    <button
                      aria-label={"Editar " + f.nome}
                      title="Editar consulta"
                      onClick={() => preparar("editar", f.nome)}
                    >
                      <Pencil />
                    </button>
                    <button
                      aria-label={"Excluir " + f.nome}
                      title="Excluir consulta"
                      onClick={() => preparar("excluir", f.nome)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                );
              })}
              {exibidas.length > limite && (
                <button
                  className="ex-link"
                  onClick={() => limitar(limite + 20)}
                >
                  Mostrar mais consultas
                </button>
              )}
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                gravar();
              }}
            >
              {editar === "excluir" ? (
                <b>Excluir “{ativa}” das consultas salvas?</b>
              ) : (
                <>
                  <label>
                    Nome da consulta
                    <input
                      aria-label="Nome da consulta"
                      placeholder="Nome da consulta"
                      value={nome}
                      onChange={(e) => nomear(e.target.value)}
                      maxLength={80}
                      required
                    />
                  </label>
                  {editar === "editar" && (
                    <label
                      style={{ display: "flex", gap: 8, alignItems: "center" }}
                    >
                      <input
                        type="checkbox"
                        style={{ width: 18 }}
                        checked={substituir}
                        onChange={(e) => escolher(e.target.checked)}
                      />{" "}
                      Substituir pelos filtros atuais
                    </label>
                  )}
                  <p className="legenda">
                    Salva a consulta atual neste navegador, para esta revisão do
                    IFC.
                  </p>
                </>
              )}
              {erro && <p role="alert">{erro}</p>}
              <button
                type="submit"
                className={editar === "excluir" ? "excluir" : "ex-principal"}
              >
                {editar === "excluir"
                  ? "Excluir"
                  : editar === "nova"
                    ? "Salvar"
                    : "Atualizar"}
              </button>
              <button
                type="button"
                onClick={() => {
                  abrir(undefined);
                  avisar("");
                }}
              >
                Cancelar
              </button>
            </form>
          )}
        </div>
      )}
    </>
  );
}
