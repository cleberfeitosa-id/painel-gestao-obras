import { hashIfc } from "@/features/bim/arquivo-ifc";
import {
  desempacotarIfc,
  LIMITE_DERIVADO,
  LIMITE_PEQUENO,
} from "@/features/bim/derivado-ifc";

// Incrementar ao alterar o inventario, seu formato ou a conversao.
const VERSAO = "inventario-6:fragments-3.6.2:web-ifc-0.0.81";
const QUANTIDADE = 4;
const VALIDADE = 60 * 60 * 1000;
type Registro = {
  id: string;
  criado: number;
  pacote: ArrayBuffer;
  iv?: Uint8Array<ArrayBuffer>;
};
type Cifrado = Omit<Required<Registro>, "pacote"> & { pacote: ArrayBuffer | Blob };
const memoria = new Map<string, Registro>();

function memorizar(registro: Registro) {
  // Uma unica entrada grande por aba; as outras continuam limitadas a 40 MiB.
  if (registro.pacote.byteLength > LIMITE_PEQUENO)
    for (const [id, anterior] of memoria)
      if (anterior.pacote.byteLength > LIMITE_PEQUENO) memoria.delete(id);
  memoria.delete(registro.id);
  memoria.set(registro.id, registro);
  for (const [id, item] of memoria)
    if (memoria.size > QUANTIDADE || item.criado < registro.criado - VALIDADE)
      memoria.delete(id);
}

function lerMemoria(id: string) {
  const item = memoria.get(id);
  if (item && item.criado >= Date.now() - VALIDADE) return item;
  memoria.delete(id);
}

// Uma unica transacao por operacao. Limite por origem, mesmo com varias abas.
// O indice permite expirar entradas sem carregar seus bytes na memoria.
function disco(id: string, novo?: Cifrado) {
  return new Promise<Cifrado | undefined>((resolve, reject) => {
    const abertura = indexedDB.open("bim-derivados", 1);
    abertura.onupgradeneeded = () => {
      abertura.result
        .createObjectStore("modelos", { keyPath: "id" })
        .createIndex("criado", "criado");
    };
    abertura.onerror = abertura.onblocked = () => reject();
    abertura.onsuccess = () => {
      const banco = abertura.result;
      try {
        const tx = banco.transaction("modelos", "readwrite");
        const tabela = tx.objectStore("modelos");
        if (novo) {
          tabela.delete(id);
          tabela.delete("g:" + id);
          // Valores serializados grandes podem exceder o limite de uma mensagem
          // do IndexedDB. O Blob cifrado e armazenado fora da mensagem.
          tabela.put(novo);
        }
        let mantidos = 0;
        let leitura: IDBRequest<Cifrado | undefined> | undefined;
        const cursor = tabela.index("criado").openKeyCursor(null, "prev");
        cursor.onsuccess = () => {
          const atual = cursor.result;
          if (!atual) return;
          // O prefixo permite substituir o modelo grande sem carregar o anterior.
          if (
            novo?.id.startsWith("g:") &&
            String(atual.primaryKey).startsWith("g:") &&
            atual.primaryKey !== novo.id
          ) {
            tabela.delete(atual.primaryKey);
            atual.continue();
            return;
          }
          if (
            ++mantidos > QUANTIDADE ||
            Number(atual.key) < Date.now() - VALIDADE
          )
            tabela.delete(atual.primaryKey);
          else if (
            !novo &&
            (atual.primaryKey === id || atual.primaryKey === "g:" + id)
          )
            leitura = tabela.get(atual.primaryKey);
          atual.continue();
        };
        tx.oncomplete = () => resolve(leitura?.result);
        tx.onabort = () => reject();
      } catch {
        reject();
      } finally {
        banco.close();
      }
    };
  });
}

async function chave(escopo: string, hash: string, segredo: string) {
  if (!/^[0-9a-f]{64}$/.test(segredo)) throw Error("Chave invalida");
  const contexto = new TextEncoder().encode([VERSAO, escopo, hash].join(":"));
  const bytes = Uint8Array.from(segredo.match(/../g)!, (v) => parseInt(v, 16));
  const [id, aes] = await Promise.all([
    hashIfc(contexto.buffer),
    crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]),
  ]);
  return { id, aes, contexto };
}

export async function lerCacheIfc(
  escopo: string,
  hash: string,
  segredo?: string,
) {
  try {
    if (segredo) {
      const { id, aes, contexto } = await chave(escopo, hash, segredo);
      const registro = lerMemoria(id) ?? (await disco(id));
      if (!registro?.iv) return;
      const conteudo = registro.pacote;
      const tamanho =
        conteudo instanceof Blob ? conteudo.size : conteudo.byteLength;
      if (tamanho > LIMITE_DERIVADO + 16) return;
      const pacote = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: registro.iv, additionalData: contexto },
        aes,
        conteudo instanceof Blob ? await conteudo.arrayBuffer() : conteudo,
      );
      return desempacotarIfc(pacote);
    }
    const id = [VERSAO, escopo, hash].join(":");
    const registro = lerMemoria(id);
    if (registro && !registro.iv) return desempacotarIfc(registro.pacote);
  } catch {
    // Sessao renovada, pacote corrompido ou armazenamento indisponivel.
    return;
  }
}

export async function guardarCacheIfc(
  escopo: string,
  hash: string,
  pacote: ArrayBuffer,
  segredo?: string,
) {
  if (pacote.byteLength > LIMITE_DERIVADO) return;
  try {
    const criado = Date.now();
    if (segredo) {
      const { id, aes, contexto } = await chave(escopo, hash, segredo);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cifrado = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: contexto },
        aes,
        pacote,
      );
      const registro = { id, criado, iv, pacote: cifrado };
      try {
        await disco(
          id,
          pacote.byteLength > LIMITE_PEQUENO
            ? { ...registro, id: "g:" + id, pacote: new Blob([cifrado]) }
            : registro,
        );
        memoria.delete(id);
      } catch {
        // Mesmo sem quota, a aba pode reutilizar o pacote cifrado.
        memorizar(registro);
      }
      return;
    }
    // Arquivos locais nunca sao persistidos.
    const id = [VERSAO, escopo, hash].join(":");
    memorizar({ id, pacote, criado });
  } catch {
    // Falha no cache nao bloqueia a abertura.
  }
}
