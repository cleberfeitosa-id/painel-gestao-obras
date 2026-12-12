"""Integracao em PostgreSQL descartavel local. Ver README."""
import os
import shutil
import sys
import time
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

import psycopg

import derivado
from fila import assumir
from importar import importar

FIXTURE = Path(__file__).resolve().parents[2] / "tests/fixtures/bim/paredes.ifc"


def testar(db, raiz):
    obra, modelo, rev, anterior = [uuid4() for _ in range(4)]
    caminho = f"{obra}/{modelo}/{rev}/original.ifc"
    fonte = raiz / caminho
    fonte.parent.mkdir(parents=True)
    shutil.copyfile(FIXTURE, fonte)
    db.execute("insert into obras values(%s)", (obra,))
    db.execute("insert into bim_modelos(id,obra_id,nome) values(%s,%s,'Teste')", (modelo, obra))
    for n, id_rev, status in [(1, anterior, "ready"), (2, rev, "queued")]:
        db.execute("""insert into bim_revisoes
          (id,obra_id,modelo_id,sequencia,status,checksum_sha256,storage_path,nome_arquivo,tamanho_bytes)
          values(%s,%s,%s,%s,%s,%s,%s,'paredes.ifc',%s)""",
          (id_rev, obra, modelo, n, status, sha256(fonte.read_bytes()).hexdigest(),
           caminho.replace(str(rev), str(id_rev)), fonte.stat().st_size))
    db.execute("update bim_modelos set revisao_ativa_id=%s", (anterior,))

    def enfileirar(tipo="build_fragments"):
        db.execute("""insert into bim_jobs(obra_id,modelo_id,revisao_id,tipo,idempotency_key)
                   values(%s,%s,%s,%s,%s)""", (obra, modelo, rev, tipo, str(uuid4())))

    def consumir():
        return derivado.consumir(db, "teste", raiz)

    enfileirar("validate_ifc")
    importar(db, assumir(db, "A", "validate_ifc"), lambda p, d: shutil.copyfile(raiz / p, d))
    perdido = assumir(db, "A", "build_fragments")
    db.execute("update bim_jobs set lease_expires_at=now()-interval '1 second' where id=%s",
               (perdido.id,))
    assert not derivado.gerar(db, perdido, raiz)
    assert not list(raiz.rglob("*.frag"))
    # Queda depois do rename, antes do commit. Leitores so consultam registros ready.
    with patch.object(derivado, "finalizar", side_effect=SystemExit):
        try:
            consumir()
        except SystemExit:
            pass
    assert db.execute("select count(*) from bim_artefatos").fetchone() == (0,)
    assert len(list(raiz.rglob("*.frag"))) == 1
    assert db.execute("select status from bim_revisoes where id=%s", (rev,)).fetchone() == ("processing",)
    db.execute("update bim_jobs set lease_expires_at=now()-interval '1 second' where id=%s",
               (perdido.id,))
    inicio = time.monotonic()
    m = consumir()
    print("Conversao e reabertura (s)", round(time.monotonic()-inicio, 3))
    assert m["quantidade"] == 3 and m["metrosPorUnidadeIFC"] == 0.001
    assert m["revisao"] == str(rev) and m["unidade"] == "m"
    esperados = {"2cgxX1FWjFY9FPDd6UPXse": 0, "32uJXdviz4Efp29TDwYve0": 2,
                 "2dR4uSdED2SwxP28e9iEPG": 4}
    for e in m["elementos"]:
        z = esperados.pop(e["guid"])
        for real, alvo in zip([*e["bounds"], e["centroideSuperficie"]],
                              [[0,-3,-z-.15], [4,0,-z], [2,-1.5,-z-.075]], strict=True):
            assert all(abs(a-b)<1e-6 for a,b in zip(real, alvo, strict=True))
    assert not esperados
    assert db.execute("""select count(*) from bim_elementos where centroide is not null
        and bbox_min is not null and bbox_max is not null and geometry_hash is not null
        and revisao_id=%s""", (rev,)).fetchone() == (3,)
    for real, alvo in zip(m["bounds"], [[0,-3,-4.15], [4,0,0]], strict=True):
        assert all(abs(a-b)<1e-6 for a,b in zip(real, alvo, strict=True))
    status, relatorio, manifest = db.execute(
        "select status,relatorio_validacao,manifest from bim_revisoes where id=%s", (rev,)
    ).fetchone()
    assert status == "ready_with_warnings" and relatorio["avisos"] == ["SEM_CRS_PROJETADO"]
    assert relatorio["niveis"] == 1 and relatorio["geometrias"] == 3
    assert manifest["sha256"] == m["sha256"]
    completo = dict(relatorio, crs=True, representados=[e["guid"] for e in m["elementos"]])
    assert derivado.relatar(completo, m)[0] == "ready"
    completo["representados"].append("faltante")
    assert derivado.relatar(dict(completo, niveis=0), m)[1]["avisos"] == ["SEM_NIVEIS", "SEM_GEOMETRIA"]
    fonte.unlink()
    artefato = raiz / m["caminho"]
    assert derivado.executar(artefato)["elementos"] == m["elementos"]
    enfileirar()
    with patch.object(derivado, "executar", side_effect=OSError("segredo")):
        assert consumir() is False
    assert db.execute("select erro_codigo,resultado from bim_jobs where status='queued'").fetchone() == ("TRANSITORIO", {})
    db.execute("update bim_jobs set atualizado_em=now()-interval '1 hour' where status='queued'")
    assert consumir() == m and consumir() is None
    assert db.execute("select metadados from bim_artefatos").fetchall() == [(m,)]
    assert db.execute("select revisao_ativa_id from bim_modelos").fetchone() == (anterior,)
    artefato.write_bytes(b"corrompido")
    enfileirar()
    assert consumir() is False
    assert db.execute("select erro_codigo from bim_jobs where status='dead_letter'").fetchall() == [("INTEGRIDADE",)]
    print("BIM-025/026/027 OK")


if __name__ == "__main__":
    schema = Path(sys.argv[1]).read_text().split("create index idx_bim_modelos")[0]
    params = dict(host="127.0.0.1", port=int(os.environ["BIM_TEST_PORT"]), user="postgres",
                  password=os.environ["BIM_TEST_PASSWORD"], autocommit=True)
    banco = "teste_" + uuid4().hex
    with psycopg.connect(dbname="postgres", **params) as admin:
        admin.execute("create database " + banco)
        try:
            with psycopg.connect(dbname=banco, **params) as db, TemporaryDirectory() as pasta:
                db.execute("create table obras(id uuid primary key); create table perfis(id uuid primary key)")
                db.execute(schema)
                testar(db, Path(pasta).resolve())
        finally:
            admin.execute("drop database " + banco)
