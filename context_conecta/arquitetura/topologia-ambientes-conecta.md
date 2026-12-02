# Topologia de Ambientes e Integrações Conecta

Tags: `ambientes`, `servicos`, `topologia`, `rede`, `docker`
Atualizado em: `2026-12-02T03:00:00-03:00`

## 1. Mapa de Endereços e Portas

| Recurso | Endereço / Porta Oficial | Papel na Arquitetura |
|---|---|---|
| **Conecta Produção** | `http://192.168.4.20:3001` | Instância produtiva principal do portal Conecta Heal |
| **Conecta Homologação** | `http://192.168.4.20:3006` | Ambiente obrigatório de validação e simulação pré-produção |
| **Bot Atual (Core Engine)** | `CURRENT_BOT_URL` (`:8099`) | Fonte única de verdade: eventos, AGY, GLPI, Telegram, TASY, LDAP |
| **Novo Painel Conecta.Bot** | `http://192.168.4.20:8098` | Camada visual, leitura de contexto e proxy de controle operacional |

## 2. Diretórios de Contexto por Ambiente

- **Contexto Local (Desenvolvimento / Matrix)**: `/home/matrix/context_conecta`
- **Contexto Produção**: `/opt/Conecta_Heal_1.1/context_conecta`
- **Contexto Homologação**: `/opt/HML_Conecta_Heal_1.1/context_conecta`
- **Montagem no Container (`conecta-bot`)**: `/app/context_conecta:ro`

## 3. Dependências Gerenciadas pelo Bot Atual

O painel monitora indiretamente a saúde das dependências abaixo através do relatório devolvido pelo endpoint de status do Bot Atual:

1. **GLPI Service Desk**: Abertura automática de incidentes, vínculo de pareceres e registro de snapshots de auditoria.
2. **AGY (Motor de Análise IA)**: Diagnóstico de causa raiz, correlação de logs e sugestão de runbook com score de confiança.
3. **Oracle TASY**: Consulta somente leitura de situação cadastral e perfis ativos (`CD_PERFIL`).
4. **Active Directory / LDAP**: Leitura do atributo `Notes` e atualização de grupos gerenciados `GRP_CONECTA_*`.
5. **Telegram Ops Channel**: Disparo de alertas críticos e callbacks de aprovação auditados.
