# Painel de Gestão de Obras — Vasconcelos Engenharia

Sistema web integrado para planejamento, fiscalização de campo, levantamento quantitativo em pranchas PDF, medições contratuais e relatórios diários de obras.

---

## Sumário

1. [Visão Geral](#visão-geral)
2. [Arquitetura do Sistema](#arquitetura-do-sistema)
3. [Arquitetura do Banco de Dados](#arquitetura-do-banco-de-dados)
   - [Enums](#enums)
   - [Tabelas e Relacionamentos](#tabelas-e-relacionamentos)
   - [Segurança e Row Level Security (RLS)](#segurança-e-row-level-security-rls)
   - [Buckets de Armazenamento](#buckets-de-armazenamento)
4. [Módulos e Funcionalidades](#módulos-e-funcionalidades)
   - [1. Autenticação e Gestão de Usuários](#1-autenticação-e-gestão-de-usuários)
   - [2. Gestão de Obras e Executores](#2-gestão-de-obras-e-executores)
   - [3. Visualizador de Plantas e Calibragem de Escala](#3-visualizador-de-plantas-e-calibragem-de-escala)
   - [4. Levantamento Quantitativo (Takeoff 2D/3D)](#4-levantamento-quantitativo-takeoff-2d3d)
   - [5. Gestão de Tarefas Georreferenciadas](#5-gestão-de-tarefas-georreferenciadas)
   - [6. Medições e Pagamentos](#6-medições-e-pagamentos)
   - [7. Planejamento e Calendário](#7-planejamento-e-calendário)
   - [8. Relatório Diário de Obra (RDO)](#8-relatório-diário-de-obra-rdo)
   - [9. Modelo IFC e conferência de serviços](#9-modelo-ifc-e-conferência-de-serviços)
5. [Decisões Técnicas e Padrões de Projeto](#decisões-técnicas-e-padrões-de-projeto)
6. [Estrutura de Diretórios](#estrutura-de-diretórios)
7. [Variáveis de Ambiente](#variáveis-de-ambiente)
8. [Instalação e Execução Local](#instalação-e-execução-local)
9. [Deploy e Operações](#deploy-e-operações)

---

## Visão Geral

O **Painel de Gestão de Obras** foi projetado para digitalizar o fluxo operacional de canteiros de obras e escritórios de engenharia. Ele unifica em uma única plataforma:

- **Plantas em PDF interativas** com calibragem real de escala métrica.
- **Levantamento quantitativo elétrico e estrutural** com suporte a circuitos, caixas, eletrodutos, áreas poligonais e descidas/subidas verticais 3D.
- **Apontamento de tarefas em campo** vinculado a pontos ou regiões da prancha técnica, com controle de evidências fotográficas obrigatórias e aprovações.
- **Medição física e financeira** integrada a catálogo de preços e pagamentos parcelados.
- **RDO automatizado** com consolidação diária/periódica de atividades, clima, fotos e snapshots da planta com marcadores.

---

## Arquitetura do Sistema

```text
App Next.js 16 / React 19
├── Server Components ── leitura/SSR ──┐
├── Server Actions ───── validação ─────┼── Supabase Auth / Postgres / Storage
├── proxy.ts ─────────── sessão/auth ───┘                │
└── cliente navegador ── pdfjs/Three.js                 └── Resend (e-mail)
```

### Stack Tecnológica

| Camada | Tecnologia | Detalhes |
|---|---|---|
| **Framework** | Next.js 16.3 (App Router) | React 19, Server Components por padrão, Server Actions para mutações |
| **Linguagem** | TypeScript 5 (Strict mode) | Tipagem estática fim a fim derivada do schema do banco |
| **Estilização** | Tailwind CSS v4 | CSS-first (`globals.css` `@theme inline`), `clsx` + `tailwind-merge` (`cn()`) |
| **Banco de Dados** | Supabase / PostgreSQL | Modelo relacional em evolução, migrações SQL, RLS/RPCs |
| **Autenticação** | Supabase Auth + SSR | Sessão baseada em cookies seguros gerenciada via `proxy.ts` |
| **Storage** | Supabase Storage | Buckets privados `plantas`, `anexos` e `orcamentos`; uploads assinados |
| **Manipulação PDF** | `pdfjs-dist` + `react-pdf` + `pdf-lib` | Renderização vetorial no canvas, visualização e geração de pranchas anotadas |
| **3D / Geometria** | Three.js + `@types/three` | Visualização tridimensional de pavimentos, descidas e circuitos |
| **Datas & Fusos** | `date-fns` + wrapper local | Datas civis seguras para `America/Fortaleza` |
| **E-mails** | Resend | Envio de notificações e convites com templates transacionais |
| **Impressão / RDO** | `react-to-print` | Renderização e impressão via engine do navegador |

---

## Arquitetura do Banco de Dados

O banco de dados usa PostgreSQL/Supabase sob `public`. O schema e suas policies evoluem em migrations; o banco efetivamente instalado e os tipos locais podem divergir e devem ser reconciliados antes de operar.

### Enums

Confira a enumeração vigente em `src/lib/supabase/database.types.ts` e suas migrations. Evite duplicar aqui o inventário, que diverge entre versões locais e ambientes implantados.

### Tabelas e Relacionamentos

Os domínios relacionais incluem obras/usuários, plantas, tarefas, levantamentos, medições, orçamento, composições, compras, quadros, compatibilizações e RDO. As FKs específicas ficam em `src/lib/supabase/database.types.ts` e nas migrations. Este é um sumário de domínios, não um diagrama completo de cardinalidades.

---

### Segurança e Row Level Security (RLS)

O código atual **ainda não implementa isolamento multi-tenant**: não existe `organizacao_id`/`empresa_id` e os usuários compartilham o escopo que as policies atuais permitem. O responsável informa que o projeto Supabase é compartilhado; não cadastrar uma segunda organização como se ela já estivesse isolada.

**Direção arquitetural confirmada:** identidade única por organização, papel/financeiro local, banco compartilhado com isolamento por organização. O runtime ainda não está multi-tenant. **Onboarding operacional: somente por convite de admin; signup público desabilitado na Auth live** (2026-12-01). Isso não isola tenants nem altera grants/RLS/RPCs existentes.

- Policies variam por tabela, papel e operação. Algumas leituras são compartilhadas; conferir cada policy/grant efetivo antes de afirmar que existe proteção.
- Perfis `admin`, `gestor`, `colaborador` e uma permissão separada de edição financeira se aplicam junto com validações de supervisor/responsável.
- `createAdminClient()` usa a secret key e ignora RLS. Executar apenas no servidor após validar papel, objeto e vínculos; o título de administrador na UI não torna seguro um bypass irrestrito.
- **Grants/RPC/Auth de produção — estado confirmado read-only em 2026-12-01:** `anon` tem privilégios amplos nas 34 tabelas de `public`; três policies `PUBLIC USING(true)` cobrem as tabelas de compatibilização; `reconstruir_itens_orcamento(...)` é executável por `anon` e `SECURITY DEFINER`, sem autorização interna no corpo; defaults também concedem privilégios amplos a `anon`. Estes acessos são intencionais pelo owner e permanecem inalterados; não classificar como incidente nem alterar automaticamente. Não chamar/testar anon/RPCs na produção. Ver `docs/triagem-seguranca-supabase-2026-12-01.md` para alcance e limites da leitura, incluindo logs inconclusivos.
- **Cadastro público desligado:** Auth `disable_signup=true`; signup público removido da UI/Server Actions nesta branch (deploy pendente). Convites de admin continuam sendo o fluxo operacional, sujeitos ao link de deploy atualizado.
- O trigger `handle_new_user()` ainda lê `raw_user_meta_data.papel`; metadata não é fonte de autorização. No fluxo público removido, isso deixa de aceitar papel por auto-cadastro. Convites confiáveis de admin enviam papel nesta metadata, então uma mudança no trigger/provisionamento é uma etapa futura explícita, não parte desta contenção mínima.
- `supabase/db.sql` é um dump estrutural da produção, não backup de dados; `.gitignore` o exclui do Git e `.vercelignore` do pacote Vercel. Manter as duas proteções sincronizadas.
- **Ação de contenção mínima concluída:** desligado signup público via Auth e removido formulário/Server Action pública; usuários existentes, login e convites administrativos preservados. Nenhuma alteração em grants, policies ou RPCs.
- Policies do Storage e autorização de URLs assinadas precisam ser conferidas separadamente das policies nas tabelas.
- No modelo futuro, organização do perfil, objeto da obra e escopo do Storage/RPC têm de ser validados no servidor. `createAdminClient()` ignora RLS: validar o tenant antes de qualquer operação privilegiada. Não criar um banco por usuário.

---

### Buckets de Armazenamento

| Bucket | Acesso | Tipos de Arquivo | Finalidade |
|---|---|---|---|
| `plantas` | Privado | PDFs | Pranchas técnicas originais |
| `anexos` | Privado | Arquivos de evidência | Fotos, vídeos e anexos de tarefa |
| `orcamentos` | Privado | Arquivos de orçamento | Bucket introduzido na migration `0020_fundacao_orcamento_sprint20.sql` |

---

## Módulos e Funcionalidades

### 1. Autenticação e Gestão de Usuários
- **Fluxo de Acesso Seguro**: Login com e-mail/senha, recuperação de acesso e primeiro acesso via convite com token seguro.
- **Onboarding multiempresa:** signup público permanece desligado; operar com convite de admin até o fluxo de organização estar implementado. O trigger ainda lê `user_metadata.papel`; não tratar essa metadata como fonte confiável de autorização. Convites atuais dependem dela para provisionar o papel, então endurecer o trigger exige uma substituição server-side testada, fora deste escopo mínimo. Ver nota `Proposta de arquitetura de organizações e isolamento`.
- **Painel de Usuários**: Administradores podem convidar membros, alterar papéis (`admin`, `gestor`, `colaborador`) e gerenciar status.

---

### 2. Gestão de Obras e Executores
- **Cadastro e Visão Geral**: Gestão de escopo, datas de início e entrega, endereço físico e status (`planejamento`, `em_andamento`, `pausada`, `concluida`).
- **Dashboard da Obra**: Indicadores de avanço físico, tarefas em atraso, total de pranchas, balanço de medições e equipe alocada.
- **Gestão de Executores**: Cadastro de empreiteiros e terceirizados, vinculação de supervisores internos e associação direta nas ordens de serviço/tarefas.

---

### 3. Visualizador de Plantas e Calibragem de Escala
- **Renderização Vetorial de Alta Performance**: Visualização de arquivos PDF de grande formato com controle de zoom, pan (arraste), rotação e paginação.
- **Calibragem de Escala**:
  - Marcação de dois pontos de referência conhecidos sobre o desenho técnico (ex: cota de 5,00 m).
  - Cálculo automático de pixels por metro (PPM) e persistência no banco.
  - Habilita réguas de medição de distâncias lineares e cálculo de áreas em tempo real.
- **Exportação de Prancha Anotada**: Geração de novo arquivo PDF vetorizado contendo todos os pinos de tarefas desenhados sobre a prancha original através da `pdf-lib`.

---

### 4. Levantamento Quantitativo (Takeoff 2D/3D)
Módulo CAD-like especializado para orçamentação e extração quantitativa direto da prancha:
- **Ferramentas de Desenho Técnico**:
  - **Pontos**: Tomadas, interruptores, luminárias, caixas de passagem e quadros (QGBT/QDC).
  - **Distâncias Lineares**: Traçado contínuo de tubulações, canaletas e esteiras com cálculo métrico.
  - **Circuitos e Fiação**: Configuração de condutores por trecho (Fase, Neutro, Terra, Retorno), bitolas (mm²) e comprimento extra de pontas de ligação.
  - **Áreas Poligonais**: Cálculo de superfícies (m²) para pisos, alvenarias, forros ou pintura usando o algoritmo de Shoelace.
  - **Descidas e Subidas Verticais**: Lançamento de prumadas e alimentação entre pisos com cotas de altura e pé-direito.
- **Gerenciador de Níveis / Pavimentos**: Configuração de alturas de piso e laje.
- **Visualizador 3D Integrado (Three.js)**: Inspeção espacial em 3 dimensões das descidas, caixas e prumadas elétricas.
- **Exportação e Conversão**:
  - Resumo de materiais em CSV e impressão técnica.
  - **Conversão Direta em Tarefas**: Geração em lote de ordens de serviço a partir dos elementos do levantamento.

---

### 5. Gestão de Tarefas Georreferenciadas
- **Georreferenciamento no PDF**: Pinos pontuais ou demarcação de regiões poligonais amarrados ao espaço métrico do PDF.
- **Fluxo de Trabalho e Status**: Transição entre `pendente`, `em_execucao` e `concluido`.
- **Controle de Evidências (Comprovação Obrigatória)**:
  - Configuração granular exigindo foto, vídeo ou arquivo para conclusão do serviço.
  - Bloqueio de finalização no servidor caso os anexos obrigatórios não tenham sido enviados.
  - Compressão automática de imagens no navegador antes do upload para economia de banda.
- **Fluxo de Aprovação e Qualidade**: Envio para fiscalização do gestor, permitindo aprovação ou devolução com apontamento de correções.
- **Dependências e Tags**: Vínculos de precedência entre tarefas (bloqueios) e categorização por tags customizadas.
- **Criação e Edição em Lote**: Modo de seleção múltipla na planta com rascunho de lote (`lote_rascunhos`) e atualização coletiva de prazos/responsáveis.

---

### 6. Medições e Pagamentos
- **Boletins de Medição**: Emissão de medições quinzenais/mensais com controle de período e status.
- **Catálogo de Preços**: Tabela de preços unitários integrada (serviços e materiais).
- **Vínculo com Tarefas**: Importação de itens concluídos no canteiro para o boletim de medição.
- **Gestão Financeira de Pagamentos**: Registro de parcelas, retenções contratuais, saldo a pagar, data de quitação e comprovantes fiscais/bancários.

---

### 7. Planejamento e Calendário
- **Visão Mensal e Diária**: Calendário interativo para acompanhamento de cronograma e prazos de entrega.
- **Filtros e Alertas**: Identificação visual de tarefas atrasadas, críticas ou com prazo próximo.
- **Ajuste de Cronograma**: Reagendamento ágil de prazos respeitando fusos horários locais.

---

### 8. Relatório Diário de Obra (RDO)
- **Consolidação Diária Automatizada**: Agrupamento em tempo real das atividades concluídas no dia, tarefas em andamento, efetivo de mão de obra e ocorrências.
- **Snapshots Visuais da Planta**: Recortes automáticos da prancha com os pinos das tarefas executadas no dia para contextualização no relatório.
- **Relatórios por Período**: Emissão consolidada semanal ou mensal para envio a clientes e investidores.
- **Impressão Profissional**: Layout otimizado para exportação PDF de alta resolução diretamente pela engine de impressão do navegador (`react-to-print`).

---

### 9. Modelo IFC e conferência de serviços

Em **Obras → obra → Modelo IFC**, abra uma revisão autorizada. `BIM_VIEWER_ENABLED` e `BIM_VIEWER_OBRAS` controlam disponibilidade no servidor, não autorização. Mudar entre 3D, planta e comparação não muda a seleção. **Isolar** muda a vista; **Usar como seleção** muda as peças de trabalho.

- **Quantitativos**: escolha Seleção, Filtro ou Modelo, confira propriedade, unidade, cobertura e parcelas. **Planejar frente de serviço** usa a composição compatível para simular recursos diretos e viagens, sem emitir pedidos ou medir.
- **Orçamento → Memória de cálculo**: compare os vínculos do modelo ou um recorte com o orçamento e, opcionalmente, um memorial textual no padrão UFCA. A leitura do PDF é local. Confira página, detalhe e peças antes de imprimir ou exportar CSV. Uma correspondência sugerida não atesta exequibilidade. O rascunho do detalhe fica no navegador; o aceite do quantitativo é outro fluxo.
- **Tarefas**: criar, retomar ou indicar o primeiro vínculo espacial de uma tarefa existente. Não confundir com a associação de uma parcela orçamentária. O primeiro vínculo exige a função da migração `20261218094500`, sem retroatividade automática. Ver [implantação](docs/implantacao.md) e `tests/integration/vinculos-ifc.mjs` (Postgres isolado, separado de `npm test`).

A referência de interação para as demais telas está em [Padrões de UI/UX](docs/ui-ux.md). Em `npm run dev`, o Agentation permite anotações locais; não compartilhar dados da obra ao copiar comentários. Não é uma ferramenta de produção.

## Decisões Técnicas e Padrões de Projeto

1. **Upload Direto via URLs Pré-Assinadas (Bypass de Serverless Payload)**:
   - Funções serverless da Vercel limitam o corpo da requisição a 4,5 MB. O sistema nunca trafega arquivos binários pelo backend Node.js. A Server Action gera uma URL pré-assinada (`assinarUpload`) e o navegador realiza o envio direto ao Supabase Storage via PUT/Tus.
2. **Coordenadas Matemáticas no Espaço do PDF**:
   - Pinos e geometrias são armazenados em coordenadas absolutas de PDF (origem no canto inferior esquerdo, eixo Y crescente para cima, medido em pontos tipográficos `pt`).
   - A renderização converte essas coordenadas em porcentagens relativas (`left %`, `top %`) sobre a viewport, garantindo precisão milimétrica independente de DPI, nível de zoom ou tamanho da tela.
3. **Tratamento Seguro de Datas e Fusos Horários (`datas.ts`)**:
   - Campos `date` do PostgreSQL (ex: `2026-08-31`) são interpretados sem conversão ingênua para UTC (que causaria o erro *off-by-one* no Brasil - UTC-3). O módulo `src/lib/datas.ts` padroniza o fuso `America/Fortaleza`.
4. **Renovação de Sessão via `proxy.ts`**:
   - Seguindo o padrão do Next.js 16, a proteção de rotas e a renovação dos tokens de autenticação ocorrem na camada de proxy, evitando mutações de cookies proibidas durante a renderização de Server Components.
5. **Resiliência em Serviços Auxiliares**:
   - Falhas no envio de e-mails transacionais (Resend) ou limpeza de arquivos secundários são capturadas em blocos `try/catch` isolados, impedindo que erros externos abortem transações de negócio principais.

---

## Estrutura de Diretórios

```
.
├── src/
│   ├── app/                                 # Rotas e páginas (App Router)
│   │   ├── (protegido)/                     # Rotas autenticadas
│   │   │   ├── painel/                      # Dashboard principal
│   │   │   ├── obras/                       # Gestão de obras, plantas e medições
│   │   │   │   └── [id]/
│   │   │   │       ├── executores/          # Empreiteiros e equipes da obra
│   │   │   │       ├── levantamento/        # Quantitativos da obra
│   │   │   │       ├── medicoes/            # Boletins de medição e pagamentos
│   │   │   │       └── plantas/             # Pranchas técnicas e calibragem
│   │   │   ├── tarefas/                     # Gestão de tarefas, lote e tags
│   │   │   ├── levantamento/                # Editor de levantamento 2D/3D
│   │   │   ├── calendario/                  # Cronograma mensal e diário
│   │   │   ├── relatorios/                  # RDO (diário e por período)
│   │   │   └── usuarios/                    # Controle de acessos e papéis
│   │   ├── auth/                            # Callbacks de autenticação
│   │   ├── cadastro/                        # Criação de conta
│   │   ├── login/                           # Autenticação
│   │   └── definir-senha/                   # Aceite de convite e senha
│   ├── components/                          # Componentes React
│   │   ├── ui/                              # Primitivos de UI (botões, modais, inputs)
│   │   ├── layout/                          # Sidebar, header e navegação
│   │   ├── obras/                           # Componentes de obras e formulários
│   │   ├── plantas/                         # Visualizador PDF, pinos, calibragem
│   │   ├── levantamento/                    # Editor CAD, Three.js 3D, níveis
│   │   ├── tarefas/                         # Listas, filtros, anexos, aprovações
│   │   ├── medicao/                         # Painel de medições e pagamentos
│   │   └── relatorios/                      # Layout de impressão do RDO
│   └── lib/                                 # Lógica de domínio e infraestrutura
│       ├── supabase/                        # Clients Supabase (server, admin, session)
│       ├── pdf/                             # Matemática de coordenadas e exportação
│       ├── levantamento/                    # Algoritmos de cálculo e exportação CSV
│       ├── domain/                          # Mapeamento de rótulos e enums
│       ├── datas.ts                         # Tratamento fuso-safe de datas
│       ├── armazenamento.ts                 # URLs assinadas e gestão de buckets
│       ├── compressao-imagem.ts             # Otimização de imagens client-side
│       ├── email.ts                         # Integração Resend
│       └── utils.ts                         # Utilitários gerais
├── supabase/
│   └── migrations/                          # 50 migrations SQL; históricos incluem 0002 duplicado
├── proxy.ts                                 # Interceptor de autenticação e sessão
└── package.json
```

---

## Variáveis de Ambiente

Crie um arquivo `.env.local` na raiz do projeto com base nas definições abaixo:

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://sua-instancia.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_sua_chave_publicavel
SUPABASE_SECRET_KEY=sb_secret_sua_chave_secreta_servidor

# Aplicação
NEXT_PUBLIC_APP_URL=http://localhost:3000

# E-mail (Resend) - Opcional em desenvolvimento
RESEND_API_KEY=re_sua_chave_api
RESEND_FROM="Vasconcelos Engenharia <notificacoes@seudominio.com.br>"
```

---

## Instalação e Execução Local

### Pré-requisitos
- Node.js 20+ ou 22+
- Gerenciador de pacotes `npm`
- Instância ativa do Supabase (Cloud ou Docker local)

### Passo a Passo

1. **Clonar o repositório e instalar dependências**:
   ```bash
   git clone <url-do-repositorio>
   cd "Painel de Gestão"
   npm install
   ```

2. **Configurar variáveis de ambiente**:
   ```bash
   cp .env.example .env.local
   # Preencha as credenciais no .env.local
   ```

3. **Não aplicar migrations de forma automática a um projeto Supabase existente**. O histórico versionado tem dois arquivos `0002` e não foi reconciliado com `supabase_migrations.schema_migrations` do ambiente. Antes de qualquer alteração, confirmar target e sequência de migrations, usar ambiente local isolado, revisar diff do schema e planejar backup/restore e rollback. `supabase db push` e SQL Editor podem modificar dados reais; não são comandos de onboarding neste README.

4. **Executar em modo de desenvolvimento**:
   ```bash
   npm run dev
   ```
   Acesse a aplicação em `http://localhost:3000`.

5. **Gates de qualidade**:
   ```bash
   npm test            # testes unitários; Playwright runner sem browser/Supabase
   npm run lint        # ESLint
   npx tsc --noEmit    # type-checking completo
   npm run build       # build de produção
   ```

   Para gravar o próximo `sprints/sprintN.txt` e incrementar a versão patch depois dos gates, execute `npm run sprint:registrar` **fora de main**. O script não commita, envia nem implanta.

---

## Deploy e Operações

O projeto está configurado para deploy contínuo (CI/CD) na **Vercel** acoplado à branch `main`.

### Checklist de Produção
1. **Configuração de URL no Supabase**:
   - Em **Authentication → URL Configuration**:
     - Configurar **Site URL** para `https://seu-dominio.vercel.app`.
     - Adicionar em **Redirect URLs**: `https://seu-dominio.vercel.app/auth/confirmar`.
2. **Variáveis de Ambiente na Vercel**:
   - Garantir que `NEXT_PUBLIC_APP_URL` esteja definida com o domínio final de produção (`https://seu-dominio.vercel.app`).
3. **Regeneração de Tipos TypeScript**:
   Após qualquer alteração no banco de dados, execute:
   ```bash
   supabase gen types typescript --project-id <ref> --schema public > src/lib/supabase/database.types.ts
   ```
   *(Lembre-se de reaplicar os aliases de tipo de domínio definidos no final de `database.types.ts`)*.

