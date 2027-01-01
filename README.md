# Reencanto

**Encontre o cliente insatisfeito antes que ele reclame.** Um agente de IA que lê as reclamações de uma loja virtual, acha a causa em comum, avisa quem teve o mesmo problema e ficou calado, e impede o erro de voltar.

**Aplicativo:** https://epifanioian.github.io/reencanto/ · [Guia do site](https://epifanioian.github.io/reencanto/#guia), que visita e explica cada parte · [O que a IA errou, e o que mudou](https://epifanioian.github.io/reencanto/como-fiz.html) · [Detalhes](DETALHES.md)

**Use agora, sem login:** o [Conferidor de anúncio](https://epifanioian.github.io/reencanto/#conferir) lê o texto de um anúncio, lista o que ele promete e mostra o que a loja não vai entregar. Em [Provas](https://epifanioian.github.io/reencanto/#testes), dá para testar a IA com uma reclamação sua.

Projeto individual de demonstração. O exemplo usa dados fictícios, e o método foi testado em pedidos reais de uma base pública.

## O problema
Uma falha atinge muitos clientes, e poucos reclamam. Cada queixa é tratada como se fosse única, e quem ficou calado só é descoberto quando reclama.

**No exemplo:** o anúncio promete 2 capinhas, e o cadastro do kit manda separar 1. No sistema, tudo consta como entregue. Só 11 de 24 clientes reclamaram.

## Para quem
O setor de Mediação de uma loja virtual: a pessoa entre o cliente e os setores. Ela decide o que tem risco, escolhe a solução e acompanha até o cliente ter resposta. A fila dela vem ordenada por sinais de que o caso pode virar processo, com o que o Código de Defesa do Consumidor permite exigir em cada um.

## O que o agente faz

| Etapa | Quem faz | O que acontece no exemplo |
| --- | --- | --- |
| **Lê** | IA, conferida pelo código | 40 mensagens, lidas duas vezes. 38 com prova e 2 em dúvida |
| **Junta** | Código | 23 queixas vêm de 2 causas: uma oferta e uma rota |
| **Confirma** | Código | Pergunta a 3 clientes de cada grupo, e a ninguém de fora dele. 4 confirmam a falha |
| **Age** | Código | Responde a 35 clientes e transforma 72 problemas em 6 casos, um pedido por setor |
| **Previne** | Código | Testa 9 regras no histórico e acha 2 ofertas com o mesmo erro, que ainda não começaram |
| **Decide** | Mediação | 3 aprovações: dois avisos e uma trava |

O canal de mensagens é simulado: nada sai de verdade.

### Onde ele se conecta
Nos canais que a loja já tem: site (chat e aba de reclamações), WhatsApp, e-mail e SAC, Reclame Aqui, marketplaces e Consumidor.gov.br. Nos dois lugares públicos, quem responde é a Mediação. A tela Conexões diz o que cada canal exige e o que existe hoje: nenhum canal real está ligado.

### A trava
É uma conferência antes de publicar uma oferta. O anúncio promete 2, o cadastro manda separar 1, e a oferta não entra no ar. **Não cria trabalho para a Mediação:** a oferta barrada volta para o Cadastro, e a Mediação só aprova a trava, uma vez.

### Menos processos
A tela da Mediação tem uma conta de quantos processos dá para evitar por mês e quanto isso vale, já descontado o trabalho da equipe. **É uma conta com suposições à vista, e não um resultado medido:** o projeto não tem dados de processos.

### Onde ele para
Os limites ficam em código (`agente.js`), e não no texto dado à IA.
- **Faz sozinho:** ler, cruzar, perguntar, abrir caso e dar a primeira resposta, que nunca promete nada.
- **Espera aprovação:** avisar quem não reclamou e ligar uma trava.
- **Nunca faz:** reembolso, troca, nota fiscal ou mudança de cadastro.

## Funciona com pedidos de verdade?
Testei a busca de causas em 99 mil pedidos reais de uma base pública brasileira. O método foi fechado com os pedidos de 2017, e os de 2018 foram abertos uma única vez. A verdade vem do registro de entrega e das notas dos clientes, e não de um gabarito escrito por IA.

| Problema | Pessoas na lista | Tiveram o problema | Outros pedidos do mesmo dia |
| --- | --- | --- | --- |
| Pedido não chegou | 163 | **52%** | 30% |
| Produto com defeito | 76 | **38%** | 15% |
| Nota fiscal | 31 | **32%** | 16% |
| Produto errado | 14 | **50%** | 14% |
| Entrega incompleta | 194 | 25% | 27%, e aqui não ajudou |

O teste também mudou o projeto: mostrou que um grupo com poucas queixas pode passar na estatística sem ter falha nenhuma. Como foi feito, o que não prova e a fonte dos dados estão em [reais/LEIA.md](reais/LEIA.md).

## Outros resultados

| O que foi medido | Resultado |
| --- | --- |
| **Prova cega da IA:** 40 mensagens novas, medidas uma única vez | as 32 claras certas, as 8 ambíguas para uma pessoa, **0 erradas** |
| As mesmas 40, com regras escritas com capricho, sem IA | 7 certas, 26 para uma pessoa, 7 erradas |
| 30 comentários reais de pedidos não entregues | a IA entendeu “não recebi” em 23, e as regras em 13 |
| 60 mensagens difíceis, também usadas para corrigir o verificador | 50 certas, 10 para uma pessoa, **0 erradas**. Regras: 25 erradas |
| Reclamações do exemplo que chegaram depois do dia do alerta | 9 de 23, todas de clientes que já estavam na lista |
| Prova cega do agente, em 3.000 lotes sorteados sem falha | **nenhum** aviso por engano. Avisando no primeiro sinal, seriam 122 lotes com engano |
| O preço de perguntar antes, com 1.000 pedidos | 57% avisados antes de reclamar, contra 66% sem perguntar |

**Onde a IA não faz diferença:** nas 40 mensagens do exemplo, regras sem IA empatam com ela. A vantagem aparece quando o cliente escreve de um jeito novo.

O projeto tem **115 testes automáticos**.

## Como a IA é conferida
1. Ela cita o trecho que prova cada leitura, e o código recusa o que não existe na mensagem.
2. Ela lê duas vezes. Só vale o que se repete.
3. Ela pode dizer que não sabe. Aí o agente pergunta ao cliente.
4. Ordem escrita por um cliente não aprova nada.

Exemplos do que deu errado e do que mudou estão em [O que a IA errou](https://epifanioian.github.io/reencanto/como-fiz.html).

## Rodar
```
node testes.js               # sem dependências
node servidor.js             # página, banco de dados e sistemas simulados em http://localhost:3000
node servidor.js --piloto    # o agente trabalha a cada 30 segundos, mesmo com a página fechada
```
Precisa do Node 22.13 ou mais novo. Também dá para só abrir o `index.html`.

Para ligar uma IA no servidor, informe `IA_CHAVE` e `IA_MODELO`. Com `IA_FORMATO` e `IA_URL`, serve um proxy da empresa.

**Por dentro:** HTML, CSS e JavaScript puros. O servidor é opcional, em Node, com SQLite, uma loja simulada em GraphQL e três sistemas simulados em REST.

## Com dados reais
Cada sistema tem um conector em `api/conectores.js`, e o canal de mensagens fica em `canal.js`. Trocar um sistema simulado por um real muda só esse arquivo. Por arquivo, bastam pedidos e mensagens em CSV.

**Como eu colocaria em uma loja:**
1. **Duas semanas em modo "só prepara".** O agente trabalha, a equipe atende como sempre, e os dois resultados são comparados.
2. **Medir:** quantos alertas eram reais, quantos clientes teriam sido avisados antes e quanto tempo a equipe poupou.
3. **Liberar aos poucos:** primeiro as perguntas, depois a primeira resposta, e por último avisos a grupos pequenos.

## Limites
- Nunca foi usado em uma loja. No exemplo, os pedidos, as mensagens e os defeitos foram criados para o projeto.
- Nos pedidos reais, foram só 35 alertas em 8 meses, e os comentários foram lidos sem IA.
- A prova cega e o gabarito dela foram escritos por IA. Os comentários reais foram comparados com o registro de entrega, e não com a leitura de uma pessoa.
- Ter algo em comum é pista, e não prova. Em lotes pequenos, o agente costuma ficar calado.
- O exemplo mostra uma leitura real da IA, gravada em 29/12/2026. Ao vivo, o site lê só o anúncio e a mensagem que o visitante escreve, com outra IA (Gemini, no plano grátis) e um limite por dia.

A lista completa está em [DETALHES.md](DETALHES.md).
