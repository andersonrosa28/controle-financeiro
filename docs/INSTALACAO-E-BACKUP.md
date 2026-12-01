# Instalação, manutenção e backup

## Pré-requisitos

Use um sistema compatível com a versão escolhida do [Node.js oficial](https://nodejs.org/en/download), versão 24 ou superior, e um navegador atualizado. Não há instalação de banco separado ou dependências npm obrigatórias. A conexão à internet é necessária para baixar o projeto/Node; o uso normal é local.

Extraia todos os arquivos para uma pasta do seu usuário onde você possa gravar. No Mac, prefira `Projetos/meu-caixa` na pasta pessoal; no Windows, uma pasta equivalente. Não use uma pasta compartilhada entre usuários nem sincronize o banco aberto pelo iCloud/OneDrive.

## Iniciar pelo terminal

Abra o Terminal no Mac ou Prompt de Comando/PowerShell no Windows, entre na pasta que contém `package.json` e execute separadamente:

```sh
node --version
npm start
```

Se o PowerShell bloquear o script do npm, use `npm.cmd start`. Para evitar abrir o navegador automaticamente:

```sh
node scripts/start.mjs --no-open
```

## Problemas comuns

| Mensagem/situação | O que fazer |
| --- | --- |
| Node não encontrado / versão antiga | Instale Node 24+ pelo site oficial, feche e reabra o terminal. Confira `node --version`. |
| `node:sqlite` indisponível | Use uma instalação oficial compatível de Node 24+. O iniciador verifica esse recurso. |
| Porta já em uso | Feche a outra execução que você iniciou ou escolha outra porta conforme o README. O iniciador não encerra processos de terceiros. |
| Navegador não abriu | Abra o endereço exibido no terminal manualmente. |
| Load failed / falha de conexão | Verifique se o terminal continua aberto e se o servidor exibiu erro. Reabra o iniciador. Antes de repetir um salvamento, confira se o registro já existe. |
| Permissão negada no Mac | Prefira uma pasta local fora da Mesa/Documentos sincronizados. Se mantiver nessas pastas, confira a autorização do Terminal em Privacidade e Segurança → Arquivos e Pastas e reabra o Terminal. Não precisa executar como administrador. |
| Arquivo `.command` sem execução | Rode `chmod +x "Iniciar Meu Caixa.command"` na pasta ou use `npm start`. |
| Windows não encontra arquivos | Extraia o ZIP inteiro; mantenha `src`, `public`, `scripts` e `server.js` juntos. |
| OCR não encontrado | Use a aba Texto. OCR é opcional e exige Tesseract local. |
| Dados parecem diferentes | Confira o mês e o caminho da instalação. Duas pastas do app podem ter dois bancos distintos. |

Se o sistema bloquear um arquivo baixado, confira sua origem antes de autorizar sua abertura. Não desative a proteção do sistema de forma global.

## Fazer backup

1. No app, vá a **Configurações → Criar backup agora**.
2. O arquivo completo será criado em `data/backups/finance-backup-...db`.
3. Copie esse arquivo para um destino privado e seguro. Backups contêm seus dados financeiros, assim como o banco original.

O botão usa um snapshot SQLite consistente. Evite copiar somente `finance.db` enquanto o app está aberto: pode haver gravações pendentes nos arquivos `finance.db-wal` e `finance.db-shm`.

## Restaurar um backup

1. Encerre o app em Configurações e confira que o processo terminou no terminal. Feche outras execuções da mesma instalação.
2. Guarde uma cópia da **pasta `data` inteira** atual em local privado para permitir voltar atrás.
3. Renomeie a pasta `data` atual para um nome de recuperação fora da distribuição de código. Não misture um banco restaurado com arquivos WAL/SHM antigos.
4. Crie uma nova pasta `data` e copie nela o backup escolhido, renomeando-o para `finance.db`.
5. Inicie o app. Confira mês, pessoas, gastos e saldos antes de continuar.

Não substitua o banco com o servidor aberto. A versão pública não executa as rotinas antigas de importação pessoal; ela se destina a instalações novas, não a migrar automaticamente bancos de versões personalizadas.

## Atualizar a aplicação

Faça um backup primeiro. Encerre o servidor, baixe a nova versão e mantenha seus dados em local privado. Leia as instruções da versão antes de restaurar seu backup na nova pasta. Não extraia uma atualização por cima de uma instalação aberta.

## Compartilhar com outra pessoa

Compartilhe o link do repositório ou um ZIP limpo apenas com código e documentação. Nunca envie sua pasta de uso inteira após começar a cadastrar dados. A outra pessoa cria seu próprio banco ao iniciar; não precisa receber o seu arquivo `finance.db`.
