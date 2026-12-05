# Validação da distribuição

Revisão realizada em 1 de dezembro de 2026.

## Conteúdo inicial

A distribuição contém apenas arquivos de texto de código, testes, configuração do projeto e documentação. Não contém banco de dados, backups, `.env`, credenciais, planilhas, extratos ou screenshots de uso.

Foram removidos os registros iniciais de pessoas, gastos, receitas, contas, investimentos, salários e eventos planejados, assim como rotinas específicas de importação, correções de dados e cálculos de folha pessoais. A interface não exibe nomes de pessoas nem referências a documentos privados pré-cadastrados.

Na primeira inicialização, são criados apenas o esquema, categorias genéricas, configuração inicial e uma meta editável de R$ 10 mil com contribuição e rendimento zero. As tabelas financeiras e de pessoas começam vazias. Configurações mensais criadas durante a navegação começam com zero até o usuário configurá-las.

## Verificações executadas

- **11 testes aprovados no macOS**, com Node **24.22.3** e **26.13.1**.
- Banco novo vazio; salário e cartão personalizados; reembolso vinculado; pagamento parcial sem nova entrada; bloqueio de fatura; caixinha e investimento; aporte futuro; importação de compras repetidas e idempotência da mesma confirmação; backup, integridade e persistência após reabertura.
- Inicialização a partir de outro diretório, resposta da API, criação de pessoa por HTTP, recusa de origem externa e encerramento do servidor.
- Verificação no Chrome local: seis telas sem dados, configuração do orçamento, cartão personalizado, cadastro de pessoa e salvamento de gasto; nenhum erro JavaScript observado.
- Sintaxe do iniciador Mac conferida. Executável da distribuição localizado sem caminho particular embutido.
- Verificação de arquivos proibidos e padrões de segredos aprovada; revisão adicional de nomes e referências privadas não encontrou ocorrências na distribuição final.

Todos os testes de gravação usaram bases fictícias temporárias fora da distribuição. O banco da instalação pessoal não foi utilizado. Os arquivos de código da instalação original foram comparados por hash e permaneceram iguais.

## Correção da projeção no mês de referência

Em 1 de dezembro de 2026, os 15 testes da distribuição passaram com Node 26.13.1, incluindo quatro casos novos para aportes no mês de referência. A validação no Chrome conferiu gráfico e tabela com uma base fictícia, incluindo a meta alcançada já no primeiro mês. A instalação pessoal também foi conferida por leitura, sem alterar seus registros financeiros.

## Rendimentos por faixa e projeção da carteira

Em 4 de dezembro de 2026, os 20 testes da distribuição passaram no macOS com Node 26.13.1. Casos novos verificam limites, excedentes, CDB sem limite, vencimento e reinvestimento, taxa equivalente ponderada, patrimônio sem regra, novos aportes, preservação de saldos reais e de regras históricas, validação de entradas e alternância manual/automática. No Chrome, foram exercitados os formulários de CDI, caixinha e CDB, a projeção analítica e a edição manual, usando carteira fictícia.

## Exclusão de itens a receber

Em 4 de dezembro de 2026, os 24 testes da distribuição passaram no macOS com Node 26.13.1. Os quatro casos novos conferem exclusão de parcelas, backup, reversão de recebimentos parciais e seus vínculos, preservação de pessoa/gasto/outros itens, bloqueio de mês fechado e rollback integral em caso de falha. A validação no Chrome conferiu a confirmação, o cancelamento e a exclusão com atualização dos totais, usando apenas uma base fictícia.

## O que ainda não foi validado

- Execução nativa no **Windows** e no **Linux**. Há iniciador Windows e rotina de GitHub Actions para esses sistemas, mas a inclusão do workflow não prova que os testes já passaram neles.
- OCR real com Tesseract em cada sistema. A importação por texto não depende dele.
- Instaladores desktop, assinatura de aplicativos e atualizações automáticas: não fazem parte desta versão.
- Uso com múltiplos usuários ou exposição na internet: não suportados nesta distribuição local.

## Repetir a revisão antes de publicar

Em uma cópia limpa, rode `npm test` e `npm run check:public`. Se houver arquivos gerados pelo uso, não publique essa pasta inteira: prepare um checkout limpo do código, preservando os dados de uso em local privado.

Revise também a lista de arquivos e o histórico Git. A checagem automática bloqueia algumas classes de arquivos e padrões, mas não substitui revisão humana de dados pessoais em textos, exemplos e alterações futuras.

## Tela de investimentos simplificada

Em 4 de dezembro de 2026, a tela foi conferida no Chrome em 1440 px e 390 px: resumo, painéis de detalhes e gerenciamento, acesso aos formulários, histórico recolhido e ocultação de valores. Os saldos e estimativas permaneceram iguais. As verificações de interface não salvaram dados financeiros.

## Gráfico de rendimento mensal

Em 5 de dezembro de 2026, foram verificados a soma dos rendimentos, reinvestimento por ativo, limite promocional, mudança de taxa após vencimento, ausência de aportes, CDI ausente e taxa zero. No Chrome, conferidos 12 meses com rótulos fixos, total inicial igual ao resumo, teclado, ocultação de valores e rolagem horizontal em 390 px. Nenhum saldo real foi alterado.
