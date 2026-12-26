# Sugestão de carga com faixa de repetições — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada exercício ganha uma faixa de reps e um passo de carga; os campos mostram a meta de hoje e ficam verdes quando o usuário supera a última vez.

**Architecture:** A regra pura (padrões, "todas no topo", meta, verde) vai para `progressao.js`, carregado antes do `app.js` e testado em Node. O `app.js` usa a regra para os placeholders, as classes de verde e a pílula/janela de faixa. O dado novo é o campo opcional `prog` nos exercícios de rotinas e treinos.

**Tech Stack:** HTML, CSS e JavaScript puro (PWA, sem build); testes com `node --test` (Node já instalado).

**Spec:** `docs/superpowers/specs/2026-12-25-sugestao-de-carga-design.md`

## Global Constraints

- Treinos salvos não mudam de formato; só entra `prog: { min, max, inc }` opcional em exercícios. `inc` em kg.
- Grátis e offline: `progressao.js` entra no cache do service worker (`sw.js`, versão do cache sobe para `forja-v21`).
- Visual "caderno de treino": preto, roxo de ação `#7C4DFF`, fonte Archivo, sem caixa alta. Verde novo só para progresso: `--up: #3DD68C`.
- Controles da janela nova com pelo menos 44px.
- Nada é publicado (push) sem o ok do usuário.

## Review Focus

- Usuário em lb: `inc` é kg; a meta e a pílula mostram valores convertidos e arredondados (sem `2,2046…`). Teste: checagem no navegador da Task 2.
- Trocar exercício no meio do treino: a faixa antiga (ex.: barra 4–6, +5) não pode ir para o novo (ex.: polia). Esperado: a troca apaga `e.prog`. Teste: checagem da Task 3.
- Hoje com mais séries que da última vez: a série extra recebe a meta da última série de trabalho. Teste: checagem da Task 2.
- Exercício com histórico só em outra rotina: sem meta (campos como hoje), porque o progresso é separado por rotina. Teste: checagem da Task 2.
- Carga digitada menor que a meta, mas maior que a última vez: fica verde (compara com a última vez, não com a meta). Teste: `progUp` na Task 1.

---

### Task 1: Regra de progressão (`progressao.js`)

**Files:**
- Create: `progressao.js`
- Test: `tests/progressao.test.js`

**Interfaces:**
- Produces (em `window.Prog` no navegador e `module.exports` no Node):
  - `progDefault(equipment: string, kind: 'weight'|'reps') -> {min, max, inc}`
  - `progAllTop(lastSets: Array<{type?, w?, r?}>, prog) -> boolean`
  - `progTarget(p: {type?, w?, r?} | null | undefined, allTop: boolean, prog) -> {w, r} | null`
  - `progUp(s: {w?, r?}, p: {w?, r?} | null | undefined) -> {w: boolean, r: boolean}`

- [ ] **Step 1: Escrever os testes (falhando)**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../progressao.js');
const B = { min: 4, max: 6, inc: 5 };

test('padrões por equipamento', () => {
  assert.deepEqual(P.progDefault('Barra', 'weight'), { min: 4, max: 6, inc: 5 });
  assert.deepEqual(P.progDefault('Smith', 'weight'), { min: 4, max: 6, inc: 5 });
  assert.deepEqual(P.progDefault('Cabo', 'weight'), { min: 5, max: 9, inc: 10 });
  assert.deepEqual(P.progDefault('Máquina', 'weight'), { min: 5, max: 9, inc: 10 });
  assert.deepEqual(P.progDefault('Halter', 'weight'), { min: 6, max: 10, inc: 2 });
  assert.deepEqual(P.progDefault('Kettlebell', 'weight'), { min: 6, max: 10, inc: 2 });
  assert.deepEqual(P.progDefault('Anilha', 'weight'), { min: 8, max: 12, inc: 2.5 });
  assert.deepEqual(P.progDefault('Peso corporal', 'reps'), { min: 5, max: 15, inc: 0 });
  assert.deepEqual(P.progDefault('Outro', 'reps'), { min: 5, max: 15, inc: 0 });
});

test('todas no topo: só normais e até a falha contam', () => {
  const s = (type, w, r) => ({ type, w, r });
  assert.equal(P.progAllTop([s('N', 100, 6), s('N', 100, 6), s('F', 100, 6)], B), true);
  assert.equal(P.progAllTop([s('N', 100, 6), s('N', 100, 6), s('N', 100, 5)], B), false);
  assert.equal(P.progAllTop([s('W', 50, 10), s('N', 100, 6), s('N', 100, 7)], B), true);
  assert.equal(P.progAllTop([s('N', 100, 6), s('D', 80, 3)], B), true);
  assert.equal(P.progAllTop([s('W', 50, 10)], B), false);
  assert.equal(P.progAllTop([], B), false);
});

test('meta de hoje', () => {
  assert.deepEqual(P.progTarget({ type: 'N', w: 100, r: 6 }, true, B), { w: 105, r: 4 });
  assert.deepEqual(P.progTarget({ type: 'N', w: 100, r: 5 }, false, B), { w: 100, r: 6 });
  assert.deepEqual(P.progTarget({ type: 'N', w: 100, r: 6 }, false, B), { w: 100, r: 6 });
  assert.deepEqual(P.progTarget({ type: 'N', w: 100, r: 3 }, false, B), { w: 100, r: 4 });
  assert.deepEqual(P.progTarget({ type: 'W', w: 50, r: 10 }, true, B), { w: 50, r: 10 });
  assert.deepEqual(P.progTarget({ type: 'D', w: 80, r: 8 }, true, B), { w: 80, r: 8 });
  assert.deepEqual(P.progTarget({ type: 'N', w: 61.25, r: 6 }, true, { min: 4, max: 6, inc: 2.5 }), { w: 63.75, r: 4 });
  assert.deepEqual(P.progTarget({ type: 'N', w: null, r: 10 }, false, { min: 5, max: 15, inc: 0 }), { w: null, r: 11 });
  assert.deepEqual(P.progTarget({ type: 'N', w: null, r: 15 }, true, { min: 5, max: 15, inc: 0 }), { w: null, r: 15 });
  assert.deepEqual(P.progTarget({ type: 'N', w: null, r: 6 }, true, B), { w: null, r: 6 });
  assert.equal(P.progTarget(null, true, B), null);
});

test('verde: supera a última vez', () => {
  assert.deepEqual(P.progUp({ w: 105, r: 4 }, { w: 100, r: 6 }), { w: true, r: false });
  assert.deepEqual(P.progUp({ w: 100, r: 7 }, { w: 100, r: 6 }), { w: false, r: true });
  assert.deepEqual(P.progUp({ w: 102.5, r: 5 }, { w: 100, r: 6 }), { w: true, r: false });
  assert.deepEqual(P.progUp({ w: 95, r: 8 }, { w: 100, r: 6 }), { w: false, r: false });
  assert.deepEqual(P.progUp({ w: null, r: 10 }, { w: null, r: 8 }), { w: false, r: true });
  assert.deepEqual(P.progUp({ w: 61.25, r: 6 }, { w: 61.25, r: 6 }), { w: false, r: false });
  assert.deepEqual(P.progUp({ w: null, r: null }, { w: 100, r: 6 }), { w: false, r: false });
  assert.deepEqual(P.progUp({ w: 100, r: 6 }, null), { w: false, r: false });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test tests/`
Expected: FAIL com "Cannot find module '../progressao.js'".

- [ ] **Step 3: Implementar `progressao.js`**

Uma IIFE que monta o objeto e faz `if (typeof module !== 'undefined') module.exports = P; else window.Prog = P;`.
Comparações de carga arredondadas a 2 casas (`Math.round(x * 100)`). Tipos que contam para o topo: `'N'`, `'F'` ou sem tipo. Em `progTarget`, carga nula ou `inc` zero vira "só reps" (reps + 1 até o máximo; no topo fica no máximo). `progUp`: carga verde se maior; reps verdes se maiores e a carga não caiu (nula conta como igual a nula).

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test tests/`
Expected: PASS, 4 testes.

- [ ] **Step 5: Commit**

```bash
git add progressao.js tests/progressao.test.js
git commit -m "Regra de progressao dupla com testes"
```

### Task 2: Meta nos campos e verde no treino

**Files:**
- Modify: `index.html` (carregar `progressao.js` antes de `app.js`)
- Modify: `sw.js` (`progressao.js` em `ASSETS`; cache `forja-v21`)
- Modify: `app.js` (`exerciseCard`, ouvinte de `input` dos campos `w`/`r`)
- Modify: `styles.css` (token `--up`, `.cell.up`, cor da `.delta`, placeholder legível)

**Interfaces:**
- Consumes: `Prog.progDefault`, `Prog.progAllTop`, `Prog.progTarget`, `Prog.progUp` (Task 1).
- Produces: `progOf(e) -> {min, max, inc}` em `app.js` = `e.prog` ou `Prog.progDefault(EX(e.exId).equipment, EX(e.exId).kind)`.

- [ ] **Step 1: Placeholders = meta.** Em `exerciseCard` (só no treino ativo): `allTop = Prog.progAllTop(prev, progOf(e))`; para cada série, `p = prevFor(...)`; se não houver `p` e a série não for aquecimento, usar a última série de trabalho de `prev`. `t = Prog.progTarget(p, allTop, progOf(e))`; `placeholder` da carga = `inW(t.w)` e das reps = `t.r`. A coluna "Última vez" continua com `p`.
- [ ] **Step 2: Verde.** Classe `up` no campo de carga e/ou reps conforme `Prog.progUp(s, p)` na renderização; no ouvinte de `input`, recalcular e alternar `up` nos dois campos da linha, junto com a linha `delta` que já existe.
- [ ] **Step 3: CSS.** `--up: #3DD68C`; `.cell.up { color: var(--up); }`; `.delta { color: var(--up); }`; `.cell::placeholder { color: var(--muted); font-weight: 600; }` (contraste ≥ 4,5:1 sobre `#1E1E23`).
- [ ] **Step 4: Carregar e cachear.** `<script src="progressao.js"></script>` antes de `app.js`; `progressao.js` em `ASSETS`; cache `forja-v21`.
- [ ] **Step 5: Verificar no navegador (375×812).** Com uma rotina de supino reto (barra) e histórico nessa rotina:
  - 100 kg × 6, 6, 6 → placeholders 105 e 4 nas três séries.
  - 100 kg × 6, 6, 5 → placeholders 100 e 6, 6, 6.
  - Hoje com 4 séries → a quarta recebe a meta da terceira.
  - Digitar 105 → campo de carga com classe `up`; cor calculada `rgb(61, 214, 140)`.
  - Digitar 7 reps com 100 kg → campo de reps com classe `up`.
  - Mesmo exercício com histórico só em outra rotina → placeholder "0".
  - Unidade em lb → placeholder da carga sem dízima (arredondado a 2 casas).
  - `node --test tests/` continua PASS; console sem erros.
- [ ] **Step 6: Commit**

```bash
git add index.html sw.js app.js styles.css
git commit -m "Meta de hoje nos campos e verde ao superar a ultima vez"
```

### Task 3: Pílula e janela da faixa; faixa acompanha a rotina

**Files:**
- Modify: `app.js` (pílula em `exerciseCard`, ações da janela, cópias de `prog`, `routineChanges`, troca de exercício)
- Modify: `styles.css` (pílula e controles da janela)
- Modify: `LEIA-ME.md` (uma linha sobre a sugestão de carga)

**Interfaces:**
- Consumes: `progOf(e)` (Task 2), `Prog.progDefault` (Task 1).
- Produces: `progLabel(prog) -> string` ("4 a 6 reps, +5 kg"; com `inc` 0: "5 a 15 reps"; carga em `fmtW` + `unit()`).

- [ ] **Step 1: Pílula.** Em `.exactions`, depois do "Descanso": botão `restlink proglink`, `data-a="progMenu"`, `data-scope`, `data-e`, texto `progLabel(progOf(e))`.
- [ ] **Step 2: Janela "Faixa de repetições".** `A.progMenu` abre uma folha com: Mínimo e Máximo com botões − e + (1 ≤ mín ≤ máx ≤ 30); "Quando todas as séries chegarem no máximo, subir:" com chips 1, 2, 2,5, 5, 10 kg e "Só reps" (0); botões "Usar padrão" (apaga `e.prog`) e "Salvar" (grava `e.prog`). Treino ativo: `save(); render()`; rascunho de rotina ou treino: `rerenderTopModal()`.
- [ ] **Step 3: A faixa acompanha a rotina.** Copiar `prog` em `A.startRoutine`, na atualização da rotina em `finishWorkout`, em "Repetir este treino" e "Salvar como rotina". Em `routineChanges`, quando o `prog` de um exercício casado mudar, incluir `{ kind: 'mod', text: '<nome>: faixa <progLabel>' }`.
- [ ] **Step 4: Troca de exercício apaga a faixa.** Em "Trocar exercício" (`A.exMenu`), `delete e.prog`.
- [ ] **Step 5: LEIA-ME.** Uma linha: "Sugestão de carga: faixa de reps por exercício; a meta de hoje aparece nos campos e o número fica verde quando você supera a última vez."
- [ ] **Step 6: Verificar no navegador (375×812).**
  - Supino mostra "4 a 6 reps, +5 kg"; uma polia mostra "5 a 9 reps, +10 kg".
  - Mudar para 5 a 8, +5 kg → a pílula muda e as metas usam a faixa nova.
  - Concluir → a lista de mudanças mostra "Supino reto (barra): faixa 5 a 8 reps, +5 kg"; confirmar → a rotina guarda o `prog`; começar de novo → a pílula mostra 5 a 8.
  - Trocar o supino por uma polia → a pílula mostra o padrão da polia.
  - Botões da janela com pelo menos 44px; console sem erros; `node --test tests/` PASS.
- [ ] **Step 7: Commit**

```bash
git add app.js styles.css LEIA-ME.md
git commit -m "Faixa de repeticoes por exercicio na rotina, com janela para editar"
```
