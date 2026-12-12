"""Valida uma revisao reservada e grava o indice em uma transacao."""
from pathlib import Path
from tempfile import TemporaryDirectory
from psycopg.types.json import Jsonb

from fila import finalizar, renovar
from validar import inspecionar


def importar(db, job, baixar):
    if not renovar(db, job):
        raise RuntimeError("Execucao expirada")
    registro = db.execute("""
        select r.obra_id, r.modelo_id, r.storage_path, r.checksum_sha256, r.tamanho_bytes
        from public.bim_revisoes r join public.bim_jobs j
          on (r.id,r.modelo_id,r.obra_id)=(j.revisao_id,j.modelo_id,j.obra_id)
        where j.id=%s and j.tipo='validate_ifc' and r.id=%s and r.status='queued'
    """, (job.id,job.revisao)).fetchone()
    if not registro:
        raise ValueError("Revisao indisponivel")
    obra, modelo, caminho, sha, tamanho = registro
    if caminho != f"{obra}/{modelo}/{job.revisao}/original.ifc" or not sha or not tamanho:
        raise ValueError("Origem inconsistente")
    with TemporaryDirectory() as pasta:
        origem = Path(pasta) / "original.ifc"
        baixar(caminho, origem)
        dados = inspecionar(origem)
    if dados["sha256"] != sha or dados["bytes"] != tamanho:
        raise ValueError("Integridade invalida")
    total = len(dados["elementos"])
    resumo = {k: dados[k] for k in ("schema", "metros", "niveis", "crs", "representados")}
    resumo["total"] = total
    with db.transaction():
        if not renovar(db, job):
            raise RuntimeError("Execucao substituida")
        if not db.execute("""
             update public.bim_revisoes set status='processing',relatorio_validacao=%s
             where id=%s and status='queued' and storage_path=%s
               and checksum_sha256=%s and tamanho_bytes=%s
        """, (Jsonb(resumo),
              job.revisao,caminho,sha,tamanho)).rowcount:
            raise RuntimeError("Revisao alterada")
        with db.cursor() as cursor:
            cursor.executemany("""
                insert into public.bim_elementos
                  (obra_id,modelo_id,revisao_id,guid_ifc,ifc_type,nome,propriedades_indexadas)
                values (%s,%s,%s,%s,%s,%s,%s)
            """, [(obra,modelo,job.revisao,e["guid"],e["classe"],e["nome"],Jsonb(e["propriedades"]))
                  for e in dados["elementos"]])
        db.execute("""
            insert into public.bim_jobs(obra_id,modelo_id,revisao_id,tipo,idempotency_key)
            values(%s,%s,%s,'build_fragments',%s)
            on conflict(obra_id,idempotency_key) do nothing
        """, (obra,modelo,job.revisao,f"{job.revisao}:build_fragments:v1"))
        if not finalizar(db,job,{"total":total}):
            raise RuntimeError("Execucao expirada ao publicar indice")
    return total
