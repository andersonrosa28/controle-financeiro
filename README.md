# Meu Caixa

Controle financeiro pessoal que roda no seu computador, no navegador. Organize gastos, entradas, cartões, valores a receber, investimentos e metas sem conectar sua conta bancária.

**Cada pessoa tem sua própria instalação e seu próprio banco.** Esta distribuição começa zerada: não inclui pessoas, salários, compras, saldos ou documentos do autor. Apenas categorias genéricas e uma meta editável de R$ 1 milhão, com aporte e rendimento inicialmente zerados.

## Começar

1. Baixe o projeto pelo [repositório no GitHub](https://github.com/andersonrosa28/controle-financeiro) em **Code → Download ZIP**, ou clone o repositório.
2. Extraia o ZIP inteiro para uma pasta fixa, por exemplo `Projetos/meu-caixa`. Não execute de dentro do ZIP. Prefira uma pasta local fora de iCloud/OneDrive.
3. Instale uma versão **LTS do Node.js, 24 ou superior**, pelo [site oficial](https://nodejs.org/en/download). SQLite já vem no Node; não precisa instalar outro banco, Java, Docker ou ferramentas de compilação. Não há pacotes npm de terceiros obrigatórios.
4. Inicie conforme seu sistema:

| Sistema | Iniciador |
| --- | --- |
| macOS | Dois cliques em **Iniciar Meu Caixa.command** |
| Windows | Dois cliques em **Iniciar Meu Caixa.cmd** |
| Qualquer sistema com Node compatível | Abra o terminal na pasta e execute `npm start` |

O iniciador abre **http://127.0.0.1:4173**. Mantenha o terminal aberto enquanto usar o aplicativo. Para parar, use **Configurações → Encerrar agora** ou `Ctrl+C`. Fechar apenas a aba não encerra o servidor.

No Mac, se o arquivo não puder ser executado, abra um terminal na pasta e rode:

```sh
chmod +x "Iniciar Meu Caixa.command"
```

Ou use `npm start`. No Windows, se o PowerShell bloquear `npm.ps1`, use `npm.cmd start` ou o iniciador `.cmd`; não é necessário mudar a política de segurança do sistema.

## Primeiro uso

1. Confira o **mês** no topo.
2. Em **Configurações**, informe salário bruto, salário líquido e meta de economia do mês. O líquido é usado no orçamento; não cadastre novamente o mesmo salário como entrada.
3. Escolha ou digite a forma de pagamento padrão. Em um gasto, você também pode digitar o nome do seu cartão. Use sempre a mesma grafia para agrupar a mesma fatura.
4. Em **Novo lançamento**, registre os gastos e entradas. Em **Pessoas**, cadastre quem deve devolver valores.
5. Em **Investimentos**, cadastre suas caixinhas e posições; em **Meta R$ 1 mi → Ajustar projeção**, defina seu próprio alvo, aporte e taxa estimada.

Não existe login nesta versão. Quem tiver acesso à aplicação aberta ou ao arquivo do banco pode consultar os dados. O botão de ocultar valores apenas esconde números na tela.

## O que você pode acompanhar

- Orçamento do mês, gastos próprios e reembolsos vinculados, com explicações nos ícones `?`.
- Gastos avulsos, fixos e parcelados, filtros e combinações salvas.
- Controle de pagamentos lado a lado por mês: pagamento integral/parcial, total pago e restante, fechamento de fatura por cartão.
- Pessoas, parcelas a receber e histórico de recebimentos.
- Caixinhas, entradas/saídas, renda fixa, ações e FIIs com valores informados manualmente.
- Projeção patrimonial em gráfico e tabela, com aportes futuros.
- Backups locais e fechamento de mês.

## Guias

- [Tutorial de uso, com exemplos fictícios](docs/GUIA-DE-USO.md)
- [Instalação, erros comuns, backup e restauração](docs/INSTALACAO-E-BACKUP.md)
- [Como publicar esta distribuição no GitHub](docs/PUBLICAR-NO-GITHUB.md)
- [Arquitetura e evolução com Codex](docs/DESENVOLVIMENTO.md)
- [Escopo da limpeza e validações](docs/VALIDACAO.md)

## Onde ficam os dados

O banco é **SQLite**, em `data/finance.db`, criado na primeira execução. Não é H2. Backups ficam em `data/backups/`. Nenhuma conta bancária, serviço de nuvem, chave de API ou arquivo `.env` é necessário. A aplicação não sincroniza dados entre computadores.

O código deve ser compartilhado; a pasta `data` e os backups **não**. O `.gitignore` bloqueia esses arquivos no fluxo normal do Git. Para restaurar ou trocar de versão, siga o guia de backup antes de mover arquivos.

## Importar gastos

A importação por **texto** funciona sem dependências adicionais. Cole um gasto por linha, revise os valores, categorias e parcelas e confirme a importação.

A opção **Imagem** usa Tesseract local, opcional. É necessário instalá-lo separadamente, com o idioma `eng`, e disponibilizar o executável no `PATH` ou em `TESSERACT_PATH`. Isso vale também para Windows (`tesseract.exe`). Sem ele, use Texto. A qualidade do reconhecimento varia; os gastos só são salvos após revisão. Veja o [projeto Tesseract](https://github.com/tesseract-ocr/tesseract) para informações do componente.

## Comandos de desenvolvimento

```sh
npm start
npm test
npm run check:public
```

`npm test` usa bases temporárias com exemplos fictícios. `check:public` verifica a distribuição limpa; reprova se houver `data`, backups, imagens, planilhas ou arquivos fora da lista permitida. Após usar o app, faça essa revisão em um checkout limpo, sem copiar seus dados.

Variáveis opcionais, configuradas no terminal (não requerem `.env`):

| Variável | Uso |
| --- | --- |
| `PORT` | Porta local; padrão `4173` |
| `FINANCE_DB_PATH` | Caminho alternativo do SQLite, principalmente para testes |
| `TESSERACT_PATH` | Caminho do executável OCR opcional |

Exemplo de outra porta no Mac: `PORT=4174 npm start`. No PowerShell: `$env:PORT='4174'` e depois `npm.cmd start`. O servidor continua limitado a `127.0.0.1`.

## Limites desta versão

É uma aplicação local de uso individual, sem autenticação, criptografia própria do banco, integração bancária, cotações automáticas ou sincronização. Projeções usam os valores informados por você e não garantem rendimentos. Para uso como produto multiusuário ou na internet, há trabalho adicional descrito no guia de desenvolvimento. GitHub Pages sozinho não executa o servidor Node/SQLite.

A validação local e a situação dos testes em cada sistema estão em [VALIDACAO.md](docs/VALIDACAO.md). O repositório inclui uma rotina de GitHub Actions para executar testes em Mac, Windows e Linux após a publicação.

## Licença

Ainda não foi definida uma licença de código aberto. Não há arquivo de licença concedendo permissões adicionais de redistribuição nesta versão.
