# Migração do núcleo operacional para o Conecta.Bot :8098

Data: 02/12/2026

## Objetivo

Concentrar o painel operacional e o núcleo do bot no serviço `conecta-bot`, publicado na porta `8098`, preservando as integrações existentes com GLPI, AGY, Telegram, n8n, TASY e LDAP.

## Arquitetura aplicada

- Painel operacional: `http://192.168.4.20:8098/`.
- Atendimento/chat: `http://192.168.4.20:8098/atendimento/`.
- Núcleo operacional: processo interno em `127.0.0.1:8099`, sem publicação externa da porta.
- O container `conecta-bot` mantém o processo supervisor: se painel ou núcleo encerrar, o container é reiniciado.
- O contexto montado pelo novo serviço é o diretório oficial de produção `/opt/Conecta_Heal_1.1/context_conecta`, em modo somente leitura.
- A ponte `conecta-heal-telegram-ticket-bridge.service` foi direcionada para `http://127.0.0.1:8098`.

## Integrações preservadas

O núcleo incorporado preserva as variáveis seguras já usadas pelo serviço anterior para:

- GLPI: abertura, acompanhamento, solução e fechamento de chamados;
- AGY: análise técnica e pareceres;
- Telegram: solicitações de aprovação, callbacks e mensagens de andamento;
- n8n: webhooks operacionais, inclusive abertura de chamado;
- TASY/LDAP: auditorias e integrações já existentes no fluxo do bot.

Nenhum token foi incluído no repositório ou nos documentos Markdown.

## Validações realizadas

- Build TypeScript e bundle web concluídos;
- `GET /health` no `8098` retorna `LIVE_CURRENT_BOT`;
- processos de painel e núcleo em execução no mesmo container;
- atendimento e APIs de chat respondendo pelo `8098`;
- núcleo conectado à rede interna do Conecta e respondendo a `GET /api/ping` do `3001`;
- ponte Telegram ativa após apontamento para o `8098`.

## Integração real do painel

O painel não utiliza dados demonstrativos. Ele consulta o Conecta de produção por uma API interna e separa corretamente os dois conceitos:

- **incidentes do monitoramento**: eventos agrupados pelo Conecta, com ou sem chamado;
- **chamados GLPI vinculados**: apenas eventos que efetivamente receberam número de chamado pelo fluxo do bot.

O resumo exibido traz total vinculado, em atendimento, pendentes e resolvidos. Incidentes sem chamado são identificados como `Sem chamado GLPI`, e não como um ticket.

Em 02/12/2026, a leitura validada retornou 12 chamados vinculados: 5 em atendimento, 0 pendentes e 7 resolvidos.

## Confirmação de abertura pelo Telegram

A confirmação enviada após a abertura de um chamado não repete mais `Solicitante: andre.bot`. A identidade técnica continua registrada internamente no chamado, mas não é exibida como mensagem redundante no grupo.

## LDAP: validação no login, sem reconciliação automática

Em produção (3001) e homologação (3006), a reconciliação automática TASY → LDAP foi desabilitada:

- `LDAP_RECONCILIATION_WRITE=false`;
- `LDAP_RECONCILIATION_SCHEDULER_ENABLED=false`.

No login, o Conecta autentica no LDAP e utiliza somente os grupos retornados pelo AD para decidir o acesso, preservando integralmente qualquer associação manual. O TASY continua sendo consultado para o contexto do usuário ativo e auditoria, mas nenhum perfil do TASY adiciona, remove ou bloqueia grupos LDAP. Assim, um usuário ativo que pertença a um grupo LDAP válido do Conecta mantém o acesso pelo padrão já estabelecido.

## Teste de envio Telegram

Em 02/12/2026, foi enviada uma notificação diagnóstica pelo caminho `8098 → núcleo interno → Telegram`.

- Resultado: entregue com sucesso;
- Identificador da mensagem Telegram: `861`;
- Conteúdo: teste de integração solicitado pelo responsável;
- Efeito operacional: nenhum chamado, aprovação, correção ou execução foi criada.

Na sequência, foi validado o callback real de abertura com o teste controlado. O chamado `2026120209` foi criado e encaminhado para investigação pelo fluxo `Telegram → GLPI → AGY`.

## Estado de transição e rollback

O serviço antigo `suporte-ia-chat`, publicado externamente na porta `8099`, foi desativado após a virada. O processo de núcleo que o novo `conecta-bot` executa internamente continua usando a porta local `8099`, sem publicação externa.

1. abrir chamado e analisar com IA;
2. registro do parecer e das evidências no GLPI;
3. solicitação, recebimento e processamento de aprovação via Telegram;
4. simulação/correção em homologação;
5. promoção validada para produção;
6. solução registrada e fechamento do chamado.

Se for necessário rollback, reativar o container legado e reverter `GLPI_IA_SUPPORT_URL` da ponte Telegram para `http://127.0.0.1:8099`, então reiniciar o serviço de ponte.
