# Fit Training: app de registro de treinos

Um app de musculação no estilo dos registradores de treino: rotinas, séries, timer de descanso, recordes e gráficos de progresso.
É um app web instalável (PWA): funciona no navegador, pode ser instalado na tela inicial do celular e roda sem internet.
Os dados ficam salvos só no aparelho. Use **Perfil → Configurações → Exportar backup** de vez em quando; fotos e comida têm backup próprio (Perfil → Evolução e Comida → engrenagem).

## O que tem

- **Treino ao vivo:** kg × reps por série, coluna "Última vez" com o último treino desta rotina, marcar série como feita, tipos de série (aquecimento, drop set, até a falha), observações, cronômetro do treino.
- **Sugestão de carga:** faixa de reps por exercício (ex.: 4 a 6 reps, sobe 5 kg); a meta de hoje aparece nos campos e o número fica verde quando você supera a última vez.
- **Início com o próximo treino:** mostra qual rotina vem agora (segue a ordem da lista) e começa com um toque.
- **Timer de descanso automático** ao marcar uma série (−15 s, +15 s, pular, som e vibração), configurável por exercício. Durante o descanso aparece a próxima série (exercício, carga e reps da meta) e a tela rola até ela.
- **Resumo ao concluir:** duração, volume e séries, comparação com a última vez na mesma rotina, exercícios em que você progrediu e recordes; dá para compartilhar como imagem.
- **Aviso de recorde na hora:** maior peso, melhor 1RM estimado, maior volume na série, mais repetições.
- **Aquecimento automático** (40/60/80% da série de trabalho) e **calculadora de anilhas**.
- **Rotinas:** criar, editar, duplicar, começar; modelos prontos (Push/Pull/Legs, Superior/Inferior, Corpo inteiro); ao concluir, atualizar a rotina com os novos pesos.
- **Biblioteca com 161 exercícios** em português, busca, filtro por músculo e exercícios personalizados. 158 têm foto de alguém fazendo o movimento (início e fim, alternando na tela do exercício). Fotos: [free-exercise-db](https://github.com/yuhonas/free-exercise-db), domínio público.
- **Aviso de estagnação:** quando um exercício fica 3 treinos sem superar o seu melhor, o app avisa na tela do exercício e no treino, com dicas (tentar 1 rep a mais, descansar mais, semana mais leve).
- **Meta de proteína pelo peso:** em Comida → engrenagem, a meta de proteína pode acompanhar o seu peso (1,6 a 2,2 g por kg).
- **Tendência do peso:** média de 7 dias, ritmo por semana e se ele está bom para o seu objetivo (ganhar, manter ou perder).
- **Séries por músculo na semana:** quantas séries cada músculo levou nesta semana ou na passada, comparadas com a faixa de 10 a 20.
- **Metas e recordes no Perfil:** meta de carga num exercício ou de treinos por semana, com barra de progresso; lista dos recordes de cada exercício.
- **Fotos do físico todo mês (Perfil → Evolução):** até 3 fotos (frente, lado, costas), peso e medidas; lembrete depois de 30 dias; comparar duas datas lado a lado ou uma sobre a outra. As fotos ficam só no aparelho e têm backup próprio (Exportar/Importar fotos).
- **Comida:** diário do dia com calorias, proteína, carboidrato e gordura por refeição, metas do dia, "Repetir ontem" e alimentos próprios. Base: Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição revisada e ampliada, NEPA/Unicamp, 2011. Fica separada dos treinos e tem backup próprio.
- **Progresso:** gráfico das últimas 12 semanas (duração, volume, séries, treinos), calendário do mês, séries por grupo muscular, sequência de semanas, histórico de cada exercício com a progressão de carga, reps e 1RM (compara a melhor série de agora com a de 1, 3 ou 6 meses, 1 ano atrás ou do início), peso corporal.
- **Meus exercícios:** crie, edite e apague exercícios próprios, inclusive no meio do treino.
- **Editar treinos salvos:** nome, data, duração, séries; os recordes são recalculados.
- **Conforto:** tela ligada durante o treino, botão voltar do celular fecha janelas, Enter pula do peso para as reps e marca a série.
- **Segurança dos dados:** lembrete de backup depois de 1 semana sem cópia, desfazer a última importação ou limpeza, pedido de armazenamento permanente.
- **Cópia na nuvem (grátis):** em Perfil → Configurações → Cópia na nuvem, conecte um repositório **privado** do seu GitHub com uma chave de acesso só dele. O app envia treinos e alimentação sozinho depois de salvar, espera a internet quando falta, nunca troca a cópia da nuvem por um aparelho vazio e baixa tudo num celular novo. Cada envio fica no histórico do repositório. Fotos não vão.
- kg ou lb, backup/restauração em JSON, dados de exemplo para testar.
- Abre na hora mesmo com internet ruim: usa a cópia salva e busca atualizações em segundo plano (a versão nova aparece na abertura seguinte).

## Rodar no computador

Na pasta do projeto:

```bash
python -m http.server 8765 --directory forja
```

Depois abra http://localhost:8765

## Instalar no celular

O celular precisa abrir o app por um endereço **https**. O jeito mais simples é publicar a pasta `forja` de graça no
GitHub Pages, Netlify ou Cloudflare Pages. Depois, no celular:

- **Android (Chrome):** menu ⋮ → *Instalar app*.
- **iPhone (Safari):** botão Compartilhar → *Adicionar à Tela de Início*.

## Arquivos

| Arquivo | Para que serve |
| --- | --- |
| `index.html` | Página do app |
| `app.js` | Toda a lógica (telas, treino, gráficos, dados) |
| `data.js` | Exercícios e modelos de rotina (fácil de editar) |
| `styles.css` | Visual (tema escuro) |
| `progressao.js`, `inicio.js`, `resumo.js`, `proxima.js`, `metas.js`, `historico.js`, `estagnacao.js`, `peso.js`, `volume.js`, `evolucao.js`, `comida.js` | Regras de cada função (sugestão de carga, próximo treino, resumo, próxima série, metas, progressão do exercício, estagnação, tendência do peso, séries por músculo, fotos, comida), separadas para teste |
| `nuvem.js` | Cópia na nuvem: conversa direto com a API do GitHub (sem servidor no meio) |
| `evolucao-dados.js` | Guarda as fotos no aparelho (IndexedDB) e monta o backup delas |
| `comida-dados.js` | Guarda a alimentação no aparelho (IndexedDB), longe do espaço dos treinos |
| `alimentos-taco.js` | Tabela TACO (kcal e macros por 100 g) |
| `tests/` | Testes dessas regras: `node --test "tests/*.test.js"` |
| `sw.js`, `manifest.webmanifest`, `icon*` | Instalação e funcionamento offline |
