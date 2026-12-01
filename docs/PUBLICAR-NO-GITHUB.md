# Publicar no GitHub sem levar dados de uso

Esta pasta é a raiz da distribuição. Publique **seu conteúdo**, incluindo os arquivos ocultos `.gitignore`, `.gitattributes` e `.github`. Não publique a pasta do projeto pessoal que a contém.

## Repositório novo é o caminho mais simples

Uma branch não é uma barreira de privacidade: um repositório público pode expor outras branches e commits antigos. Não torne público um repositório que já recebeu seu banco, extratos, arquivos pessoais ou credenciais. Prefira um repositório novo, criado somente a partir desta distribuição.

1. Copie esta pasta limpa para um diretório separado, fora do repositório privado.
2. Na raiz dessa cópia, execute `npm test` e `npm run check:public`.
3. Revise os arquivos. Não inicie o app nessa cópia antes do upload, para ela continuar sem banco.
4. Crie um repositório vazio na sua conta do GitHub. Escolha o nome e a visibilidade desejados. Confira as [instruções oficiais de criação](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository).
5. Envie somente essa cópia. Revise a lista completa antes do commit e a árvore de arquivos depois do envio.

## Usando Git

Na pasta limpa, execute um comando de cada vez. O exemplo usa a branch `main`. Se for publicar um fork, troque o endereço pelo do seu próprio repositório.

```sh
git init
git switch -c main
npm test
npm run check:public
git add .
git diff --cached --stat
git diff --cached --name-only
git diff --cached
```

Pare para revisar a lista e o conteúdo. Depois:

```sh
git commit -m "Publica distribuição local do Meu Caixa"
git remote add origin https://github.com/andersonrosa28/controle-financeiro.git
git push -u origin main
```

A autenticação é feita pelo Git/GitHub; não coloque tokens na URL nem em arquivos do projeto. Defina `main` como branch padrão no GitHub, ou faça o merge no destino desejado, para que Download ZIP baixe a versão correta.

Se já existir um repositório **público e com histórico verificado**, você pode copiar os arquivos limpos para uma branch dele. Não copie a pasta `.git` do projeto pessoal. `.gitignore` não retira arquivos já versionados e não limpa commits antigos.

## O que deve aparecer

- Código em `src/` e `public/`, `server.js` e `package.json`.
- Iniciadores Mac/Windows, scripts de verificação e testes fictícios.
- README e guias em `docs/`.
- `.github/workflows/test.yml`, `.gitignore` e `.gitattributes`.
- Arquivo de licença, quando definido pelo mantenedor.

Não devem aparecer bancos SQLite, `data/`, backups, logs, `.env`, screenshots de uso, planilhas, extratos, chaves ou pastas de ferramentas pessoais.

## Depois de publicar

Confira os testes do GitHub Actions, incluindo Windows, antes de anunciar suporte validado nesse sistema. Baixe o ZIP pelo próprio GitHub e faça uma instalação do zero para conferir a experiência de quem vai usar.

Revisões automáticas identificam alguns padrões de segredos e tipos de arquivo, mas não reconhecem todos os dados pessoais. Toda alteração futura precisa de revisão do conteúdo, principalmente exemplos, testes, prints e arquivos novos.

## Licença

Defina a licença antes de anunciar o projeto como open source. A visibilidade pública e uma licença de reutilização são escolhas diferentes. Consulte a [orientação do GitHub sobre licenças](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository).
