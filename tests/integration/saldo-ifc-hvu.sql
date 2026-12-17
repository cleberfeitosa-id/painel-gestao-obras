-- Somente na base descartavel do roteiro HVU, depois de vincular as duas notas de teste.
-- psql local com -v ON_ERROR_STOP=1 -v hvu_teste=true -f tests/integration/saldo-ifc-hvu.sql
\if :hvu_teste
\else
  \echo 'Informe hvu_teste=true apenas na base local.'
  \quit
\endif
begin;
select id as eng from perfis where nome='Engenharia' and papel='gestor' and pode_editar_financeiro \gset
select id as campo from perfis where nome='Campo' and papel='colaborador' \gset
select id as coord from perfis where nome='Coordenacao' and papel='gestor' and not pode_editar_financeiro \gset
select id as adm from perfis where nome='Admin' and papel='admin' \gset

set local role authenticated;
set local request.jwt.claim.sub = :'eng';
do $$
declare
  s ifc_saldo_insumos;
  irmao orcamento_itens;
  a ifc_associacoes;
  q ifc_quantitativos;
  n compra_nfe_linhas;
  pedido jsonb;
  linha jsonb;
  outra jsonb;
  compra uuid;
  id1 text := '0'||repeat('A',21);
  id2 text := '1'||repeat('B',21);
begin
 select * into strict s from ifc_saldo_insumos where servico='UFCA:J0103' and nome like 'LAMPADA LED TUBULAR%';
 assert (s.aprovado,s.necessario,s.comprado,s.documentado,s.saldo,s.valor)=(1,2,2,2,0,31);
 assert (select count(*) from compras where obra_id=s.obra_id)=2;
 assert (select count(*) from compra_nfe_linhas where obra_id=s.obra_id)=2;
 select * into strict n from compra_nfe_linhas where substr(chave,26,9)='000000043';
 select compra_id into strict compra from compra_itens where id=n.compra_item_id;
 begin
   delete from compras where id=compra;
   raise exception 'Exclusao fiscal indevida';
 exception when foreign_key_violation then null;
 end;
 begin
   update compra_itens set quantidade=3 where id=n.compra_item_id;
   raise exception 'Edicao fiscal indevida';
 exception when raise_exception then
   if sqlerrm<>'desvincule_a_nfe' then raise;end if;
 end;

 linha:=jsonb_build_object('orcamentoItemId',s.item_id,'composicaoId',s.composicao_id,
   'composicaoComponenteId',s.componente_id,'quantidade',1,'valorUnitario',15.50,
   'categoria','material','unidade','UND','coeficiente',s.coeficiente);
 pedido:=jsonb_build_object('tentativa',gen_random_uuid(),'fornecedor',n.emitente,'dataCompra',n.emissao);
 -- Falha na segunda linha reverte o cabecalho e a primeira linha.
 begin
   perform registrar_compra_integrada(s.obra_id,pedido||jsonb_build_object(
     'itens',jsonb_build_array(linha||jsonb_build_object('produto',n.produto||'{"n":2}'::jsonb),
     linha||jsonb_build_object('produto',n.produto)),'nota',jsonb_build_object(
      'fornecedor',n.emitente,'data',n.emissao,'chave',n.chave,'hash',n.hash_xml)));
   raise exception 'Chave e linha repetidas';
 exception when unique_violation then null;
 end;
 assert not exists(select from compras where id=(pedido->>'tentativa')::uuid);
 assert not exists(select from compra_nfe_linhas where chave=n.chave and compra_nfe_linhas.linha=2);

 -- Outro servico da mesma obra pode usar a mesma composicao.
 select * into strict irmao from orcamento_itens where id=s.item_id;
 irmao.id:=gen_random_uuid();
 irmao.chave_estavel:=irmao.id::text;
 insert into orcamento_itens select irmao.*;
 perform registrar_compra_integrada(s.obra_id,pedido||jsonb_build_object('tentativa',gen_random_uuid(),
   'itens',jsonb_build_array(linha||jsonb_build_object('orcamentoItemId',irmao.id))));
 assert (select comprado=2 and saldo=0 from ifc_saldo_insumos where item_id=s.item_id and componente_id=s.componente_id);

 -- Um pedido avulso sem destino nunca baixa o saldo IFC.
 outra:=jsonb_build_object('descricao',s.nome,'quantidade',10,'unidade','UN','valorUnitario',1,'categoria','material');
 perform registrar_compra_integrada(s.obra_id,pedido||jsonb_build_object('itens',jsonb_build_array(linha,outra)));
 assert (select comprado=3 and documentado=2 and saldo=-1 from ifc_saldo_insumos where componente_id=s.componente_id);
 begin
   perform registrar_compra_integrada(s.obra_id,pedido||jsonb_build_object('itens',jsonb_build_array(linha)));
   raise exception 'Reenvio nao bloqueado';
 exception when unique_violation then null;
 end;
 delete from compra_nfe_linhas where compra_item_id=n.compra_item_id;
 assert (select comprado=3 and documentado=1 and saldo=-1 from ifc_saldo_insumos where componente_id=s.componente_id);
 begin
   insert into compra_nfe_linhas(compra_item_id,obra_id,chave,linha,hash_xml,emitente,emissao,produto)
   values(n.compra_item_id,n.obra_id,n.chave,n.linha,n.hash_xml,n.emitente,n.emissao,n.produto||'{"unidade":"CX"}'::jsonb);
   raise exception 'Caixa usada como unidade';
 exception when raise_exception then
   if sqlerrm<>'destino_nfe_incompativel' then raise;end if;
 end;
 begin
   perform registrar_compra_integrada(gen_random_uuid(),pedido||jsonb_build_object('itens',jsonb_build_array(linha)));
   raise exception 'Obra invalida aceita';
 exception when raise_exception then
   if sqlerrm<>'sem_permissao' then raise;end if;
 end;

 select * into strict q from ifc_quantitativos where item_id=s.item_id;
 select * into strict a from ifc_associacoes where item_id=s.item_id and sequencia=1;
 a.guid:=id1;
 a.tarefa_id:=null;
 insert into ifc_associacoes select a.*;
 a.guid:=id2;
 insert into ifc_associacoes select a.*;
 assert (select necessario=2 from ifc_saldo_insumos where componente_id=s.componente_id);
 q.id:=gen_random_uuid();
 q.origens:=jsonb_build_object(id1,1,id2,1);
 insert into ifc_quantitativos select q.*;
 assert (select lotes=2 and necessario=6 and comprado=3 and saldo=3 from ifc_saldo_insumos where componente_id=s.componente_id);
 -- Ao revisar uma das duas pecas do lote, so a outra permanece aprovada.
 a.sequencia:=2;
 insert into ifc_associacoes select a.*;
 assert (select lotes=2 and necessario=4 and comprado=3 and saldo=1 from ifc_saldo_insumos where componente_id=s.componente_id);
 a.guid:=id1;
 insert into ifc_associacoes select a.*;
 assert (select lotes=1 and necessario=2 and comprado=3 and saldo=-1 from ifc_saldo_insumos where componente_id=s.componente_id);
 raise notice 'Saldo, edicao, exclusao, duplicatas, atomicidade, excedente, desvinculo, unidade, obra e revisao parcial OK';
end $$;

set local request.jwt.claim.sub = :'adm';
do $$ begin
 assert exists(select from compra_nfe_linhas);
 assert exists(select from ifc_saldo_insumos);
end $$;
set local request.jwt.claim.sub = :'coord';
do $$ begin
 assert not exists(select from compra_nfe_linhas);
 assert not exists(select from ifc_saldo_insumos);
 begin
   perform registrar_compra_integrada((select id from obras limit 1),'{}');
   raise exception 'Gravacao financeira indevida';
 exception when raise_exception then
   if sqlerrm<>'sem_permissao' then raise;end if;
 end;
end $$;
set local request.jwt.claim.sub = :'campo';
do $$ begin
 assert not exists(select from compra_nfe_linhas);
 assert not exists(select from ifc_saldo_insumos);
 assert not has_table_privilege('anon','public.compra_nfe_linhas','select');
 assert not has_table_privilege('anon','public.ifc_saldo_insumos','select');
 assert not has_function_privilege('anon','public.registrar_compra_integrada(uuid,jsonb)','execute');
 raise notice 'Perfis e privilegios OK';
end $$;
rollback;
