# Conecta.Bot — especificação para construção no AI Studio

Versão: 1.1 — 02/12/2026

## 1. Posicionamento do projeto

Este projeto será principalmente a **parte visual e de controle do serviço atual do Conecta.Bot**.

O bot atual continua sendo a fonte de verdade e continua responsável por receber eventos, agrupar incidentes, chamar o AGY, abrir e atualizar chamados no GLPI, enviar Telegram, executar runbooks, consultar TASY/LDAP e registrar evidências.

O novo projeto cria uma interface melhor para visualizar, entender e operar tudo isso. No MVP, não duplicar essas integrações nem criar uma segunda implementação das regras.

Criar o repositório em:

```text
/home/matrix/Conecta.Bot
```

Depois de validado, publicar no GitHub e baixar para o servidor do Conecta.

## 2. Resultado esperado

Criar um repositório `conecta-bot` com:

- frontend web operacional;
- backend fino para contexto, status, proxy e preferências da interface;
- fluxogramas navegáveis;
- visualização do que o bot conhece;
- consulta de incidentes, análises, chamados, aprovações e auditoria;
- acionamento das APIs já existentes do bot atual;
- um container Docker simples;
- documentação em Markdown;
- nenhuma senha ou token versionado.

O serviço deve rodar inicialmente em paralelo ao bot atual, na porta `8098`, sem substituir o serviço existente no primeiro deploy.

## 3. Responsabilidades

### O novo painel deve

- ler `context_conecta/*.md` em modo somente leitura;
- indexar documentos, títulos, tags, datas e checksums;
- mostrar serviços, ambientes, fluxos, incidentes e aprovações;
- consultar o bot atual por API;
- encaminhar comandos já suportados pelo bot atual;
- mostrar a diferença entre simulação, aprovação, execução e resultado;
- exibir os logs e as evidências devolvidos pelo bot atual;
- guardar somente preferências e cache local da interface.

### O novo painel não deve fazer no MVP

- conectar diretamente ao Oracle TASY;
- autenticar diretamente no LDAP;
- chamar GLPI diretamente;
- chamar Telegram diretamente;
- chamar AGY diretamente;
- executar shell ou runbook por conta própria;
- manter uma segunda fila de incidentes;
- manter uma segunda regra de acesso;
- manter uma segunda fonte de verdade para aprovações;
- copiar a lógica existente para dentro do painel.

Quando uma API do bot atual ainda não existir, exibir `NOT_AVAILABLE`, documentar a pendência e criar apenas um adaptador de simulação.

## 4. Ambientes conhecidos

| Recurso | Endereço/porta |
|---|---|
| Conecta produção | `http://192.168.4.20:3001` |
| Conecta homologação | `http://192.168.4.20:3006` |
| Bot atual | URL configurável em `CURRENT_BOT_URL` |
| Novo painel | `http://192.168.4.20:8098` |
| Contexto local | `/home/matrix/context_conecta` |
| Contexto produção | `/opt/Conecta_Heal_1.1/context_conecta` |
| Contexto homologação | `/opt/HML_Conecta_Heal_1.1/context_conecta` |

## 5. Arquitetura

```mermaid
flowchart LR
  U[Usuário] --> F[Frontend Conecta.Bot]
  F --> P[Backend fino do painel]
  P -->|consulta e comandos| B[Bot atual / API existente]
  B --> G[GLPI]
  B --> T[Telegram]
  B --> A[AGY]
  B --> O[TASY]
  B --> L[LDAP]
  P --> C[context_conecta/*.md]
  P --> D[(SQLite local: cache e preferências)]
```

O painel deve ser uma camada de visualização e controle. A execução real sempre deve aparecer como originada no bot atual.

### 5.1 Container

- nome: `conecta-bot`;
- Node.js 24 Alpine;
- processo: `node backend/server.js`;
- porta configurável, padrão `8098`;
- frontend compilado e servido pelo backend;
- contexto montado em modo somente leitura;
- SQLite somente para dados locais do painel;
- timezone `America/Sao_Paulo`;
- `restart: unless-stopped`;
- healthcheck em `GET /health`;
- sem banco ou serviço auxiliar exposto externamente.

### 5.2 Estrutura sugerida

```text
conecta-bot/
├── backend/
│   ├── server.js
│   ├── config/env.js
│   ├── db/database.js
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   │   ├── contextService.js
│   │   ├── currentBotClient.js
│   │   ├── flowService.js
│   │   ├── incidentViewService.js
│   │   └── auditViewService.js
│   └── repositories/
├── frontend/
│   ├── src/pages/
│   ├── src/components/
│   └── src/services/api.js
├── context_conecta/README.md
├── data/.gitkeep
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── .gitignore
├── README.md
└── docs/
```

## 6. Interface

Usar o padrão visual do Conecta: cards, alertas, cores por estado, tabelas objetivas e layout responsivo.

Criar as páginas:

1. **Visão geral** — saúde dos serviços, incidentes abertos, aprovações pendentes e última atividade.
2. **O que o bot sabe** — documentos, sistemas, regras, fluxos e limitações.
3. **Fluxos** — diagramas navegáveis em Mermaid ou React Flow.
4. **Incidentes** — agrupamento, análise AGY, chamado GLPI e histórico.
5. **Aprovações** — parecer, evidências, ambiente, impacto, rollback e ações disponíveis.
6. **Auditoria** — timeline de eventos, ator, ambiente e resultado.
7. **Serviços** — Conecta 3001, Conecta 3006, bot atual e dependências informadas pelo bot.
8. **Configuração** — somente status de configuração; nunca mostrar valores secretos.

### 6.1 Tela “O que o bot sabe”

Exibir arquivos Markdown, título, resumo, tags, data, checksum, sistemas conhecidos, operações suportadas, regras de aprovação, fluxos, últimas alterações e pendências.

Índice de contexto:

```json
{
  "id": "reconciliacao-tasy-ldap",
  "path": "ajustes/2026-12-02-reconciliacao-tasy-ldap.md",
  "title": "Reconciliação TASY x LDAP",
  "updatedAt": "2026-12-02T00:00:00-03:00",
  "checksum": "sha256",
  "tags": ["tasy", "ldap", "cd_perfil"]
}
```

## 7. Fluxogramas obrigatórios

### 7.1 Incidente até análise

```mermaid
flowchart TD
  A[Evento do Conecta] --> B{Incidente repetido?}
  B -->|Sim| C[Agrupar e atualizar contador]
  B -->|Não| D[Bot atual abre chamado GLPI]
  D --> E[Bot atual solicita análise AGY]
  E --> F[Bot atual registra parecer]
  F --> G[Painel exibe resultado]
  C --> G
```

### 7.2 Correção com aprovação

```mermaid
flowchart TD
  A[Chamado + analisar IA] --> B[Investigar causa]
  B --> C[Simular em homologação]
  C --> D[Registrar evidência]
  D --> E[Aprovação humana]
  E -->|Recusada| F[Registrar recusa]
  E -->|Aprovada| G[Executar em homologação]
  G --> H[Validar homologação]
  H --> I[Aprovar produção]
  I --> J[Executar produção]
  J --> K[Registrar solução e fechar]
```

### 7.3 Reconciliação TASY x LDAP

```mermaid
flowchart TD
  A[Login ou auditoria] --> B[Ler CD_PERFIL das Notes]
  B --> C[Consultar perfis ativos no TASY]
  C --> D{Usuário TASY e LDAP ativos?}
  D -->|Não| E[Remover grupos gerenciados]
  D -->|Sim| F[Comparar códigos exatos]
  F --> G[Adicionar grupos autorizados]
  F --> H[Remover grupos não autorizados]
  G --> I[Bot atual registra auditoria]
  H --> I
```

## 8. Contexto e documentação

O backend deve ler somente os arquivos Markdown dentro de `CONTEXT_ROOT`. Não expor tokens, senhas, `.env`, dumps ou logs sensíveis.

Sempre que o bot atual executar uma alteração, a interface deve exibir o Markdown correspondente, o chamado GLPI, a aprovação, o ambiente, o resultado e o rollback.

O painel não deve editar diretamente o contexto no MVP. A atualização ocorre por commit ou pelo fluxo documentado do bot atual.

## 9. Padrão das Notes LDAP conhecido pelo painel

O painel deve entender e exibir este padrão, que é processado pelo bot atual:

```text
CD_PERFIL=1918,1941,1963
PERFIS=Enfermeiros, PA - Enfermeiros
```

`CD_PERFIL` é a fonte principal de autorização, com comparação exata. `PERFIS` é usado para exibição e conferência. Usuário inativo no TASY ou LDAP não recebe grupo. Grupos não gerenciados são preservados.

## 10. API do painel

As rotas são de leitura ou proxy. Qualquer alteração de estado deve ser delegada ao bot atual.

```text
GET  /health
GET  /api/status
GET  /api/context
GET  /api/context/files
GET  /api/context/files/:id
GET  /api/flows
GET  /api/flows/:id
GET  /api/services
GET  /api/audit
GET  /api/incidents
GET  /api/incidents/:id
POST /api/incidents/:id/analyze
POST /api/incidents/:id/simulate
GET  /api/approvals
POST /api/approvals/:id/approve
POST /api/approvals/:id/reject
POST /api/actions/simulate
POST /api/actions/execute
```

Implementar também um cliente HTTP para o bot atual com timeout, retry somente para leitura, `requestId`, idempotência e retorno `NOT_AVAILABLE` quando o endpoint não existir.

As rotas mutáveis devem encaminhar a solicitação ao bot atual e aceitar um header simples configurável, como `X-Conecta-Bot-Token`. Não criar OAuth, service mesh ou outra camada complexa no MVP.

## 11. Dados locais do painel

Usar SQLite em `/app/data/conecta-bot.db` somente para:

- `bot_refs`: identificador de incidente, chamado ou ação no bot atual;
- `ui_preferences`: preferências da interface;
- `context_files`: caminho, checksum, tags e data;
- `service_registry`: serviço, ambiente, URL, última saúde e versão;
- `audit_view_cache`: resumo de leitura com origem e checksum.

Incidentes, análises, aprovações, chamados e ações continuam no bot atual. Não criar uma segunda fonte de verdade.

## 12. Execução e aprovação

O painel não executa comandos arbitrários nem runbooks diretamente.

O botão “Executar” deve mostrar ação, ambiente, chamado, runbook, impacto e rollback; indicar simulação/produção; enviar a solicitação ao bot atual; e atualizar a tela somente após receber o resultado.

A execução de produção continua exigindo a aprovação registrada pelo bot atual. Repetir um callback não pode executar duas vezes.

## 13. Variáveis de ambiente do painel

Criar `.env.example` sem valores reais:

```env
NODE_ENV=production
BOT_PORT=8098
CONTEXT_ROOT=/app/context_conecta
SQLITE_PATH=/app/data/conecta-bot.db
BOT_INTERNAL_TOKEN=

CURRENT_BOT_URL=http://host.docker.internal:8099
CURRENT_BOT_API_TOKEN=
CURRENT_BOT_TIMEOUT_MS=20000

CONNECTA_PROD_URL=http://host.docker.internal:3001
CONNECTA_HML_URL=http://host.docker.internal:3006
```

Não colocar no painel credenciais de AGY, GLPI, Telegram, LDAP ou TASY. Elas permanecem no bot atual.

## 14. Docker Compose inicial

Não substituir os containers atuais no primeiro deploy:

```yaml
services:
  conecta-bot:
    build: .
    container_name: conecta-bot
    restart: unless-stopped
    env_file:
      - .env
    ports:
      - "8098:8098"
    volumes:
      - ./data:/app/data
      - ./context_conecta:/app/context_conecta:ro
    extra_hosts:
      - "host.docker.internal:host-gateway"
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:8098/health"]
      interval: 30s
      timeout: 10s
      retries: 3
```

## 15. Implantação

### Construção no AI Studio

- criar o repositório completo;
- criar `.env.example`;
- criar Dockerfile e Compose;
- implementar frontend e backend fino;
- executar testes e build;
- gerar README com instalação, testes, deploy e rollback;
- publicar no GitHub.

### Subida paralela

```bash
cd /home/matrix/Conecta.Bot
cp .env.example .env
# preencher somente URLs e o token interno do bot atual
docker compose up -d --build
curl http://127.0.0.1:8098/health
```

### Validação

1. validar o painel sem alterar o bot atual;
2. conectar o painel ao ambiente 3006;
3. conferir contexto, fluxos, incidentes, chamados e aprovações;
4. testar simulação;
5. validar que qualquer comando chega ao bot atual;
6. somente depois apontar a operação visual de produção para o painel.

Manter o bot atual disponível para rollback. Não desligá-lo na primeira publicação.

## 16. Critérios de aceite

- `docker compose up -d --build` funciona em instalação limpa;
- `/health` informa o estado do painel e do bot atual;
- a interface mostra contexto e fluxogramas;
- nenhum segredo aparece na interface ou no Git;
- incidentes, análises, chamados, aprovações e execuções são exibidos a partir da fonte atual;
- comandos mutáveis são encaminhados ao bot atual;
- simulação não altera produção;
- não existem conexões próprias do painel com TASY, LDAP, GLPI, Telegram ou AGY;
- cada comando possui `requestId`, origem e resultado;
- README explica instalação, configuração, testes, deploy e rollback.

## 17. Instrução final para o AI Studio

Construa primeiro um painel visual simples, legível e funcional. Não replique o bot atual. Use o bot atual como backend de negócio e fonte de verdade. Quando uma função ainda não tiver API disponível, mostre a limitação claramente em vez de inventar uma implementação paralela.
