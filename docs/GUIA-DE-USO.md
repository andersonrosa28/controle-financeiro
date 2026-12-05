# Guia de uso

Todos os exemplos deste guia são fictícios. Eles não são cadastrados automaticamente.

## 1. Preparar o mês

Use as setas ou o seletor de mês no topo. Em **Configurações**, preencha o salário bruto, o líquido e quanto pretende guardar no mês. Clique em **Salvar configurações do mês**. Os campos valem para o mês selecionado. Meses ainda não configurados herdam a configuração anterior; confira cada período, especialmente após uma mudança de salário.

Exemplo: líquido de R$ 4.000, gastos de R$ 2.000 e meta de R$ 500 deixam R$ 1.500 disponíveis no orçamento. “Pode gastar” é uma estimativa: inclui gastos previstos e pode depender de recebimentos ainda pendentes. Abra o `?` de cada bloco para conferir a regra e os valores considerados.

A meta mensal de economia e o alvo patrimonial são coisas diferentes. A primeira reserva parte do orçamento do mês; o segundo define quanto você pretende acumular ao longo do tempo.

## 2. Cadastrar um gasto

1. Clique em **Novo lançamento** e escolha a opção de gasto.
2. Preencha descrição, categoria e **valor da parcela/mês**.
3. Escolha **Só neste mês**, **Fixo mensal** ou **Parcelado**.
4. Confira o mês inicial. Em Parcelado, informe a quantidade; em Fixo mensal, o mês final é opcional.
5. Em **Forma de pagamento**, escolha ou digite o nome do cartão. Para boleto, Pix ou débito tratado como conta, use **Conta**; há também **Dinheiro** e **Folha**.
6. Confira o status e salve.

Exemplo: compra de R$ 600 em três parcelas → valor **200**, tipo **Parcelado**, quantidade **3**. Não informe R$ 600 como valor mensal, pois isso criaria três parcelas de R$ 600.

**Confirmado em cartão significa que a compra caiu na fatura.** Não significa que você pagou a fatura. Em Conta/Dinheiro/Folha, a confirmação corresponde ao pagamento.

Editar o cartão vale a partir do mês selecionado e preserva os anteriores. Outros campos de gastos fixos ou parcelados, como descrição e valor-base, são compartilhados entre meses; confira o aviso do formulário antes de alterá-los.

## 3. Registrar uma entrada

Em **Novo lançamento**, escolha entrada. Informe descrição, valor, data, tipo e status **Planejado** ou **Recebido**. Se o dinheiro entrou diretamente numa caixinha, selecione-a. O saldo da caixinha será atualizado quando a entrada estiver recebida.

Não registre como nova entrada o salário líquido que já foi informado em Configurações. Não cadastre uma entrada para representar o pagamento de uma fatura.

## 4. Pessoas e valores a receber

Em **Pessoas**, use **+ Pessoa** e informe o nome. Depois cadastre um valor a receber para essa pessoa, com valor por parcela, quantidade e primeiro mês.

Quando o recebimento estiver ligado a uma compra sua, o caminho mais direto é cadastrar/editar o gasto e marcar **Outra pessoa vai me devolver este valor**. Escolha a pessoa (ou adicione uma nova) e preencha quanto ela devolverá por mês. Isso cria o vínculo sem duplicar a compra.

Exemplo: uma compra de R$ 120 inclui R$ 40 de outra pessoa. O gasto no cartão continua R$ 120; o vínculo a receber é R$ 40. O orçamento considera essa devolução vinculada, mas ela ainda precisa ser recebida para estar disponível em caixa. Contas a receber avulsas não são automaticamente todas tratadas como abatimento dos gastos.

Na tabela da pessoa, clique na parcela e informe o que recebeu. É possível registrar recebimento parcial, escolher uma caixinha de destino e consultar/corrigir recebimentos anteriores. **Adicionar também em Lançamentos** é uma opção explícita; não cadastre manualmente uma segunda entrada para o mesmo recebimento. Reembolsos vinculados têm tratamento próprio no orçamento para evitar dupla contagem.

Use **Ocultar** para retirar uma pessoa da visualização principal sem apagar o histórico. A visualização de pessoas ocultas permite mostrá-la novamente.

## 5. Filtrar e importar lançamentos

Em **Lançamentos**, busque pela descrição, selecione cartão/forma ou abra **Mais filtros**. Os filtros aplicados aparecem em etiquetas; o `×` remove um filtro. **Salvar combinação** guarda a seleção de filtros, não uma cópia dos gastos.

Para importar, abra **Importar gastos**, selecione o mês e a forma de pagamento e use **Texto**. Por exemplo:

```text
Mercado 80,50
Transporte 22,00
Transporte 22,00
```

Revise todas as linhas, categoria, cartão, status e parcelas antes de marcar **Revisei os gastos**. As duas linhas de transporte são compras independentes, mesmo com valor igual. Reimportar o mesmo conteúdo numa nova revisão pode duplicar gastos. Para uma cobrança já prevista, use o seletor manual de confirmação do lançamento existente, quando disponível.

Em **Imagem**, o OCR depende do Tesseract instalado. Se faltar ou falhar, cole o texto. Não importe o total da fatura como uma compra junto com os itens da mesma fatura.

## 6. Controle de pagamentos

Dentro de **Lançamentos**, alterne para **Controle de pagamentos**. A tabela mostra cartões e contas em linhas, meses em colunas. Os totais incluem gastos previstos.

Clique na célula de um cartão e mês para abrir as opções:

- Pagar integralmente o restante.
- Registrar uma parte do valor, por exemplo R$ 100 de uma fatura de R$ 400.
- Corrigir o total já pago.
- Fechar ou reabrir a fatura daquele cartão e mês.

Após pagar R$ 100 da fatura de R$ 400, o total permanece R$ 400, pago R$ 100 e restante R$ 300. Esse pagamento de cartão não cria uma entrada ou novo gasto em Lançamentos. No rodapé, confira **Total**, **Total pago** e **Ainda a pagar** de cada mês.

Nas contas sem cartão, o clique alterna a confirmação de pagamento; pagamento parcial está disponível apenas para faturas de cartão.

Fechar uma fatura bloqueia alterações que afetem aquele cartão/mês, mas permite registrar seu pagamento. O fechamento é manual; não há débito bancário nem calendário automático de fechamento. Fechar a fatura é diferente de fechar o mês inteiro.

## 7. Investimentos e caixinhas

Em **Investimentos**, cadastre uma caixinha com nome, instituição e saldo inicial. Use **Movimentar** para entradas e saídas; em **Gerenciar**, consulte a taxa ou corrija o saldo. O **Histórico de movimentações** fica recolhido no fim da tela: clique para abrir. O saldo inicial é o ponto de partida; não registre o mesmo saldo outra vez como depósito.

Para renda fixa, ação ou FII, use **+ Investimento**, informe tipo, instituição e valor da posição no mês. Use **Gerenciar → Atualizar posição** quando consultar seu extrato. Não há conexão com a corretora nem cotação automática.

**Rendimento mês a mês** estima apenas os ganhos brutos dos próximos 12 meses, somando os ativos configurados. Parte dos saldos do mês selecionado, reinveste os juros e respeita os limites promocionais e a taxa após o vencimento. Não inclui novos aportes, eventos planejados nem a taxa manual da Meta. Mês, ano e valor ficam visíveis; no celular, role o gráfico para os lados. O primeiro ponto representa um mês completo estimado, não os ganhos realizados até hoje. CDI e regras ficam constantes na simulação, exceto a mudança prevista no vencimento. Os detalhes estão em **Detalhes** no resumo.

Registre o mesmo dinheiro uma única vez: se uma caixinha já representa um investimento, cadastrar esse saldo novamente em outra posição duplicará o patrimônio.

## 8. Meta e projeção

Em **Investimentos**, abra **Gerenciar → Editar rendimento** na caixinha ou ativo de renda fixa. Informe o percentual do CDI, o limite da taxa promocional (vazio significa sem limite), a taxa sobre o excedente e, quando houver, mês de vencimento e premissa de reinvestimento. As regras valem a partir do mês informado, preservando as anteriores.

No resumo de rendimento, abra **Detalhes → Editar CDI e premissas** e informe o CDI anual de referência, a data dessa taxa e o percentual para novos aportes simulados. O painel soma a estimativa de todos os ativos configurados e mostra o valor bruto mensal. O CDI é informado manualmente; a aplicação não busca cotações nem credenciais bancárias. Use uma referência atual, como o indicador DI-B3 da ANBIMA.

O cálculo converte o CDI anual em taxa diária em base de 252 dias úteis e estima um mês de 21 dias úteis. A taxa promocional é aplicada apenas ao saldo dentro do limite; o excedente usa a própria taxa. Não desconta impostos ou tarifas e não cria movimentos nas caixinhas. Ativos sem regra, incluindo ações e FIIs, compõem o patrimônio mas têm rendimento zero nesta simulação.

Em **Meta → Ajustar projeção → Usar carteira**, a projeção calcula cada posição separadamente, respeita os limites conforme os saldos crescem e usa a premissa de novos aportes sem ampliar os limites promocionais. A taxa exibida é a taxa mensal equivalente da carteira atual; ela pode mudar ao longo da simulação. O mês de vencimento inteiro usa a taxa contratada; a taxa de reinvestimento passa a valer no mês seguinte, pois não há dia de vencimento cadastrado. Para outra hipótese, selecione **Definir taxa manual**. Sua última taxa manual fica preservada.

Em **Meta → Ajustar projeção**, altere nome, alvo, aporte mensal e rendimento mensal estimado. O menu, o título e o indicador da home acompanham o valor alvo salvo (por exemplo, Meta R$ 150 mil). A taxa começa em zero; informe sua própria premissa. Caixinhas e investimentos formam o saldo inicial do mês de referência.

O gráfico mostra a evolução e permite consultar mês/valor. **Mês a mês** abre a tabela analítica. A consulta de um mês futuro não muda o mês de referência do aplicativo.

Em **Aportes futuros → Planejar aporte**, registre valores extras. Exemplo: aporte mensal de R$ 500 e bônus extra de R$ 1.000 resultam em R$ 1.500 de aportes naquele mês. O evento planejado não adiciona saldo real. Quando o dinheiro chegar, registre o movimento efetivo na caixinha. Aportes ainda planejados para o mês de referência são somados ao saldo registrado e aparecem no gráfico e na primeira linha da tabela. Nesse mês não se estima rendimento nem um segundo aporte mensal automático. Quando houver um total planejado do mês, ele já inclui a parte mensal; extras separados são somados à parte. Valores já realizados devem sair do planejamento pendente para não serem contados novamente.

**Histórico das caixinhas** permite consultar entradas e saídas. A projeção é uma simulação; não calcula automaticamente salário, férias, PLR ou impostos.

## 9. Fechar o mês e proteger o histórico

Em **Configurações**, use **Revisar e fechar mês**. Confira pendências, escolha conscientemente as opções de transporte de pendências/aporte e confirme. O fechamento salva um retrato do mês; reabra-o antes de corrigir registros protegidos.

Não use fechar mês para dizer apenas que uma fatura foi paga. Para isso, use Controle de pagamentos.

## 10. Salvar e sair

Os formulários salvam no banco local após confirmação. Use **Criar backup agora** em Configurações regularmente e guarde uma cópia em local privado. Consulte o [guia de restauração](INSTALACAO-E-BACKUP.md) antes de mover o banco. Para terminar, clique em **Encerrar agora**.

### Excluir um item a receber

Em **Pessoas → Editar item → Excluir item**, confira o nome, a pessoa e os recebimentos apresentados na confirmação. A exclusão remove todas as parcelas e desfaz os recebimentos desse item, incluindo suas entradas vinculadas em Lançamentos e Caixinhas. Isso pode reduzir o saldo de uma caixinha. O gasto vinculado e os demais itens são mantidos.

Um backup é criado antes da exclusão; se a operação falhar, nenhuma parte da remoção é aplicada. Quando alguma parcela ou movimento vinculado estiver em mês fechado, reabra o mês para permitir a correção. Para corrigir apenas um recebimento, use a opção de ajustar o recebimento em vez de excluir o item inteiro.
