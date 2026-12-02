# Reconciliação TASY x LDAP

Tags: `tasy`, `ldap`, `cd_perfil`, `reconciliacao`, `auditoria`
Atualizado em: `2026-12-02T00:00:00-03:00`
Chamado de Referência: `GLPI-2026-8841`
Ambiente: `PRODUÇÃO (3001) / HOMOLOGAÇÃO (3006)`

## 1. Objetivo Operacional

Garantir que os grupos de acesso gerenciados no Active Directory / LDAP reflitam com exatidão os perfis ativos do usuário no ERP Hospitalar **Oracle TASY**, utilizando o atributo `Notes` (info) do LDAP como manifesto estruturado de referência.

## 2. Padrão Oficial das Notes LDAP

O bot atual processa e valida o seguinte padrão nas Notes do usuário no LDAP:

```text
CD_PERFIL=1918,1941,1963
PERFIS=Enfermeiros, PA - Enfermeiros
```

### Regras de Interpretação

- **`CD_PERFIL` (Fonte Principal de Autorização)**: Lista separada por vírgulas contendo os códigos numéricos exatos dos perfis no TASY. A comparação é sempre exata por código (`1918`, `1941`, `1963`), nunca por aproximação textual.
- **`PERFIS` (Exibição e Conferência Humana)**: Rótulos descritivos correspondentes aos códigos para facilitar auditoria em chamados GLPI e relatórios de conformidade.
- **Usuários Inativos (Bloqueio Imediato)**: Caso o usuário esteja inativo no TASY (`IE_SITUACAO <> 'A'`) **ou** desabilitado no LDAP, o bot atual remove todos os grupos gerenciados e não concede novos grupos.
- **Preservação de Grupos Não Gerenciados**: Grupos corporativos fora do escopo do TASY (ex.: `VPN-Corporativa`, `Impressoras-Ala-Sul`, `O365-Licenca-E3`) são integralmente preservados durante a reconciliação.

## 3. Tabela de Mapeamento de Perfis Críticos

| Código (`CD_PERFIL`) | Nome do Perfil no TASY | Grupo Gerenciado LDAP | Criticidade |
|---|---|---|---|
| `1918` | Enfermeiros | `GRP_CONECTA_ENFERMAGEM` | Alta |
| `1941` | PA - Enfermeiros | `GRP_CONECTA_PA_ENF` | Alta |
| `1963` | Prescrição Assistencial | `GRP_CONECTA_PRESCRICAO` | Média |
| `2010` | Médico Plantonista | `GRP_CONECTA_MEDICO_PLANTAO` | Crítica |
| `2085` | Farmácia Clínica | `GRP_CONECTA_FARMACIA_CLIN` | Alta |
| `3102` | Faturamento TISS / SUS | `GRP_CONECTA_FATURAMENTO` | Média |

## 4. Procedimento de Execução e Rollback

- **Gatilho**: Evento de login no Conecta (`3001`/`3006`) ou ciclo periódico de auditoria do bot atual.
- **Evidência Registrada**: Antes de alterar membros no LDAP, o bot atual salva o snapshot anterior (`grupos_antes`, `grupos_depois`, `cd_perfil_tasy`, `cd_perfil_notes`) no chamado GLPI correspondente.
- **Rollback**: Reaplicação automática do snapshot `grupos_antes` via comando de reversão no bot atual informando o `requestId` da operação original.
