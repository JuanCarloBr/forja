# Sugestão de carga com faixa de repetições

Data: 2026-12-25. Aprovado pelo usuário no chat (escolheu "Todas no topo" e aceitou o resto do desenho).

## Intenção

O usuário treina com progressão dupla: cada exercício tem uma faixa de repetições e um passo de carga.
Ele faz o mínimo da faixa, vai somando repetições e, quando chega no topo, sobe a carga.
Exemplos dele: supino e stiff, 4 a 6 reps, sobe 5 kg (2,5 kg de cada lado); polia, 5 a 9 reps, sobe 10 kg.
Quer que o app mostre a meta de cada série e fique verde quando ele supera a última vez.

## Objetivos

- Faixa por exercício (mínimo, máximo, quanto a carga sobe), guardada em cada exercício de cada rotina, como o descanso.
- Padrão por equipamento quando o exercício ainda não tem faixa.
- Meta de hoje dentro dos campos de carga e reps, calculada pela última vez naquele exercício na mesma rotina.
- Verde quando o número digitado supera a última vez.
- Números da meta legíveis (contraste de pelo menos 4,5:1).

## Não objetivos

- Nada fica vermelho quando cai.
- Sem sugestão de reduzir carga (deload) e sem notificação.

## Restrições

- Os treinos salvos não mudam. Só entra um campo novo e opcional: `prog: { min, max, inc }` (inc em kg).
- Grátis e funcionando sem internet.

## Abordagens

1. **Todas no topo (escolhida).** A carga só sobe quando todas as séries de trabalho chegaram no máximo da faixa da última vez. As séries andam juntas, com a mesma carga.
2. **Cada série.** Cada série sobe sozinha quando chega no topo. Rejeitada pelo usuário: deixa cargas diferentes no mesmo exercício.
3. **Faixa única por exercício, valendo para todas as rotinas.** Rejeitada: o mesmo exercício pode ter técnicas diferentes em rotinas diferentes (crucifixo normal e em blocos).

## Regra

- Séries que contam para "topo": normais e até a falha. Aquecimento e drop set não contam.
- Todas as séries que contam chegaram no máximo da última vez: meta = carga da última vez + passo, reps = mínimo.
- Senão: mesma carga, reps da última vez + 1, sem passar do máximo.
- Passo zero (só reps): mesma carga, reps + 1 até o máximo.
- Aquecimento e drop set: a meta é o que foi feito da última vez.
- Sem histórico do exercício nessa rotina: campos como hoje ("0").

## Verde

- Carga digitada maior que a da série equivalente da última vez: a carga fica verde.
- Reps maiores que da última vez com carga igual ou maior: as reps ficam verdes.
- A linha de progresso ("+5 kg", "+1 rep") passa de roxa para verde.

## Padrões por equipamento (decisão do construtor, editáveis em cada exercício)

- Barra e Smith: 4 a 6 reps, +5 kg.
- Cabo (polia) e Máquina: 5 a 9 reps, +10 kg.
- Halter e Kettlebell: 6 a 10 reps, +2 kg (palpite; o usuário não falou desses).
- Peso corporal: 5 a 15 reps, só reps.
- Outros (anilha, elástico, outro): 8 a 12 reps, +2,5 kg.

## Tela

- Ao lado do "Descanso" de cada exercício, uma pílula: "4 a 6 reps, +5 kg" (ou "5 a 15 reps" quando é só reps).
- Tocar abre uma janela com mínimo e máximo (botões − e +), passo da carga (1, 2, 2,5, 5, 10 kg ou só reps), "Usar padrão" e "Salvar".
- A faixa é copiada ao começar uma rotina, repetir um treino e salvar treino como rotina.
- Mudar a faixa durante o treino só vai para a rotina pelo "Salvar e manter as mudanças na rotina"; a mudança aparece na lista de mudanças.

## Deixado ao construtor

- A regra fica num arquivo separado (`progressao.js`), carregado antes do `app.js`, com testes em `node --test`.
