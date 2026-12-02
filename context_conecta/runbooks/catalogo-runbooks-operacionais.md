# Catálogo de Runbooks Homologados e Operações Suportadas

Tags: `runbook`, `operacoes`, `glpi`, `telegram`, `conecta`, `tasy`
Atualizado em: `2026-12-02T02:30:00-03:00`

## 1. Runbooks Suportados pelo Bot Atual

O painel pode solicitar a simulação ou execução (mediante aprovação) apenas dos runbooks abaixo, que já são implementados e mantidos pelo bot atual:

### `RB-LDAP-RECONCILE-01` — Reconciliação de Perfis TASY x LDAP
- **Alvo**: Usuários com divergência entre `CD_PERFIL` ativo no TASY e grupos gerenciados no LDAP.
- **Impacto**: Atualização imediata de associação aos grupos `GRP_CONECTA_*`. Não desconecta sessões ativas existentes até a renovação do token.
- **Rollback**: Restauração imediata da lista de grupos anterior a partir do snapshot gravado no GLPI (`rb-ldap-restore --snapshot-id`).

### `RB-CONECTA-POOL-02` — Reciclagem Controlada do Pool de Conexões TASY
- **Alvo**: Conecta Homologação (`3006`) ou Conecta Produção (`3001`).
- **Gatilho Comum**: Saturação de sessões inativas Oracle (`ORA-00020` / timeout de pool).
- **Impacto**: Drenagem graciosa de workers por 15 segundos; zero perda de transações em andamento.
- **Rollback**: Reversão dos limites de pool (`MAX_POOL_SIZE`) para a configuração baseline e reinício do worker primário.

### `RB-GLPI-SYNC-03` — Reprocessamento de Fila de Evidências GLPI / Telegram
- **Alvo**: Fila interna de notificações e anexos de auditoria do Bot Atual.
- **Impacto**: Baixo (apenas ressincronização de metadados e anexos de diagnóstico).
- **Rollback**: Limpeza de lote duplicado via `requestId` no integrador GLPI.

## 2. Limitações Conhecidas no MVP

- O painel **não** executa scripts arbitrários via shell;
- Operações não mapeadas na API do bot atual retornam status explícito `NOT_AVAILABLE` e são documentadas na fila de evolução da API;
- Alterações diretas de cadastro cadastral no Oracle TASY (`PESSOA_FISICA` / `USUARIO`) devem ser feitas exclusivamente dentro do próprio TASY.
