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
  const atual = validas.find((f) => f.nome === ativa);
  const alterada =
    atual &&
    (atual.disciplina !== filtro.disciplina ||
      atual.eletrica !== filtro.eletrica ||
      JSON.stringify(atual.caminho) !== JSON.stringify(filtro.caminho) ||
      atual.origem !== filtro.origem ||
      atual.busca !== filtro.busca ||
      atual.local !== filtro.local ||
      atual.servico !== filtro.servico ||
      atual.classe !== filtro.classe);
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
    const nova =
      editar === "excluir" ? outras : [...outras, { ...filtro, nome: titulo }];
    try {
      localStorage.setItem(chave, JSON.stringify(nova));
    } catch {
      avisar("Não foi possível salvar neste navegador.");
      return;
    }
    salvar(nova);
    ativar(editar === "excluir" ? "" : titulo);
    abrir(undefined);
    avisar("");
  }
  return (
    <>
      {sha && (
        <div className="catalogo">
          {!editar ? (
            <>
              <select
                aria-label="Consultas salvas"
                value={ativa}
                onChange={(e) => {
                  const f = validas.find((x) => x.nome === e.target.value);
                  ativar(e.target.value);
                  aplicar(
                    f
                      ? { ...f, servico: f.servico as Servico }
                      : {
                          servico: "elemento",
                          busca: "",
                          local: "",
                          classe: "",
                          origem: "",
                          disciplina: "",
                          eletrica: "",
                          caminho: [],
                        },
                  );
                }}
              >
                <option value="">Consultas salvas ({validas.length})</option>
                {validas.map((f) => (
                  <option key={f.nome} value={f.nome}>
                    {f.nome}
                    {ativa === f.nome && alterada ? " • alterada" : ""}
                  </option>
                ))}
              </select>
              <button
                aria-label="Salvar nova consulta"
                title="Salvar nova consulta"
                onClick={() => {
                  nomear("");
                  abrir("nova");
                }}
              >
                <BookmarkPlus />
              </button>
              {atual && (
                <>
                  <button
                    aria-label="Editar consulta"
                    title="Editar nome e atualizar filtros"
                    onClick={() => {
                      nomear(ativa);
                      abrir("editar");
                    }}
                  >
                    <Pencil />
                  </button>
                  <button
                    aria-label="Excluir consulta"
                    title="Excluir consulta"
                    onClick={() => abrir("excluir")}
                  >
                    <Trash2 />
                  </button>
                </>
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
                  <input
                    aria-label="Nome da consulta"
                    placeholder="Nome da consulta"
                    value={nome}
                    onChange={(e) => nomear(e.target.value)}
                    maxLength={80}
                    required
                  />
                  <p className="legenda">
                    Salva o cálculo e os filtros abaixo neste navegador, para
                    esta revisão do IFC.
                  </p>
                </>
              )}
              {erro && <p role="alert">{erro}</p>}
              <button type="submit" className="acao">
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
      <select
        aria-label="Cálculo do quantitativo"
        value={filtro.servico}
        onChange={(e) =>
          aplicar({
            ...filtro,
            servico: e.target.value as Servico,
            eletrica: "",
            caminho: [],
          })
        }
      >
        {Array.from(opcoes, ([s, n]) => (
          <option key={s} value={s}>
            {n}
          </option>
        ))}
      </select>
    </>
  );
}
