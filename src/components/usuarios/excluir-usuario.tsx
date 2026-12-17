"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { Botao, Campo, Modal } from "@/components/ui";
import { excluirUsuarioDefinitivo } from "@/app/(protegido)/usuarios/acoes";

export function ExcluirUsuario({
  id,
  nome,
  email,
}: {
  id: string;
  nome: string;
  email: string;
}) {
  const [aberto, abrir] = useState(false);
  const [confirmacao, informar] = useState("");
  const [erro, falha] = useState("");
  const [salvando, iniciar] = useTransition();
  const confere = confirmacao.trim().toLowerCase() === email.toLowerCase();
  return (
    <>
      <Botao
        type="button"
        tamanho="sm"
        variante="fantasma"
        className="text-perigo"
        aria-label={"Excluir definitivamente " + nome}
        onClick={() => {
          informar("");
          falha("");
          abrir(true);
        }}
      >
        <Trash2 className="size-4" aria-hidden />
        Excluir conta
      </Botao>
      <Modal
        aberto={aberto}
        aoFechar={() => !salvando && abrir(false)}
        titulo="Excluir conta definitivamente?"
        descricao={nome}
      >
        <div className="space-y-4 text-left text-sm">
          <p>
            Esta ação remove a conta de acesso e o perfil. Não pode ser
            desfeita. Se houver histórico ou arquivos vinculados, a exclusão
            será bloqueada.
          </p>
          <p className="break-all">
            Para confirmar, digite <strong>{email}</strong>.
          </p>
          <Campo
            rotulo="E-mail de confirmação"
            type="email"
            autoComplete="off"
            value={confirmacao}
            disabled={salvando}
            onChange={(e) => informar(e.target.value)}
          />
          {erro && (
            <p role="alert" className="text-perigo">
              {erro}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Botao
              variante="contorno"
              type="button"
              onClick={() => abrir(false)}
              disabled={salvando}
            >
              Cancelar
            </Botao>
            <Botao
              variante="perigo"
              type="button"
              disabled={!confere || salvando}
              carregando={salvando}
              onClick={() =>
                iniciar(async () => {
                  falha("");
                  try {
                    const r = await excluirUsuarioDefinitivo({
                      id,
                      email: confirmacao,
                    });
                    if (r.erro) falha(r.erro);
                    else abrir(false);
                  } catch {
                    falha(
                      "Não foi possível confirmar o resultado. Atualize a lista.",
                    );
                  }
                })
              }
            >
              Excluir definitivamente
            </Botao>
          </div>
        </div>
      </Modal>
    </>
  );
}
