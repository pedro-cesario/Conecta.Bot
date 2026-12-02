# Base de Conhecimento Operacional — Conecta.Bot

Tags: `arquitetura`, `contexto`, `governanca`, `readonly`
Atualizado em: `2026-12-02T00:00:00-03:00`

## Visão Geral do Contexto

Este diretório (`context_conecta/`) armazena a base de conhecimento operacional lida pelo **Conecta.Bot** em modo estritamente **somente leitura** (`:ro`).

O objetivo desta base é documentar o que o bot atual conhece, quais sistemas estão integrados, quais regras de negócio governam a reconciliação e abertura de chamados, e quais runbooks estão homologados para execução assistida.

## Regras de Segurança do Contexto

1. **Somente Arquivos Markdown (`*.md`)**: O indexador do painel ignora qualquer extensão diferente de `.md` e bloqueia travessia de diretório (*path traversal*).
2. **Zero Segredos**: Nenhum arquivo deste diretório pode conter senhas, tokens de API, strings de conexão Oracle TASY, chaves privadas ou dumps sensíveis.
3. **Integridade Auditável**: Cada documento é indexado com seu hash `SHA-256`. Sempre que o bot atual executa uma mudança associada a um chamado GLPI, o checksum do documento de referência é vinculado à evidência.
4. **Atualização por Fluxo Oficial**: O painel visual não edita diretamente os arquivos Markdown no MVP. Qualquer alteração de regra ocorre via commit no repositório de contexto ou pelo fluxo documentado do bot atual.
