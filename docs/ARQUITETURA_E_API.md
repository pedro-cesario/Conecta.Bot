# Documentação Técnica da API e Governança — Conecta.Bot

## 1. Rotas Implementadas pelo Backend Fino

Todas as rotas do painel são de leitura local (`context_conecta/*.md` e preferências) ou proxy delegado para o Bot Atual (`CURRENT_BOT_URL`):

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/health` | Informa o estado do painel (`:8098`), SQLite local e conectividade com o Bot Atual |
| `GET` | `/api/status` | Visão consolidada de métricas, ambientes conhecidos e status de configuração zero-secret |
| `GET` | `/api/context` | Resumo do que o bot sabe, sistemas, regras, limitações e padrão Notes LDAP |
| `GET` | `/api/context/files` | Lista indexada de todos os arquivos `context_conecta/*.md` com checksum SHA-256 |
| `GET` | `/api/context/files/:id` | Conteúdo completo e metadados de um documento Markdown específico |
| `GET` | `/api/flows` | Lista os 3 fluxogramas obrigatórios com nós interativos e código Mermaid |
| `GET` | `/api/flows/:id` | Detalhe de um fluxograma específico (`incidente-ate-analise`, `correcao-com-aprovacao`, `reconciliacao-tasy-ldap`) |
| `GET` | `/api/services` | Saúde de Conecta 3001, Conecta 3006, Bot Atual e dependências reportadas |
| `GET` | `/api/audit` | Timeline de auditoria com `requestId`, ator, ambiente, origem e checksum |
| `GET` | `/api/incidents` | Lista de incidentes agrupados com chamado GLPI e parecer AGY |
| `GET` | `/api/incidents/:id` | Detalhe do incidente, logs de evidência e histórico de ocorrências |
| `POST` | `/api/incidents/:id/analyze` | Solicita reanálise AGY ao Bot Atual (`X-Conecta-Bot-Token`) |
| `POST` | `/api/incidents/:id/simulate` | Solicita simulação em Homologação (`3006`) ao Bot Atual |
| `GET` | `/api/approvals` | Lista de aprovações pendentes e concluídas com parecer, impacto e rollback |
| `POST` | `/api/approvals/:id/approve` | Encaminha aprovação humana ao Bot Atual com trava de idempotência |
| `POST` | `/api/approvals/:id/reject` | Encaminha recusa humana ao Bot Atual com registro no chamado GLPI |
| `POST` | `/api/actions/simulate` | Executa simulação (`dry-run`) de runbook homologado no Bot Atual |
| `POST` | `/api/actions/execute` | Encaminha execução de runbook aprovado ao Bot Atual |

## 2. Tratamento de Endpoints Pendentes (`NOT_AVAILABLE`)

Quando uma operação ou runbook ainda não possuir endpoint disponível no Bot Atual:
- O cliente HTTP retorna `availability: "NOT_AVAILABLE"`;
- O painel exibe claramente a limitação na interface e no recibo de operação;
- A tentativa é registrada na trilha de auditoria sem criar nenhuma execução paralela local.
