# Reconciliação automática TASY x grupos LDAP

Data: 02/12/2026
Ambientes: produção (`3001`) e homologação (`3006`)

## Objetivo

Substituir a regra fixa de liberação do grupo `API_CONECTA_ASSISTENCIAL_TEC_ENF` por uma reconciliação orientada pelo atributo **Notes** dos grupos LDAP. O atributo consultado no Active Directory é `info`.

Para cada grupo gerenciado pelo Conecta (`API_CONECTA_ASSISTENCIAL_*`), o bot interpreta os perfis TASY informados nas Notes, consulta os perfis ativos do usuário no TASY e calcula a associação esperada.

## Regras aplicadas

- A comparação dos perfis é normalizada sem acentos e com correspondência de nome, sem autorização por substring genérica.
- A variação linguística `Técnico de/ em Enfermagem`, singular/plural e os prefixos/sufixos de unidade do TASY são tratados como a mesma especialidade técnica.
- O usuário só é elegível se estiver ativo no TASY e ativo no LDAP.
- Grupos gerenciados que o usuário não deve mais possuir são removidos pela conta delegada `conecta.bot`.
- Grupos não gerenciados são preservados.
- Notes vazia ou sem perfil identificável não autoriza inclusão nem remoção automática daquele grupo.
- A reconciliação ocorre no login e em auditoria periódica de 15 minutos.

## Ambientes

- Produção (`3001`): escrita habilitada; alterações de associação usam `conecta.bot`.
- Homologação (`3006`): mesma regra e auditoria em modo simulação, sem escrita no AD compartilhado.

## Validação e recuperação da ocorrência

Durante o primeiro ciclo foi identificada uma divergência entre a Note do grupo técnico (`Técnico em Enfermagem`) e as nomenclaturas reais do TASY (`Técnicos de Enfermagem`, com variações de unidade). A reconciliação foi pausada, a equivalência foi incorporada e as contas elegíveis foram reprocessadas.

Resultado da recuperação:

- 143 contas ativas no TASY identificadas com perfil técnico de enfermagem.
- 94 associações restauradas no grupo técnico.
- 49 contas não associadas por estarem inativas ou não encontradas no LDAP.
- O grupo técnico ficou com 94 membros e nenhum membro inativo.
- O usuário `paulo.veronesi` foi validado: perfil TASY `Enfermeiros`, grupo `API_CONECTA_ASSISTENCIAL_ENF` presente e `API_CONECTA_ASSISTENCIAL_TEC_ENF` ausente.

## Arquivos alterados

- `backend/services/ldapService.js`
- `backend/services/ldapProfileReconciliationService.js`
- `backend/controllers/authController.js`
- `backend/services/operationNotifier.js`
- `backend/server.js`
- `docker-compose.yml` (modo de escrita/simulação e montagem do backend em homologação)

## Operação e rollback

Backups dos arquivos anteriores foram criados em `/opt/backups/ldap-profile-reconcile-20261202-102439/` no servidor. Para rollback, restaurar os arquivos do backup, remover o serviço de reconciliação do `server.js` e recriar os containers pelos respectivos `docker-compose.yml`.

Qualquer ajuste futuro nas Notes deve ser validado primeiro em homologação. O bot deve registrar a regra interpretada, a decisão, a conta usada e o resultado no acompanhamento técnico/auditoria correspondente.

## Complemento — códigos `CD_PERFIL` e Terapias Coletivas

Os códigos informados foram validados nas bases TASY de produção e homologação. O código de suporte no Conecta foi implantado nos dois ambientes, com fallback para Notes legíveis quando a linha `CD_PERFIL` ainda não estiver presente.

Após a delegação, a conta `conecta.bot` editou o atributo `info` e gravou o padrão limpo nos sete grupos gerenciados. A renomeação `API_CONECTA_ASSISTENCIAL_TCOL` → `API_CONECTA_ASSISTENCIAL_TERAPIAS_COLETIVAS` foi concluída, e a configuração do perfil `tcol` em homologação foi atualizada para o novo grupo.

O conteúdo final de cada Notes é somente:

```text
CD_PERFIL=...
PERFIS=...
```

Para concluir, é necessário delegar à `conecta.bot` permissão de escrita no atributo `info` dos grupos gerenciados e permissão de renomeação no contêiner `OU=CONECTA_GROUP,OU=Grupos,DC=heal,DC=local`.
