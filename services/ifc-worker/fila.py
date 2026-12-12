"""Fila transacional. Usar conexao autocommit dedicada com privilegios BIM."""
from dataclasses import dataclass
from uuid import UUID
from psycopg.types.json import Jsonb


@dataclass(frozen=True)
class Execucao:
    id: UUID
    worker: str
    tentativa: int
    revisao: UUID | None


def assumir(db, worker, tipo):
    if not worker.strip():
        raise ValueError("Worker ausente")
    with db.transaction():
        db.execute("""
          update public.bim_jobs set status='dead_letter', erro_codigo='LEASE_EXPIRADO',
            concluido_em=now(), atualizado_em=now(), lease_expires_at=null
          where tipo=%s and status='running' and lease_expires_at<=now()
            and tentativas>=max_tentativas
        """, (tipo,))
        linha = db.execute("""
          with candidato as (
            select id from public.bim_jobs
            where tipo=%s and tentativas<max_tentativas and (
              (status='queued' and (tentativas=0 or atualizado_em+
                make_interval(secs=>least(300,power(2,least(9,tentativas))::int))<=now()))
              or (status='running' and lease_expires_at<=now()))
            order by prioridade,criado_em,id for update skip locked limit 1
          )
          update public.bim_jobs j set status='running', worker_id=%s,
            tentativas=tentativas+1, heartbeat_at=now(), atualizado_em=now(),
            iniciado_em=coalesce(iniciado_em,now()), lease_expires_at=now()+interval '3 minutes'
          from candidato c where j.id=c.id
          returning j.id,j.worker_id,j.tentativas,j.revisao_id
        """, (tipo, worker)).fetchone()
        return Execucao(*linha) if linha else None


# A tentativa distingue duas execucoes sucessivas pelo mesmo worker.
DONO = """ where id=%s and worker_id=%s and tentativas=%s
 and status='running' and lease_expires_at>clock_timestamp()"""


def renovar(db, job):
    return db.execute("""
        update public.bim_jobs set heartbeat_at=now(), atualizado_em=now(),
        lease_expires_at=now()+interval '3 minutes'
    """ + DONO, (job.id, job.worker, job.tentativa)).rowcount == 1


def finalizar(db, job, resultado=None, erro=None):
    if erro not in (None, "TRANSITORIO", "IFC_INVALIDO", "INTEGRIDADE"):
        raise ValueError("Codigo de erro invalido")
    if not erro and resultado is None:
        raise ValueError("Resultado ausente")
    return db.execute("""
        update public.bim_jobs set
          status=case when %s::text is null then 'succeeded'
            when %s::text='TRANSITORIO' and tentativas<max_tentativas then 'queued'
            else 'dead_letter' end,
          erro_codigo=%s, resultado=%s, atualizado_em=now(), lease_expires_at=null,
          concluido_em=case when %s::text='TRANSITORIO' and tentativas<max_tentativas
            then null else now() end
    """ + DONO, (erro, erro, erro, Jsonb({} if erro else resultado), erro,
                 job.id, job.worker, job.tentativa)).rowcount == 1
