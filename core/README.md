# Núcleo operacional incorporado

Este diretório contém o núcleo atual do Conecta.Bot, incorporado ao mesmo container do painel `:8098`.

Ele preserva as integrações já existentes com GLPI, AGY, Telegram, n8n, TASY e LDAP. O processo é iniciado internamente em `127.0.0.1:8099`; a porta não é publicada pelo container. A interface visual e o chat legado são publicados pelo painel em `:8098`, sendo o chat acessível em `/atendimento/`.

Credenciais não pertencem a este diretório nem ao Git. Em produção elas são mantidas no arquivo de ambiente protegido do serviço.
