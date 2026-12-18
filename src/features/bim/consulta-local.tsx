"use client";
import {
  erroArquivoIfc,
  hashIfc,
  PARTE_IFC,
  type ModeloIfc,
} from "@/features/bim/arquivo-ifc";
import { lerCacheIfc } from "@/features/bim/cache-ifc";
import type { EntradaIfc } from "@/features/bim/derivado-ifc";
import { baixarModeloIfc } from "@/features/bim/transporte-ifc";
import { agruparPorBase, type DisciplinaIfc } from "@/features/bim/disciplinas";
import { formatarTamanho } from "@/lib/utils";
import {
  abrirModelo,
  configurarModelo,
  lerCompatibilizacao,
  salvarCompatibilizacao,
  listarModelos,
  prepararModelo,
  abrirRevisao,
} from "@/app/(protegido)/obras/[id]/bim/acoes";
import { RelatorioImportacao } from "@/features/bim/relatorio-importacao";
import type { RevisaoObra } from "@/features/bim/relatorio";
import { VoltarModulo } from "@/components/obras/jornada";
import dynamic from "next/dynamic";
import type { EquipeIfc, Retomada } from "@/features/bim/selecao-integrada";
import { useEffectEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, Box, CloudUpload, FolderOpen, X } from "lucide-react";
const Comparacao = dynamic(() => import("@/features/bim/comparacao"), {
  ssr: false,
});
const Visualizador = dynamic(() => import("@/features/bim/visualizador"), {
  ssr: false,
  loading: () => (
    <div className="centro vidro" role="status">
      Preparando visualizador…
    </div>
  ),
});
export default function ConsultaLocal({
  equipe,
  podeGerir,
  retomar,
  plantas,
  obra,
  escopo,
  nuvem,
  revisoes,
  indisponivel,
}: {
  equipe?: EquipeIfc;
  podeGerir: boolean;
  retomar?: Retomada;
  plantas?: { id: string; nome: string }[];
  obra: { id: string; nome: string };
  escopo: string;
  nuvem: Awaited<ReturnType<typeof listarModelos>>;
  revisoes: RevisaoObra[];
  indisponivel: boolean;
}) {
  const alvo = retomar?.ancora.sha;
  const inicial = alvo
    ? nuvem?.modelos.find((m) => m.hash === alvo)
    : nuvem?.modelos[0];
  const revisaoInicial = alvo
    ? revisoes.find((r) => r.checksum_sha256 === alvo)
    : revisoes[0];
  const [automatico, aguardarInicio] = useState(!!(inicial || revisaoInicial));
  const [removidos, arquivar] = useState(nuvem?.desvinculados ?? []);
  const [arquivo, abrir] = useState<EntradaIfc>();
  const [chave, mudar] = useState(0);
  const [indice, selecionar] = useState(0);
  const [busy, aguardar] = useState(false);
  const [erro, avisar] = useState("");
  const [modelos, atualizar] = useState(nuvem?.modelos ?? []);
  const [posicao, escolher] = useState(0);
  const [progresso, informar] = useState("");
  const modelo = modelos[posicao];

  const [selecionados, selecionarIfcs] = useState<string[]>([]);
  const [pares, definirPares] = useState(nuvem?.pares ?? []);
  const [disciplinas, comparar] = useState<DisciplinaIfc[]>();
  const unicos = Array.from(new Map(modelos.map((m) => [m.hash, m])).values());
  const opcoes = unicos.filter((m) => m.hash !== modelo?.hash);
  const marcados = opcoes.filter((m) => selecionados.includes(m.hash));
  const grupos = agruparPorBase(pares);
  const requisicao = useRef<AbortController | null>(null);
  useEffect(() => () => requisicao.current?.abort(), [escopo]);

  const aplicarLista = (lista: NonNullable<typeof nuvem>) => {
    atualizar(lista.modelos);
    arquivar(lista.desvinculados);
    definirPares(lista.pares);
    selecionarIfcs([]);
    escolher(0);
  };
  async function gerir(
    m: ModeloIfc,
    op: Parameters<typeof configurarModelo>[2],
  ) {
    if (
      busy ||
      (op === "desvincular" &&
        !window.confirm(
          `Desvincular ${m.nome} desta obra para toda a equipe? O arquivo e os vínculos históricos serão preservados. Você poderá restaurá-lo em Modelos.`,
        ))
    )
      return;
    aguardar(true);
    avisar("");
    try {
      const lista = await configurarModelo(obra.id, m, op);
      if (!lista) throw Error();
      aplicarLista(lista);
      if (
        (op === "desvincular" &&
          arquivo?.name === m.nome &&
          arquivo.hash === m.hash) ||
        (!arquivo && op === "restaurar")
      ) {
        abrir(undefined);
        if (lista.modelos[0]) await transferir(lista.modelos[0]);
      }
    } catch {
      avisar("Não foi possível confirmar a alteração. Atualize a página.");
    } finally {
      aguardar(false);
    }
  }
  function iniciar(comparacao = false) {
    requisicao.current?.abort();
    const controle = new AbortController();
    requisicao.current = controle;
    aguardar(true);
    avisar("");
    informar("Verificando modelo…");
    // Carregar o codigo 3D durante a autorizacao e a transferencia.
    if (comparacao) void import("@/features/bim/comparacao").catch(() => {});
    else void import("@/features/bim/visualizador").catch(() => {});
    return controle.signal;
  }
  function finalizar(signal: AbortSignal) {
    if (requisicao.current?.signal !== signal) return;
    requisicao.current = null;
    aguardar(false);
    informar("");
  }
  async function autorizar(origem: ModeloIfc, signal: AbortSignal) {
    signal.throwIfAborted();
    const acesso = await abrirModelo(obra.id, origem, escopo);
    signal.throwIfAborted();
    if (!acesso) throw Error("Modelo indisponivel");
    return acesso;
  }
  function baixar(origem: ModeloIfc, urls: string[], signal: AbortSignal) {
    return baixarModeloIfc(origem, urls, signal, (n, total) => {
      informar(
        n === total
          ? "Verificando integridade…"
          : `${origem.nome} · ${n} de ${total} partes baixadas…`,
      );
    });
  }
  async function disciplina(origem: ModeloIfc, signal: AbortSignal) {
    const { urls } = await autorizar(origem, signal);
    return (await baixar(origem, urls, signal)).original;
  }

  async function sobrepor(
    grupo?: { base: string; moveis: string[] },
    exigirSalvo = !!grupo,
  ) {
    const base = grupo ? unicos.find((m) => m.hash === grupo.base) : modelo;
    const moveis = grupo
      ? unicos.filter((m) => grupo.moveis.includes(m.hash))
      : marcados;
    if (!base || !moveis.length) return;
    const signal = iniciar(true);
    try {
      const camadas: DisciplinaIfc[] = [
        {
          arquivo: await disciplina(base, signal),
          hash: base.hash,
          salvo: null,
        },
      ];
      for (const movel of moveis) {
        const salvo = await lerCompatibilizacao(obra.id, {
          base: base.hash,
          movel: movel.hash,
        });
        if (exigirSalvo && !salvo) throw Error();
        camadas.push({
          arquivo: await disciplina(movel, signal),
          hash: movel.hash,
          salvo,
        });
      }
      signal.throwIfAborted();
      escolher(modelos.indexOf(base));
      selecionarIfcs(moveis.map((m) => m.hash));
      comparar(camadas);
    } catch {
      if (signal.aborted) return;
      avisar(
        "Falha ao abrir os modelos ou ajustes da obra. Atualize a página e tente novamente.",
      );
    } finally {
      finalizar(signal);
    }
  }
  async function transferir(origem: File[] | ModeloIfc) {
    const signal = iniciar();
    try {
      if (Array.isArray(origem)) {
        const falhas: string[] = [];
        let primeiro: { arquivo: File; hash: string } | undefined;
        for (const [indice, arquivo] of origem.entries()) {
          const etapa = `Arquivo ${indice + 1} de ${origem.length} · ${arquivo.name}`;
          informar(etapa);
          try {
            const erro = await erroArquivoIfc(arquivo);
            signal.throwIfAborted();
            if (erro || arquivo.name.length > 180) {
              falhas.push(
                arquivo.name +
                  " — " +
                  (erro ?? "Use um nome de até 180 caracteres."),
              );
              continue;
            }
            const hash = await hashIfc(await arquivo.arrayBuffer());
            signal.throwIfAborted();
            const urls = await prepararModelo(obra.id, {
              hash,
              tamanho: arquivo.size,
              nome: arquivo.name,
            });
            signal.throwIfAborted();
            if (!urls) throw Error();
            for (const [i, url] of urls.entries()) {
              if (!url) continue;
              informar(`${etapa} · parte ${i + 1} de ${urls.length}`);
              const resposta = await fetch(url, {
                method: "PUT",
                signal,
                headers: { "Content-Type": "application/octet-stream" },
                body: arquivo.slice(i * PARTE_IFC, (i + 1) * PARTE_IFC),
                credentials: "omit",
                referrerPolicy: "no-referrer",
              });
              if (!resposta.ok) throw Error();
            }
            primeiro ??= { arquivo, hash };
          } catch {
            signal.throwIfAborted();
            falhas.push(arquivo.name + " — selecione novamente para retomar.");
          }
        }
        signal.throwIfAborted();
        const lista = await listarModelos(obra.id);
        signal.throwIfAborted();
        if (!lista) throw Error();
        aplicarLista(lista);
        const i = lista.modelos.findIndex(
          (m) => m.hash === primeiro?.hash && m.nome === primeiro.arquivo.name,
        );
        escolher(Math.max(0, i));
        if (falhas.length)
          return avisar("Falhas no envio. " + falhas.join(" "));
        if (!primeiro || i < 0) throw Error();
        const { segredo } = await autorizar(lista.modelos[i], signal);
        abrir({
          name: primeiro.arquivo.name,
          original: primeiro.arquivo,
          hash: primeiro.hash,
          segredo,
        });
      } else {
        const { urls, segredo } = await autorizar(origem, signal);
        const { hash, nome: name } = origem;
        const derivado = await lerCacheIfc(escopo, hash, segredo);
        signal.throwIfAborted();
        if (derivado) abrir({ name, hash, derivado });
        else {
          const validado = await baixar(origem, urls, signal);
          signal.throwIfAborted();
          abrir({ name, ...validado, segredo });
        }
      }
      mudar((n) => n + 1);
    } catch {
      if (signal.aborted) return;
      avisar(
        Array.isArray(origem)
          ? "Não foi possível confirmar o envio. Selecione o mesmo IFC para retomar."
          : "Falha ao baixar ou verificar o IFC. Atualize a página e tente novamente.",
      );
    } finally {
      finalizar(signal);
    }
  }
  const rev = revisoes[indice];
  async function carregar(r?: RevisaoObra) {
    const signal = iniciar();
    try {
      const url = r
        ? await abrirRevisao(obra.id, r.id)
        : "/ifc-v1/exemplo-quadro.ifc";
      if (!url) throw Error();
      const resposta = await fetch(url, {
        signal,
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!resposta.ok) throw Error();
      const bytes = await resposta.arrayBuffer();
      if (r) {
        if (
          bytes.byteLength !== r.tamanho_bytes ||
          (await hashIfc(bytes)) !== r.checksum_sha256
        )
          throw Error();
      }
      signal.throwIfAborted();
      const name = r?.nome_arquivo ?? "Exemplo elétrico.ifc";
      abrir({
        original: new File([bytes], name),
        name,
        bytes,
        hash: r?.checksum_sha256,
      });
      mudar((n) => n + 1);
    } catch {
      if (signal.aborted) return;
      avisar(
        "Não foi possível verificar ou abrir o modelo. Atualize a página e tente novamente.",
      );
    } finally {
      finalizar(signal);
    }
  }
  const abrirInicial = useEffectEvent(() => {
    if (!automatico) return;
    aguardarInicio(false);
    if (inicial) {
      escolher(modelos.indexOf(inicial));
      void transferir(inicial);
    } else if (revisaoInicial) void carregar(revisaoInicial);
  });
  useEffect(() => {
    const timer = setTimeout(() => abrirInicial(), 0);
    return () => clearTimeout(timer);
  }, []);
  const comparacao = disciplinas && (
    <section className="inspecao-ifc comparando-ifc">
      <Comparacao
        disciplinas={disciplinas}
        escopo={escopo}
        salvar={
          nuvem?.podeEnviar
            ? async (indice, ajuste) => {
                const item = {
                  base: disciplinas[0].hash,
                  movel: disciplinas[indice].hash,
                };
                if (!(await salvarCompatibilizacao(obra.id, item, ajuste)))
                  return false;
                definirPares((atuais) => [
                  item,
                  ...atuais.filter(
                    (p) => p.base !== item.base || p.movel !== item.movel,
                  ),
                ]);
                return true;
              }
            : undefined
        }
        fechar={() => comparar(undefined)}
      />
    </section>
  );
  const upload = nuvem?.podeEnviar && (
    <>
      <label className={modelo ? "arquivo" : "arquivo primario"}>
        <CloudUpload /> Salvar IFCs na obra e abrir
        <input
          disabled={busy}
          type="file"
          multiple
          accept=".ifc"
          aria-label="Salvar IFCs na obra e abrir"
          onChange={(e) => {
            const arquivos = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = "";
            if (arquivos.length) {
              abrir(undefined);
              void transferir(arquivos);
            }
          }}
        />
      </label>
      <small>
        Selecione um ou mais IFCs. Todos ficarão disponíveis para quem tem
        acesso à obra. O primeiro será aberto. Arquivos diferentes com o mesmo
        nome serão mantidos.
      </small>
    </>
  );
  const restaurar = nuvem?.podeEnviar && removidos.length > 0 && (
    <details>
      <summary>Desvinculados · {removidos.length}</summary>
      {removidos.map((m) => (
        <button
          key={m.hash + m.nome}
          disabled={busy}
          onClick={() => gerir(m, "restaurar")}
        >
          Restaurar {m.nome} · {m.hash.slice(0, 8)}
        </button>
      ))}
    </details>
  );
  const seletor = (
    <label className="arquivo">
      <FolderOpen />
      Abrir IFC local
      <input
        disabled={busy}
        type="file"
        accept=".ifc"
        aria-label="Abrir IFC local"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) {
            abrir({ original: f, name: f.name });
            mudar((n) => n + 1);
          }
        }}
      />
    </label>
  );
  return (
    <>
      {comparacao}
      <section
        hidden={!!disciplinas}
        className="inspecao-ifc"
        aria-label={"Modelo IFC de " + obra.nome}
      >
        {!arquivo && (
          <div className="arquivos">
            <div className="barra vidro">
              <VoltarModulo modulo="bim" obra={obra.id} className="voltar">
                <ArrowLeft />
                {obra.nome}
              </VoltarModulo>
            </div>
          </div>
        )}
        {!arquivo && (automatico || busy) ? (
          <div className="centro vidro">
            {automatico ? (
              <p role="status">Abrindo modelo da obra…</p>
            ) : (
              <>
                <p role="status">{progresso || "Verificando modelo…"}</p>
                <button
                  onClick={() => {
                    const atual = requisicao.current;
                    if (atual) {
                      atual.abort();
                      finalizar(atual.signal);
                    }
                  }}
                >
                  Cancelar transferência
                </button>
              </>
            )}
          </div>
        ) : arquivo ? (
          <Visualizador
            arquivos={
              <>
                {modelos.map((m, i) => {
                  const atual =
                    m.hash === arquivo.hash && m.nome === arquivo.name;
                  return (
                    <section className="modelo-item" key={m.hash + m.nome}>
                      <b>{m.nome}</b>
                      <small>
                        {m.hash.slice(0, 8)} · {formatarTamanho(m.tamanho)}
                        {i === 0 ? " · Padrão da obra" : ""}
                        {atual ? " · Aberto" : ""}
                      </small>
                      <div>
                        {!atual && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              escolher(i);
                              abrir(undefined);
                              void transferir(m);
                            }}
                          >
                            Abrir
                          </button>
                        )}
                        {nuvem?.podeEnviar && (
                          <>
                            {i > 0 && (
                              <button
                                disabled={busy}
                                onClick={() => gerir(m, "padrao")}
                              >
                                Tornar padrão
                              </button>
                            )}
                            <button
                              disabled={busy}
                              onClick={() => gerir(m, "desvincular")}
                            >
                              Desvincular
                            </button>
                          </>
                        )}
                      </div>
                    </section>
                  );
                })}
                {erro && <p role="alert">{erro}</p>}
                {restaurar}
                {upload}
                {seletor}
                <button disabled={busy} onClick={() => abrir(undefined)}>
                  <X /> Fechar modelo
                </button>
              </>
            }
            compatibilizar={(sha) => {
              const base = modelos.find((m) => m.hash === sha);
              const outras = unicos.filter((m) => m.hash !== sha);
              if (!base || !outras.length)
                return (
                  <>
                    <p>
                      {!base
                        ? "Abra uma revisão salva na obra para usá-la como base."
                        : "Salve outra disciplina na obra para comparar os modelos."}
                    </p>
                    <button onClick={() => abrir(undefined)}>
                      Voltar aos arquivos
                    </button>
                  </>
                );
              const moveis = outras.filter((m) =>
                selecionados.includes(m.hash),
              );
              return (
                <>
                  <p>Modelo base · {base.nome}</p>
                  <h3>Disciplinas para comparar</h3>
                  {outras.map((m) => (
                    <label className="opcao-ifc" key={m.hash}>
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={selecionados.includes(m.hash)}
                        onChange={(e) =>
                          selecionarIfcs(
                            e.target.checked
                              ? [...selecionados, m.hash]
                              : selecionados.filter((h) => h !== m.hash),
                          )
                        }
                      />
                      {m.nome}
                    </label>
                  ))}
                  <small>
                    A comparação usa outra cena. Volte para retomar esta
                    seleção.
                  </small>
                  <button
                    disabled={busy || !moveis.length}
                    className="primario"
                    onClick={() =>
                      void sobrepor(
                        { base: sha, moveis: moveis.map((m) => m.hash) },
                        false,
                      )
                    }
                  >
                    Comparar disciplinas
                  </button>
                  {busy && <p role="status">{progresso}</p>}
                  {erro && <p role="alert">{erro}</p>}
                </>
              );
            }}
            equipe={equipe}
            retomar={retomar}
            plantas={plantas}
            key={chave}
            obra={obra}
            podeOrcar={podeGerir}
            arquivo={arquivo}
            escopo={escopo}
          />
        ) : (
          <div className="centro vidro inicio-ifc">
            <Box />
            <h1>Modelo IFC</h1>
            {retomar && (
              <p>
                Para retomar “{retomar.titulo}”, abra {retomar.ancora.modelo} ·{" "}
                {retomar.ancora.sha.slice(0, 10)}
              </p>
            )}
            <strong>{obra.nome}</strong>
            <p>
              Explore o modelo, consulte quantitativos e revise circuitos e
              quadros elétricos.
            </p>
            {!nuvem && (
              <p role="alert">
                Modelos na nuvem indisponíveis. Você ainda pode abrir um IFC
                local.
              </p>
            )}
            {pares.length > 0 && (
              <>
                <strong>Compatibilizações da obra</strong>
                {grupos.map((p) => (
                  <button
                    className="primario"
                    key={p.base}
                    disabled={busy}
                    onClick={() => sobrepor(p)}
                  >
                    Abrir {modelos.find((m) => m.hash === p.base)?.nome} +{" "}
                    {p.moveis.length === 1
                      ? unicos.find((m) => m.hash === p.moveis[0])?.nome
                      : p.moveis.length + " disciplinas"}
                  </button>
                ))}
              </>
            )}
            {modelo && (
              <>
                <select
                  aria-label="IFCs salvos na obra"
                  disabled={busy}
                  value={posicao}
                  onChange={(e) => {
                    escolher(Number(e.target.value));
                    selecionarIfcs([]);
                    avisar("");
                  }}
                >
                  {modelos.map((m, i) => (
                    <option key={m.hash + m.nome} value={i}>
                      {m.nome} · {formatarTamanho(m.tamanho)} ·{" "}
                      {new Date(m.criado).toLocaleString("pt-BR", {
                        timeZone: "America/Fortaleza",
                      })}
                    </option>
                  ))}
                </select>
                <button
                  disabled={busy}
                  className="primario"
                  onClick={() => transferir(modelo)}
                >
                  Abrir IFC da obra
                </button>
              </>
            )}
            {opcoes.length > 0 && (
              <>
                <fieldset className="lista-ifcs" disabled={busy}>
                  <legend>Sobrepor à base selecionada acima</legend>
                  {opcoes.map((m) => (
                    <label key={m.hash}>
                      <input
                        type="checkbox"
                        checked={selecionados.includes(m.hash)}
                        onChange={(e) => {
                          const incluir = e.target.checked;
                          selecionarIfcs((atuais) =>
                            incluir
                              ? [...atuais, m.hash]
                              : atuais.filter((h) => h !== m.hash),
                          );
                        }}
                      />
                      <span>
                        {m.nome}
                        <small>
                          {formatarTamanho(m.tamanho)} ·{" "}
                          {new Date(m.criado).toLocaleString("pt-BR", {
                            timeZone: "America/Fortaleza",
                          })}
                          {pares.some(
                            (p) => p.base === modelo.hash && p.movel === m.hash,
                          )
                            ? " · Ajuste salvo"
                            : ""}
                        </small>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <button
                  className="primario"
                  disabled={busy || !marcados.length}
                  onClick={() => sobrepor()}
                >
                  Sobrepor em planta e 3D
                  {marcados.length > 0
                    ? " · " + (marcados.length + 1) + " IFCs"
                    : ""}
                </button>
              </>
            )}
            {upload}
            {restaurar}
            {indisponivel && (
              <p role="alert">Revisões da obra indisponíveis.</p>
            )}
            {rev && (
              <>
                <select
                  aria-label="Revisão da obra"
                  value={indice}
                  disabled={busy}
                  onChange={(e) => {
                    selecionar(+e.target.value);
                    avisar("");
                  }}
                >
                  {revisoes.map((v, i) => (
                    <option key={v.id} value={i}>
                      {v.nome_arquivo} · rev. {v.sequencia}
                    </option>
                  ))}
                </select>
                <RelatorioImportacao dados={rev.relatorio_validacao} />
                <button
                  disabled={busy}
                  className="primario"
                  onClick={() => carregar(rev)}
                >
                  Abrir revisão da obra
                </button>
              </>
            )}
            {process.env.NODE_ENV === "development" && (
              <>
                <button disabled={busy} onClick={() => carregar()}>
                  Abrir exemplo elétrico do servidor
                </button>
                <small>
                  Modelo sintético para testes, sem vínculo com a obra.
                </small>
              </>
            )}
            {erro && <p role="alert">{erro}</p>}
            {seletor}
            <small>
              Limite de 500 MiB por IFC. Abrir localmente não envia o arquivo.
              Consultas salvas ficam neste navegador. Estimativas exigem
              conferência em projeto.
            </small>
            <a href="/ifc-v1/avisos.txt" target="_blank" rel="noreferrer">
              Licenças do visualizador
            </a>
          </div>
        )}
      </section>
    </>
  );
}
