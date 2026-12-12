"""Consumidor local de build_fragments. Uma conexao autocommit por worker."""
import json
import subprocess
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from psycopg.types.json import Jsonb

from fila import assumir, finalizar, renovar

SCRIPT = Path(__file__).with_name("fragments.mjs").resolve()
MODULOS = SCRIPT.parents[2] / "node_modules"


def versao(nome):
    return json.loads((MODULOS / nome / "package.json").read_text())["version"]


CONVERSOR = f"fragments@{versao('@thatopen/fragments')}+web-ifc@{versao('web-ifc')}"
CONFIG = {"importer": "default", "script": sha256(SCRIPT.read_bytes()).hexdigest()}
HASH = sha256(json.dumps(CONFIG, sort_keys=True).encode()).hexdigest()


class Integridade(Exception):
    pass


def executar(*args):
    saida = subprocess.run(["node", SCRIPT, *args], capture_output=True,
                           check=True, timeout=120)
    return json.loads(saida.stdout.splitlines()[-1])


def consumir(db, worker, raiz):
    job = assumir(db, worker, "build_fragments")
    if not job:
        return None
    try:
        return gerar(db, job, Path(raiz))
    except Integridade:
        finalizar(db, job, erro="INTEGRIDADE")
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        finalizar(db, job, erro="TRANSITORIO")
    return False


def relatar(resumo, dados):
    guids = {e["guid"] for e in dados["elementos"]}
    faltantes = len(set(resumo["representados"]) - guids)
    avisos = []
    if not resumo["niveis"]:
        avisos.append("SEM_NIVEIS")
    if not resumo["crs"]:
        avisos.append("SEM_CRS_PROJETADO")
    if faltantes:
        avisos.append("SEM_GEOMETRIA")
    relatorio = {k: resumo[k] for k in ("schema", "metros", "total", "niveis", "crs")}
    relatorio.update(geometrias=len(guids), semGeometria=faltantes, avisos=avisos)
    return ("ready_with_warnings" if avisos else "ready"), relatorio


def gerar(db, job, raiz):
    raiz = raiz.resolve()
    linha = db.execute("""
        select r.obra_id,r.modelo_id,r.storage_path,r.checksum_sha256,
               r.tamanho_bytes,r.relatorio_validacao,r.status
        from public.bim_revisoes r join public.bim_jobs j
          on (r.id,r.modelo_id,r.obra_id)=(j.revisao_id,j.modelo_id,j.obra_id)
        where j.id=%s and j.tipo='build_fragments' and r.id=%s and r.status in ('processing','ready','ready_with_warnings')
    """, (job.id, job.revisao)).fetchone()
    if not linha:
        raise Integridade
    obra, modelo, caminho, sha, tamanho, resumo, estado = linha
    escala = resumo.get("metros")
    prefixo = f"{obra}/{modelo}/{job.revisao}"
    if caminho != f"{prefixo}/original.ifc" or not sha or not tamanho or not escala:
        raise Integridade
    chave = sha256(f"{sha}/{CONVERSOR}/{HASH}".encode()).hexdigest()
    local = f"{prefixo}/fragments/{chave}.frag"
    destino = raiz / local
    original = raiz / caminho
    if not all(p.resolve().is_relative_to(raiz) for p in (destino, original)):
        raise Integridade
    destino.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destino.parent) as pasta:
        temporario = Path(pasta) / "modelo.frag"
        existente = db.execute("""
            select checksum_sha256 from public.bim_artefatos
            where revisao_id=%s and tipo='fragments' and storage_path=%s and status='ready'
        """, (job.revisao, local)).fetchone()
        if estado != "processing" and (not existente or not destino.exists()):
            raise Integridade
        if existente and destino.exists():
            if sha256(destino.read_bytes()).hexdigest() != existente[0]:
                raise Integridade
            dados = executar(destino)
        else:
            if original.stat().st_size != tamanho or sha256(original.read_bytes()).hexdigest() != sha:
                raise Integridade
            dados = executar(original, temporario, sha)
        manifesto = dict(dados, revisao=str(job.revisao), original=sha, caminho=local,
                         conversor=CONVERSOR, config=CONFIG, configHash=HASH,
                         metrosPorUnidadeIFC=float(escala))
        with db.transaction():
            if not renovar(db, job):
                return False
            # Serializa publicacoes da mesma revisao, mesmo com jobs distintos.
            if not db.execute("""
                select id from public.bim_revisoes where id=%s and status=%s
                and checksum_sha256=%s and storage_path=%s and tamanho_bytes=%s for update
            """, (job.revisao, estado, sha, caminho, tamanho)).fetchone():
                raise Integridade
            pronto = db.execute("""
                select checksum_sha256 from public.bim_artefatos
                where revisao_id=%s and tipo='fragments' and storage_path=%s and status='ready'
            """, (job.revisao, local)).fetchone()
            if pronto and pronto[0] != dados["sha256"]:
                raise Integridade
            if estado != "processing":
                if not pronto or not finalizar(db, job, {"caminho": local, "sha256": dados["sha256"]}):
                    raise Integridade
                return manifesto
            if "representados" not in resumo:
                raise Integridade
            status, relatorio = relatar(resumo, dados)
            with db.cursor() as cursor:
                cursor.executemany("""
                    update public.bim_elementos set bbox_min=%s,bbox_max=%s,
                      centroide=%s,geometry_hash=%s,atualizado_em=now()
                    where revisao_id=%s and guid_ifc=%s
                """, [(Jsonb(e["bounds"][0]), Jsonb(e["bounds"][1]),
                       Jsonb(e["centroideSuperficie"]), e["geometria"], job.revisao, e["guid"])
                      for e in dados["elementos"]])
                if cursor.rowcount != dados["quantidade"]:
                    raise Integridade
            if temporario.exists():
                temporario.replace(destino)
            if not pronto:
                db.execute("""
                    insert into public.bim_artefatos(obra_id,modelo_id,revisao_id,tipo,
                      storage_path,tamanho_bytes,checksum_sha256,versao_conversor,config_hash,metadados)
                    values(%s,%s,%s,'fragments',%s,%s,%s,%s,%s,%s)
                """, (obra, modelo, job.revisao, local, dados["bytes"], dados["sha256"],
                      CONVERSOR, HASH, Jsonb(manifesto)))
            db.execute("""
                update public.bim_revisoes set status=%s,relatorio_validacao=%s,
                manifest=%s,processado_em=now() where id=%s and status='processing'
            """, (status, Jsonb(relatorio), Jsonb({k:v for k,v in manifesto.items()
                                                  if k != "elementos"}), job.revisao))
            if not finalizar(db, job, {"caminho": local, "sha256": dados["sha256"]}):
                raise Integridade
        return manifesto
