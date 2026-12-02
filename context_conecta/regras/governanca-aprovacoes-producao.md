# Governança de Aprovação, Simulação e Rollback

Tags: `aprovacao`, `governanca`, `glpi`, `agy`, `rollback`, `producao`
Atualizado em: `2026-12-02T01:15:00-03:00`

## 1. Separação de Responsabilidades

O **painel Conecta.Bot (`:8098`)** atua exclusivamente como camada visual e de controle. Toda execução real de comandos, abertura de tickets no GLPI, notificações Telegram e consultas ao AGY ocorrem no **Bot Atual (`CURRENT_BOT_URL`)**.

## 2. Estágios Obrigatórios de Mudança

Nenhuma ação corretiva sugerida pela IA (AGY) pode ser aplicada diretamente em produção sem cumprir o pipeline abaixo:

1. **Investigação e Parecer AGY**: O bot atual coleta logs do incidente, agrupa repetições e anexa o parecer técnico ao chamado GLPI.
2. **Simulação em Homologação (`http://192.168.4.20:3006`)**: O operador aciona a simulação (`dry-run` / ambiente HML) e o bot atual registra a evidência de saída sem afetar o ambiente produtivo.
3. **Aprovação Humana Nível 1 (Homologação)**: Validação do resultado simulado por analista responsável.
4. **Execução e Validação em Homologação**: Confirmação de estabilidade do serviço em `3006`.
5. **Aprovação Humana Nível 2 (Produção `http://192.168.4.20:3001`)**: Exige chamado GLPI aberto, runbook catalogado, impacto descrito e comando de rollback testado.
6. **Idempotência de Callback**: O bot atual rejeita qualquer tentativa de repetir o mesmo callback ou `idempotencyKey`, garantindo que um clique duplo jamais execute o runbook duas vezes.

## 3. Critérios de Bloqueio Automático

- Chamado GLPI ausente ou encerrado;
- Ausência de plano de rollback explícito;
- Divergência de checksum SHA-256 entre o documento Markdown de contexto e a versão aprovada;
- Falha na validação prévia no ambiente de Homologação (`3006`).
