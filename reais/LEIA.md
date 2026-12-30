# Prova com pedidos reais

## De onde vêm os dados
Brazilian E-Commerce Public Dataset by Olist: 99.441 pedidos feitos em lojas brasileiras entre 2016 e 2018, sem os nomes dos clientes. Os nomes de loja nos comentários já vêm trocados por nomes inventados.

- Fonte: https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce
- Licença: CC BY-NC-SA 4.0. Os comentários em `reais.js` seguem a mesma licença.

Os arquivos da base não ficam neste projeto. Baixe os CSV na fonte e rode:

```
node --max-old-space-size=5000 reais/medir.js pasta-dos-csv
```

## Como a prova foi feita
1. **2017 serviu para fechar o método.** Ele mostrou um erro: um grupo com só 5% de clientes reclamando passava no teste estatístico, e os outros clientes estavam bem. Desde então, pelo menos 10% do grupo precisa ter reclamado.
2. **2018 foi aberto uma única vez**, de janeiro a agosto, com o método já fechado.
3. **A análise é refeita dia a dia**, só com o que já se sabia em cada dia.
4. **A verdade vem do registro**, e não de um gabarito escrito por IA. Para atraso, é a data de entrega. Para os outros problemas, é a nota 1 ou 2 dada depois.
5. **A comparação é com pedidos do mesmo dia que não estavam no grupo.** No atraso, só entram pedidos ainda dentro do prazo, comparados com outros à mesma distância do prazo.
6. **Os comentários foram lidos sem IA**, pelas regras de `regras.js`, que nunca viram essa base.

## Resultado em 2018

| Problema | Alertas | Pessoas na lista | Tiveram o problema | Fora do grupo |
| --- | --- | --- | --- | --- |
| Pedido não chegou | 12 | 163 | **52%** | 30% |
| Produto com defeito | 9 | 76 | **38%** | 15% |
| Nota fiscal | 2 | 31 | **32%** | 16% |
| Produto errado | 3 | 14 | **50%** | 14% |
| Entrega incompleta | 9 | 194 | 25% | 27% |

**Um caso:** em 2 de abril de 2018, 22 de 194 pedidos para o Ceará tinham queixa de falta de entrega. A lista apontou 91 pessoas que ainda estavam dentro do prazo. Destas, 55% receberam com atraso. Fora do grupo, foram 27%.

**Se toda queixa de falta de entrega fosse entendida**, a lista teria 2.466 pessoas, com 28% de atraso contra 19%. Ler melhor alcança mais gente, com um sinal mais fraco.

## E a leitura, com IA?
A IA leu 60 comentários reais, sorteados entre os de nota 1 e 2 de 2018. Em 30 pedidos não entregues, entendeu “não recebi” em 23. As regras entenderam 13. O resultado completo está em `prova.js`.

## O que isto não prova
- **Entrega incompleta não funcionou.** Quem estava na lista não teve mais problema que os outros.
- São só 35 alertas em 8 meses, e alguns grupos são pequenos.
- Nota baixa pode ter outro motivo.
- Ninguém perguntou nada a esses clientes. A etapa de confirmar com 3 não entra nestes números.
- É a base de um mercado com muitos vendedores. Uma loja só pode ser diferente.
