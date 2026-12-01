# Desenvolvimento e evolução com Codex

## Arquitetura atual

| Parte | Local | Responsabilidade |
| --- | --- | --- |
| Interface | `public/` | HTML, CSS e JavaScript, sem build obrigatório |
| Servidor | `server.js` | HTTP local, arquivos estáticos e API JSON |
| Banco | `src/database.js` | Esquema SQLite e instalação vazia |
| Regras financeiras | `src/finance.js`, `src/repository.js`, `src/portfolio.js` | Orçamento, pagamentos, pessoas, investimentos e projeção |
| Importação | `src/statement-import.js`, `src/statement-ocr.js`, `public/statement-parser.js` | Revisão/registro, OCR opcional e interpretação de texto |
| Inicialização | `scripts/start.mjs` e iniciadores | Verificação do Node, porta, servidor e abertura do navegador |
| Testes | `test/` | Dados fictícios e bancos temporários |

Não há serviços externos obrigatórios, conta de nuvem ou gerenciador de banco. `node:sqlite` é parte do runtime. O programa escuta somente em `127.0.0.1`. Requisições HTTP com outra origem declarada são recusadas, mas isso não substitui autenticação e isolamento de usuários.

Use `npm run dev` para reiniciar o servidor ao editar código e `npm test` para validar. A UI é carregada diretamente; recarregue a página após mudanças. Testes devem usar `FINANCE_DB_PATH` em diretório temporário e nunca o banco de uso.

## Preservar as regras existentes

- Uma compra de cartão é gasto; pagar a fatura apenas reduz o saldo pendente no controle de pagamentos.
- “Na fatura” é confirmação da cobrança, não pagamento ao banco.
- Reembolsos devem ser vinculados quando compensam uma compra; evite duplicar entradas.
- Trocas de cartão têm vigência por mês, preservando o passado.
- Fechamentos guardam o histórico. Alterações em meses protegidos exigem reabertura explícita.
- Aporte futuro é planejamento; movimento de caixinha é realizado.
- Saldo de caixinha e posição de investimento não devem representar o mesmo dinheiro duas vezes.

## Usar Codex para melhorar a versão local

Abra apenas esta distribuição em um projeto separado, sem seu banco real. Peça uma mudança concreta e valide com dados fictícios antes de usar seus dados. Exemplo de pedido:

> Leia o README e os guias deste repositório. Quero melhorar o cadastro de cartões. Preserve o histórico mensal, os pagamentos parciais e a separação entre cobrança e pagamento da fatura. Use um banco temporário vazio nos testes. Não abra, copie ou envie dados reais, arquivos de configuração privados ou backups. Mostre o que mudou e os testes executados.

## Transformar em aplicativo instalável para Windows/Mac

É uma evolução futura, não um recurso já entregue. Um caminho é empacotar a interface e o processo local com uma solução desktop, como Electron ou Tauri, após avaliar suporte ao runtime e ao SQLite:

1. Escolher o empacotador e validar compatibilidade com `node:sqlite`; não pressupor que qualquer runtime embutido oferece o módulo.
2. Guardar o banco no diretório de dados do usuário, separado dos arquivos instalados.
3. Administrar o ciclo de vida do servidor: iniciar, aguardar saúde, abrir janela e encerrar sem perder gravações.
4. Definir migrações versionadas, backup antes de atualizar e recuperação em caso de falha.
5. Produzir instaladores, assinar e testar em máquinas limpas nos dois sistemas.

Pedido inicial para Codex:

> Analise como empacotar este app local para Windows e macOS. Apresente as alternativas e uma prova de conceito com banco fictício. Preserve os dados fora da pasta de instalação, valide o SQLite do runtime escolhido e teste atualização/recuperação. Não publique instaladores nem altere configurações de segurança do sistema sem eu solicitar.

## Transformar em produto multiusuário

Publicar o código não transforma esta instalação local em um serviço para vários usuários. Antes de hospedar na internet, será necessário desenhar e implementar:

- Autenticação, autorização e isolamento dos dados por usuário/família.
- Sessões, proteção das operações, recuperação de acesso e exclusão/exportação dos dados.
- Armazenamento de produção, concorrência, migrações, backups e testes de restauração.
- Tratamento de valores monetários com precisão, auditoria das alterações e idempotência de operações.
- HTTPS, gestão de segredos, monitoramento sem registrar dados sensíveis e política de atualização.
- Regras de privacidade, consentimento e responsabilidades do produto.

Comece com um escopo pequeno e testes de isolamento. Não habilite exposição de rede desta versão como atalho. Integrações bancárias, sincronização e cotações são projetos adicionais, com requisitos próprios.
