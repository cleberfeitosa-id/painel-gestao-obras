"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  X,
  Focus,
  ClipboardPlus,
  Camera,
  Check,
  ListChecks,
} from "lucide-react";
import {
  criarTarefaIfc,
  alterarStatus,
  assinarUploadAnexo,
  registrarAnexo,
} from "@/app/(protegido)/tarefas/acoes";
import { comprimirImagem } from "@/lib/compressao-imagem";
import { identificarElemento } from "@/features/bim/identificar-elemento";
import {
  montarAncora,
  type EquipeIfc,
  type Escolhida,
  type Retomada,
} from "@/features/bim/selecao-integrada";
import type { Elemento } from "@/features/bim/quantitativos";

import { AssociarExistente } from "@/features/bim/associar-existente";
import type { MapaPlanta } from "@/features/bim/tarefas-existentes";
type Props = {
  plantas: { id: string; nome: string }[];
  folha?: MapaPlanta;
  grupo: Escolhida[];
  obra: string;
  usuario: string;
  sha: string;
  modelo: string;
  equipe: EquipeIfc;
  gerir: boolean;
  tarefa?: Retomada;
  aoCriar: (v: Retomada) => void;
  destacar: (pecas: Elemento[]) => void;
  fechar: () => void;
  selecionar: () => void;
  lista: () => void;
};
export function SelecaoObra(p: Props) {
  const n = p.grupo.length;
  return (
    <aside className="consulta vidro trabalho" aria-label="Tarefas do modelo">
      <header>
        <h2>
          {p.tarefa
            ? "Tarefa vinculada"
            : p.gerir
              ? "Planejar serviço"
              : "Tarefas"}
        </h2>
        <button aria-label="Recolher painel" onClick={p.fechar}>
          <X />
        </button>
      </header>
      {p.tarefa ? (
        <Executar key={p.tarefa.id} tarefa={p.tarefa} p={p} />
      ) : !p.gerir || !n ? (
        <div className="rolagem">
          <p>
            {p.gerir
              ? "Selecione as peças para planejar um serviço."
              : "Abra uma tarefa vinculada à obra e escolha localizar no modelo IFC."}
          </p>
          {p.gerir && (
            <button className="primario" onClick={p.selecionar}>
              Selecionar peças
            </button>
          )}
          <Link href={"/tarefas?obra=" + p.obra}>
            Consultar tarefas da obra ↗
          </Link>
        </div>
      ) : (
        <OpcoesTarefa key={p.grupo.map((x) => x.item.guid).join()} {...p} />
      )}
    </aside>
  );
}
function OpcoesTarefa(p: Props) {
  const [existente, trocar] = useState(false);
  return (
    <>
      <div className="segmentos abas-ifc">
        <button aria-pressed={!existente} onClick={() => trocar(false)}>
          Nova tarefa
        </button>
        <button aria-pressed={existente} onClick={() => trocar(true)}>
          Vincular existente
        </button>
      </div>
      {existente ? <AssociarExistente {...p} /> : <Planejar {...p} />}
    </>
  );
}
function Planejar(p: Props) {
  const [erro, avisar] = useState("");
  const [ocupado, aguardar] = useState(false);
  const [id] = useState(() => crypto.randomUUID());
  const trava = useRef(false);
  const ativo = useRef(true);
  useEffect(() => {
    ativo.current = true;
    return () => {
      ativo.current = false;
    };
  }, []);
  const itens = p.grupo.map((v) => v.item);
  const n = itens.length;
  const inicial = identificarElemento(itens[0]);
  const mesmoTipo = itens.every((e) => e.tipo === itens[0].tipo);
  const descricao = mesmoTipo ? inicial.titulo : "Seleção de peças";
  const local =
    new Set(itens.map((e) => e.local)).size === 1
      ? itens[0].local
      : "Vários locais";
  return (
    <form
      className="planejar-ifc"
      onSubmit={async (e) => {
        e.preventDefault();
        if (trava.current) return;
        const dados = new FormData(e.currentTarget);
        trava.current = true;
        aguardar(true);
        avisar("");
        try {
          const ancora = montarAncora(p.sha, p.modelo, p.grupo);
          if (dados.has("execucao")) ancora.execucao = "elemento";
          const titulo = String(dados.get("titulo")).trim();
          const exigeFoto = dados.has("foto");
          const responsavel = dados.get("responsavel") || null;
          const r = await criarTarefaIfc({
            id,
            obra: p.obra,
            usuario: p.usuario,
            titulo,
            ancora,
            descricao: dados.get("descricao"),
            responsavel,
            supervisor: dados.get("supervisor") || null,
            prioridade: dados.get("prioridade"),
            prazo: dados.get("prazo") || null,
            exigeFoto,
          });
          if (!r.id) {
            avisar(r.erro || "Não foi possível registrar a tarefa.");
            return;
          }
          // A resposta pertence a este formulario, nao a outra selecao posterior.
          if (!ativo.current) return;
          p.aoCriar({
            id: r.id,
            ancora,
            titulo,
            campo: {
              responsavel: responsavel === p.usuario,
              exigeFoto,
              concluida: false,
              foto: false,
            },
          });
        } catch {
          avisar(
            "Sem confirmação do servidor. Repita nesta janela para reutilizar a solicitação.",
          );
        } finally {
          trava.current = false;
          aguardar(false);
        }
      }}
    >
      <fieldset disabled={ocupado} className="rolagem">
        <section className="resumo-ux">
          <div className="campo">
            <b>
              {n} × {descricao}
            </b>
            <button type="button" onClick={p.lista}>
              Ver lista
            </button>
          </div>
          {local} · IFC {p.sha.slice(0, 8)}
        </section>
        <label>
          Título da tarefa
          <input
            name="titulo"
            required
            maxLength={200}
            defaultValue={`${descricao} · ${local}`.slice(0, 200)}
          />
        </label>
        {(["responsavel", "supervisor"] as const).map((c) => (
          <label key={c}>
            {c === "responsavel" ? "Responsável" : "Supervisor"}
            <select name={c}>
              <option value="">Não definido</option>
              {p.equipe.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Prazo
          <input name="prazo" type="date" />
        </label>
        <label className="opcao-ifc">
          <input name="foto" type="checkbox" />
          Exigir foto para concluir
        </label>
        <label className="opcao-ifc">
          <input type="checkbox" name="execucao" />
          Contar execução das peças após aprovação (1 un. por peça)
        </label>
        <details>
          <summary>Orientações e prioridade</summary>
          <label>
            Orientações
            <textarea name="descricao" maxLength={4000} />
          </label>
          <label>
            Prioridade
            <select name="prioridade" defaultValue="media">
              <option value="baixa">Baixa</option>
              <option value="media">Média</option>
              <option value="alta">Alta</option>
              <option value="urgente">Urgente</option>
            </select>
          </label>
        </details>
      </fieldset>
      <footer>
        {erro && <p role="alert">{erro}</p>}
        <small>
          1 tarefa · {n} {n === 1 ? "vínculo" : "vínculos"} · Sem medição
        </small>
        <button className="primario" disabled={ocupado}>
          <ClipboardPlus />
          {ocupado
            ? "Registrando…"
            : `Criar tarefa e vincular ${n} ${n === 1 ? "peça" : "peças"}`}
        </button>
      </footer>
    </form>
  );
}
function Executar({ tarefa: t, p }: { tarefa: Retomada; p: Props }) {
  const [foto, confirmar] = useState(!!t.campo?.foto);
  const [concluida, finalizar] = useState(!!t.campo?.concluida);
  const [ocupado, aguardar] = useState(false);
  const [erro, avisar] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const falta = t.campo?.exigeFoto && !foto;
  const locais = new Set(p.grupo.map(({ item }) => item.nivel || item.local));
  const local = locais.size === 1 ? [...locais][0] : "Vários locais";
  async function enviar(f?: File) {
    if (ocupado) return;
    aguardar(true);
    avisar("");
    try {
      if (f) {
        if (!f.type.startsWith("image/")) throw Error("Selecione uma foto.");
        const arquivo = await comprimirImagem(f);
        const a = await assinarUploadAnexo(t.id, arquivo.name);
        if (!a.url || !a.caminho)
          throw Error(a.erro || "Não foi possível iniciar o envio.");
        const resposta = await fetch(a.url, { method: "PUT", body: arquivo });
        if (!resposta.ok) throw Error("Falha ao enviar a foto.");
        const registro = await registrarAnexo({
          tarefaId: t.id,
          nomeArquivo: arquivo.name,
          caminho: a.caminho,
          tipo: "imagem",
          momento: "conclusao",
          mime: arquivo.type,
          tamanhoBytes: arquivo.size,
        });
        if (!registro.id)
          throw Error(registro.erro || "Foto ainda não confirmada.");
        confirmar(true);
      } else if (!falta) {
        const r = await alterarStatus(t.id, "concluido");
        if (r.erro) throw Error(r.erro);
        finalizar(true);
      }
    } catch (e) {
      avisar(
        e instanceof Error
          ? e.message
          : "Não foi possível confirmar. Confira a tarefa.",
      );
    } finally {
      aguardar(false);
    }
  }
  return (
    <>
      <div className="rolagem">
        <section className="resumo-ux">
          <b>{t.titulo}</b>
          {p.grupo.length} {p.grupo.length === 1 ? "peça" : "peças"}
          {local && ` · ${local}`}
        </section>
        <div className="segmentos">
          <button onClick={() => p.destacar(p.grupo.map((v) => v.item))}>
            <Focus />
            Enquadrar
          </button>
          <button onClick={p.lista}>
            <ListChecks />
            Ver peças
          </button>
        </div>
        <Link target="_blank" href={"/tarefas/" + t.id}>
          Abrir tarefa e evidências ↗
        </Link>
      </div>
      {t.campo?.responsavel && (
        <footer>
          <small role="status">
            {concluida
              ? "Tarefa concluída. Confira a avaliação na tarefa."
              : falta
                ? "Falta a foto do serviço."
                : foto
                  ? "Foto recebida. Ao concluir, a tarefa vai para avaliação."
                  : "Ao concluir, a tarefa vai para avaliação."}
          </small>
          {erro && <p role="alert">{erro}</p>}
          <input
            hidden
            ref={entrada}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void enviar(f);
            }}
          />
          {!concluida && (
            <button
              className="primario"
              disabled={ocupado}
              onClick={() => (falta ? entrada.current?.click() : void enviar())}
            >
              {ocupado ? (
                "Aguardando confirmação…"
              ) : falta ? (
                <>
                  <Camera />
                  Anexar foto
                </>
              ) : (
                <>
                  <Check />
                  Concluir tarefa
                </>
              )}
            </button>
          )}
        </footer>
      )}
    </>
  );
}
