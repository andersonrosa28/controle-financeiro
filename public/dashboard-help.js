// Read-only explanations of the dashboard. Amounts stay numeric until the UI
// formats them, so the same privacy setting applies to every explanation.
const sum = (items, field) => (items || []).reduce((total, item) => total + Number(item[field] || 0), 0);
const amount = (label, value, emphasis = false) => ({ label, amount: Number(value || 0), emphasis });
const text = (label, value) => ({ label, text: value });
const section = (title, rows) => ({ title, rows });
const monthName = month => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
  .format(new Date(`${month}-01T12:00:00`));

export function dashboardHelp(key, dashboard, { card = '', people = [], closed = false } = {}) {
  const { budget, settings, savings, receivables, goal } = dashboard;
  const netSalary = Number(settings.net_salary ?? settings.salary ?? 0);
  const incomeEntries = sum(dashboard.incomes, 'amount');
  const received = Number(budget.receivedReimbursements || 0);
  const pending = Number(budget.pendingReimbursements || 0);
  // Old closed-month snapshots may predate today's breakdown. Never reconstruct
  // their totals using live data or imply the newer rules changed a closed month.
  const detailedIncome = Math.abs(netSalary + incomeEntries + received + pending - budget.totalIncome) < 0.01;
  const incomeRows = detailedIncome ? [
    amount('Salário líquido', netSalary),
    amount('+ Entradas em Lançamentos', incomeEntries),
    amount('+ Reembolsos recebidos fora de Lançamentos', received),
    amount('+ Reembolsos ainda previstos para o mês', pending),
  ] : [amount(closed ? 'Entradas preservadas no fechamento' : 'Entradas consideradas no cálculo', budget.totalIncome)];
  const spendingNotes = [
    'É uma previsão para o mês, não o saldo bancário disponível hoje. Inclui entradas planejadas e reembolsos ainda não recebidos.',
    'Em Pessoas, entram automaticamente apenas reembolsos vinculados a gastos: parcelas previstas para este mês e recebimentos ocorridos neste mês. Se o recebimento já está em Lançamentos, ele não é somado outra vez.',
    'Os gastos incluem valores confirmados e previstos, inclusive compras de outras pessoas. Os reembolsos compensam essas compras nas entradas; não reduzem o valor da fatura.',
    'A meta é o total a guardar no mês. Transferir dinheiro para uma caixinha não vira outro gasto nem reserva a meta novamente. O patrimônio de meses anteriores não é renda do mês.',
  ];
  let help;
  switch (key) {
    case 'spend':
      help = {
        title: 'Pode gastar',
        rule: 'Quanto ainda pode ser gasto no mês sem comprometer a meta de economia.',
        formula: 'Entradas do mês − gastos do mês − meta de economia. Se o resultado for negativo, o bloco mostra zero.',
        sections: [section('Cálculo deste mês', [
          ...incomeRows,
          amount('− Gastos do mês, sem descontos em folha', budget.totalExpenses),
          amount('− Meta de economia', budget.savingsTarget),
          amount('= Pode gastar', budget.availableToSpend, true),
        ])],
        notes: spendingNotes,
      };
      if (pending > 0 && budget.availableWithoutPendingReimbursements !== undefined) {
        help.sections.push(section('Se os reembolsos pendentes não entrarem', [
          amount('Pode gastar sem esses reembolsos', budget.availableWithoutPendingReimbursements, true),
        ]));
      }
      break;
    case 'savings':
      help = {
        title: 'Economia planejada',
        rule: 'O valor principal é a meta que você definiu para guardar no mês. O subtítulo mostra a sobra prevista caso não faça novos gastos.',
        formula: 'Sobra prevista = entradas do mês − gastos do mês, com mínimo de zero. A meta não é descontada dessa sobra.',
        sections: [section('Meta e previsão são valores diferentes', [
          amount('Meta definida por você (valor do bloco)', budget.savingsTarget, true),
          amount('Entradas do mês', budget.totalIncome),
          amount('− Gastos do mês', budget.totalExpenses),
          amount('= Sobra prevista se não gastar mais', budget.projectedSavings, true),
        ])],
        notes: [
          'Este bloco não mede quanto já foi depositado nas caixinhas. Uma sobra projetada não comprova que o dinheiro já foi guardado.',
          'A meta é o total final a guardar no mês, não um depósito adicional ao que você já guardou. Transferências para caixinhas não são descontadas novamente como gastos.',
          'A sobra usa as mesmas entradas e reembolsos do Pode gastar. Se houver déficit, a sobra aparece como zero, e não como economia negativa.',
        ],
      };
      break;
    case 'invested':
      help = {
        title: 'Total investido',
        rule: 'Soma o saldo das caixinhas e o valor registrado dos investimentos até o mês selecionado.',
        formula: 'Saldos das caixinhas + posições dos investimentos = patrimônio registrado.',
        sections: [section('Composição do total', [
          amount('Caixinhas', sum(savings.accounts, 'balance')),
          amount('+ Investimentos', sum(savings.investments, 'value')),
          amount('= Total investido', savings.total, true),
        ])],
        notes: [
          'Cada caixinha considera seu saldo inicial e as movimentações registradas até esse mês, incluindo entradas, saídas e ajustes.',
          'Cada investimento usa a última posição cadastrada até esse mês. Não são cotações atualizadas automaticamente.',
          'Não inclui aportes futuros apenas planejados nem dinheiro ainda a receber. Este patrimônio não é somado ao Pode gastar.',
        ],
      };
      break;
    case 'receivables': {
      const rows = closed ? [] : people.map(person => ({
        name: person.name,
        value: (person.receivables || []).reduce((total, item) => total + (item.installments || [])
          .filter(part => part.due_month === dashboard.month)
          .reduce((subtotal, part) => subtotal + Number(part.outstanding || 0), 0), 0),
      })).filter(person => person.value > 0);
      const matchesTotal = Math.abs(sum(rows, 'value') - receivables.dueThisMonth) < 0.01;
      help = {
        title: 'A receber no mês',
        rule: 'Soma o que ainda falta receber das parcelas de Pessoas previstas para o mês selecionado.',
        formula: 'Para cada parcela do mês: valor combinado − pagamentos registrados. Depois, soma os saldos pendentes.',
        sections: [section('Pendências do mês', [
          ...(matchesTotal ? rows.map(person => amount(person.name, person.value)) : []),
          amount('= A receber no mês', receivables.dueThisMonth, true),
          amount('Pendente em todos os meses (subtítulo)', receivables.outstanding),
        ])],
        notes: [
          'Inclui pessoas ocultas e itens sem vínculo com gastos. Parcelas de outros meses só entram no total geral do subtítulo.',
          'Por isso, este valor pode ser diferente dos reembolsos usados no Pode gastar: apenas os vinculados a gastos são considerados automaticamente naquele cálculo.',
          'Pagamentos parciais reduzem o saldo pendente. Marcar como recebido não cria uma entrada em Lançamentos, a menos que você escolha essa opção.',
        ],
      };
      break;
    }
    case 'goal': {
      const first = goal.projection.series?.[1];
      help = {
        title: 'Meta de patrimônio',
        rule: 'A data do bloco é o primeiro mês em que a simulação alcança o valor da meta, partindo do patrimônio do mês selecionado.',
        formula: goal.effective_rate_mode === 'portfolio' ? 'Saldo do próximo mês = saldo anterior + rendimento por posição e faixa + aportes planejados. Limites e vencimentos são recalculados a cada mês.' : 'Saldo do próximo mês = saldo anterior × (1 + taxa mensal) + aporte mensal + aportes extras planejados para aquele mês.',
        sections: [section('Premissas da simulação', [
          amount('Patrimônio inicial', goal.currentBalance),
          amount('Meta de patrimônio', goal.target_amount),
          amount('Aporte mensal configurado', goal.monthly_contribution),
          text('Rendimento mensal estimado', new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 3 }).format(Number(goal.monthly_rate || 0))),
          text('Previsão de chegada', goal.projection.projectedMonth ? monthName(goal.projection.projectedMonth) : 'Sem previsão no horizonte simulado'),
        ])],
        notes: [
          'No mês de referência, o saldo registrado recebe os aportes explicitamente planejados para esse mês, sem rendimento estimado. Um total planejado já inclui sua parcela mensal. Sem esse total, o aporte mensal automático começa no mês seguinte.',
          'Só os eventos com status planejado entram como aportes extras. Esta projeção não faz depósitos nem altera seus saldos reais.',
          goal.effective_rate_mode === 'portfolio' ? 'Carteira automática: estimativa bruta, sem impostos e taxas, com CDI constante. Ativos sem regra rendem zero. Novos aportes seguem a premissa configurada em Investimentos.' : 'É uma simulação com a taxa configurada, não uma garantia de rendimento. O aporte desta meta é independente da meta de economia mensal.',
        ],
      };
      if (first) help.sections.push(section(`Exemplo: ${monthName(first.month)}`, [
        amount('Saldo inicial', goal.projection.series[0].balance),
        amount('+ Rendimento estimado', Number(first.balance) - Number(goal.projection.series[0].balance) - Number(first.contribution) - Number(first.extra)),
        amount('+ Aporte mensal', first.contribution),
        amount('+ Aportes extras', first.extra),
        amount('= Saldo projetado', first.balance, true),
      ]));
      break;
    }
    case 'budget':
      help = {
        title: 'Orçamento do mês',
        rule: 'Mostra as entradas previstas após os descontos do salário, os gastos assumidos e o valor reservado para a meta de economia.',
        formula: 'Salário bruto − descontos = salário líquido. Depois, somam-se as demais entradas e os reembolsos elegíveis.',
        sections: [section('Origem das entradas', [
          amount('Salário bruto configurado', settings.salary),
          amount('− Descontos do salário', Math.max(0, Number(settings.salary) - netSalary)),
          ...incomeRows,
          amount('= Entradas do mês', budget.totalIncome, true),
        ]), section('Destino do orçamento', [
          amount('Gastos, sem descontar a folha novamente', budget.totalExpenses),
          amount('Meta de economia', budget.savingsTarget),
          amount('Pode gastar além dos compromissos', budget.availableToSpend, true),
        ])],
        notes: [
          'Os descontos já estão no salário líquido, mesmo sem um lançamento separado. Despesas com forma de pagamento Folha ficam fora dos gastos deste cálculo para não descontar duas vezes.',
          'Na barra, cinza representa os gastos e verde a meta, em relação às entradas. Os segmentos ficam limitados ao espaço disponível; a meta pode não estar coberta mesmo que você a tenha configurado.',
          'Entradas extras são tudo o que foi somado além do salário líquido, inclusive os reembolsos. Elas já fazem parte do total, não são um valor adicional a ele.',
          'O gráfico considera gastos e entradas previstos, não apenas os que já foram pagos ou recebidos.',
        ],
      };
      break;
    case 'card': {
      const expenses = (dashboard.expenses || []).filter(item => item.payment_method === card);
      const posted = sum(expenses.filter(item => item.status === 'paid'), 'amount');
      const total = sum(expenses, 'amount');
      help = {
        title: `Fatura ${card}`,
        rule: 'Soma as compras do cartão selecionado que pertencem a este mês, separando o que já caiu na fatura do que ainda está previsto.',
        formula: 'Já caiu na fatura + ainda previsto = total previsto. O círculo mostra a proporção que já caiu sobre esse total.',
        sections: [section('Cálculo da fatura', [
          amount('Já caiu na fatura', posted),
          amount('+ Ainda previsto', total - posted),
          amount('= Total previsto', total, true),
          text('Percentual já na fatura', `${Math.round(total > 0 ? posted / total * 100 : 0)}%`),
        ])],
        notes: [
          'Em compras parceladas, entra apenas a parcela deste mês. Compras feitas para outras pessoas continuam pelo valor integral na fatura.',
          '“Na fatura” significa que a compra apareceu na cobrança, não que você já pagou a fatura. O pagamento é acompanhado na visão Controle de pagamento, em Lançamentos.',
          'Trocar o cartão neste bloco só muda esta consulta. Não muda os cálculos gerais do mês.',
        ],
      };
      break;
    }
    case 'categories': {
      const categories = dashboard.categories || [];
      help = {
        title: 'Maiores blocos de gasto',
        rule: 'Agrupa os gastos do mês por categoria e mostra as sete maiores, do maior valor para o menor.',
        formula: 'Valor da categoria = soma dos lançamentos daquela categoria no mês.',
        sections: [section('Composição por categoria', [
          ...categories.slice(0, 7).map(item => amount(item.category, item.amount)),
          ...(categories.length > 7 ? [amount('Demais categorias (fora do gráfico)', sum(categories.slice(7), 'amount'))] : []),
          amount('= Total bruto de gastos', sum(categories, 'amount'), true),
        ])],
        notes: [
          'Inclui gastos confirmados e previstos, itens reembolsáveis e lançamentos de Folha. Por isso, este total bruto pode ser diferente dos gastos usados no orçamento, que excluem Folha.',
          'Cada barra é comparada à maior categoria, que ocupa toda a largura. A largura não representa uma porcentagem do total de gastos.',
        ],
      };
      break;
    }
    case 'outlook':
      help = {
        title: 'Entradas e compromissos',
        rule: 'Compara as entradas previstas e os gastos de cada um dos seis meses exibidos, começando pelo mês selecionado.',
        formula: 'Em cada mês: entradas = salário líquido + outras entradas + reembolsos elegíveis. Gastos = compromissos daquele mês, sem descontos em folha.',
        sections: (dashboard.outlook || []).map(item => section(monthName(item.month), [
          amount('Entradas (barra verde)', item.income),
          amount('Gastos (barra cinza)', item.expenses),
          amount('Diferença entre entradas e gastos', Number(item.income) - Number(item.expenses), true),
        ])),
        notes: [
          'Respeita o início e o fim dos gastos fixos e parcelados, além das configurações de cada mês. Meses fechados usam seus valores preservados.',
          'A meta de economia não é subtraída dessas barras. A diferença entre entradas e gastos não é, por si só, o Pode gastar.',
          'Todas as barras usam a mesma escala, baseada no maior valor desses seis meses. A previsão depende dos lançamentos e recebimentos cadastrados.',
        ],
      };
      break;
    default:
      return null;
  }
  if (closed) help.notice = 'Mês fechado: os valores são o retrato preservado no fechamento, não uma atualização com os dados atuais.';
  if (!detailedIncome && ['spend', 'budget'].includes(key)) {
    help.notes.push(closed
      ? 'O total preservado não contém um detalhamento compatível com a regra atual. Por isso, as entradas são mostradas pelo total registrado, sem recalcular o fechamento.'
      : 'O detalhamento disponível não reconcilia com o total de entradas. Por isso, foi mantido o total usado pelo sistema, sem inventar uma decomposição.');
  }
  return help;
}
