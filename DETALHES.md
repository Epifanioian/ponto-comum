# Reencanto: detalhes

O resumo está no `README.md`. Aqui ficam as regras, os limites e as medições completas.

## A ideia central: quem mais foi afetado?
1. A IA lê as mensagens e identifica o problema de cada uma, com o trecho que o prova.
2. `alcance.js` procura o que as reclamações têm em comum: oferta, canal, produto, transportadora, destino e dia de envio, sozinhos ou em pares.
3. Um grupo só vira alerta com 3 reclamações ou mais, pelo menos 10% do grupo reclamando, taxa 3 vezes maior que a do resto do lote e teste hipergeométrico abaixo de 5%, corrigido pelo número de grupos testados.
4. A ferramenta lista quem está no grupo e não reclamou, e prepara um aviso que fala em possibilidade e não promete nada.
5. O agente pergunta primeiro a 3 clientes do grupo. Quem está fora do grupo não recebe pergunta nem aviso, e há um teste para isso. No exemplo, são 117 pedidos analisados, 24 na oferta e 3 consultados. Dois problemas confirmados liberam o aviso, nenhum descarta o alerta, e resposta dividida ou silêncio pede mais 3.
6. O agente abre o caso. A Mediação escolhe quem recebe e aprova o aviso.

## O exemplo principal: uma oferta montada errado
O anúncio promete 2 capinhas, e o cadastro do kit manda separar 1. No sistema, todos os pedidos constam como entregues, então nenhum rastreio mostra a falha. Só 11 de 24 clientes reclamaram.

A ferramenta junta as 11 queixas pela oferta, lista os outros 12 e compara os dois cadastros: **o anúncio promete 2, e o cadastro manda separar 1**. Essa comparação usa o arquivo opcional `ofertas.csv` e a coluna opcional `oferta` em `pedidos.csv`. O segundo exemplo é uma rota atrasada.

A linha do tempo refaz a análise dia a dia e mostra quando o alerta sairia. Ela precisa da coluna opcional `data` em `mensagens.csv` e usa a situação de entrega atual, porque o lote não guarda o histórico.

**Prova:** em "Provas", dois sorteios escondem falhas em lotes simulados. Resultados com 100 lotes por linha:

| Pedidos no lote | Achou, numa análise só | Achou, em 10 dias | Já estava na lista ao reclamar | Alarme falso em 10 dias | O mesmo, após confirmar com 3 |
| --- | --- | --- | --- | --- | --- |
| 300 | 14% | 69% | 26% | 6% | 0% |
| 1.000 | 53% | 100% | 66% | 6% | 0% |
| 3.000 | 95% | 100% | 70% | 3% | 0% |

Numa análise só, 25% dos afetados já reclamaram. Em 10 dias, 60% reclamam aos poucos. Por isso as duas colunas "Achou" não se comparam diretamente. São lotes sorteados, e não dados reais, e todos os clientes consultados respondem a verdade.

**O que a confirmação faz:** derruba o alarme falso. O acerto dos avisos melhora pouco, porque nem todo pedido do grupo é afetado, e isso ela não resolve.

**Prova cega do agente:** 1.000 lotes por tamanho, com sementes nunca usadas, rodada uma única vez depois que o método foi fechado. Os consultados que não respondem são 30%.

| Pedidos no lote | Avisados antes de reclamar: agente | O mesmo, avisando no primeiro sinal | Avisos para afetados: agente | O mesmo, no primeiro sinal | Lotes sem falha com aviso por engano: agente | O mesmo, no primeiro sinal |
| --- | --- | --- | --- | --- | --- | --- |
| 300 | 21% | 26% | 63% | 48% | 0 de 1.000 | 45 de 1.000 |
| 1.000 | 57% | 66% | 66% | 59% | 0 de 1.000 | 61 de 1.000 |
| 3.000 | 58% | 71% | 66% | 66% | 0 de 1.000 | 16 de 1.000 |

A tabela é da versão atual, com o mínimo de 10%. Quando essa regra entrou, a prova foi refeita com sementes novas. Perguntar antes tem um preço: menos gente é avisada a tempo. A escolha foi não incomodar por engano.

## O agente
`agente.js` recebe o que os outros arquivos calcularam e monta um plano: etapas feitas, mensagens, casos e decisões que esperam uma pessoa. A página ou o servidor aplica o plano. Com os mesmos dados, o plano é sempre o mesmo.

**Três níveis, definidos em código:**

| Nível | Ações |
| --- | --- |
| Faz sozinho | Ler, cruzar registros, abrir caso, mandar pedido ao setor, dar a primeira resposta sem prometer nada, perguntar a até 6 clientes por alerta |
| Prepara e espera aprovação | Avisar quem ainda não reclamou, ligar uma trava |
| Nunca faz | Reembolsar, trocar, reenviar, cancelar ou emitir nota, mudar o cadastro da oferta |

- **Três modos** em Ajustes: só prepara, pergunta sozinho (padrão) e avisa grupos de até 20 clientes depois de 2 confirmações.
- **Última conferência:** toda mensagem montada pelo agente passa por um filtro que barra promessa, link e número sem origem.
- **Um cliente nunca recebe duas mensagens seguidas** sem ter respondido.
- **A pergunta é fechada** (1 para sim, 2 para não), então o código entende a resposta sem IA.
- **A aprovação vale para a lista que a pessoa viu.** Quem entra no grupo depois vira uma nova decisão.
- **Um pedido por setor**, e não um por problema: no exemplo, 72 problemas viram 6 casos.
- **A trava é proposta sem ninguém explicar a causa:** o agente testa todas as combinações de campo e comparação no histórico e escolhe a que pega o erro sem acusar oferta certa.
- **Dá para desfazer** o que ele fez. O que uma pessoa abriu continua.

**Canal simulado:** `canal.js` guarda o que seria enviado e devolve respostas de clientes fictícios. Nenhuma mensagem sai. Com um lote próprio, não há canal, e o agente deixa tudo pronto para copiar.

**Pergunte ao agente:** a IA escolhe entre 7 ferramentas de consulta, em até 4 passos. Ela não muda nada. O código recusa resposta com número ou pedido que não apareceu nas consultas, resposta sem consulta e resposta que diz ter feito uma ação. Depois de duas recusas, a tela diz que não conseguiu responder.

**No servidor:** `node servidor.js --piloto` roda o mesmo agente a cada 30 segundos, com a página fechada. Ele lê só as mensagens novas e assina os casos no histórico como "Agente".

## Do alerta ao fim do caso
1. **Confirmar** com 3 clientes.
2. **Avisar** os outros. No exemplo, o aviso vai para o canal simulado. Com dados próprios, o texto é copiado ou baixado em CSV.
3. **Corrigir a causa:** um pedido pronto vai para o responsável, com os números e o que verificar.
4. **Dividir em tarefas:** o caso vira tarefas para Atendimento, Loja virtual, Cadastro e Expedição, em um quadro com "A fazer", "Fazendo" e "Feito".
5. **Acompanhar:** o caso só fecha com todas as tarefas feitas, e mostra quem do grupo reclamou depois da abertura.

## Mediação: a pessoa entre o cliente e os setores
O mediador é alguém da empresa, com autonomia para resolver. Não é o mediador imparcial da Lei 13.140/2015. Ele aprova avisos e travas, escolhe a solução dos casos fora dos grupos e acompanha as tarefas dos setores. Os casos que ele aprova ficam com o nome dele.

**A fila** (`mediacao.js`, sem IA) tem um item por causa em comum e um por cliente fora dos grupos. A ordem é uma soma de sinais, sempre à vista:

| Sinal | Pontos |
| --- | --- |
| Fala em Procon, advogado, processo ou reclamação pública | 3 |
| Espera há 30 dias ou mais | 3 |
| Espera de 7 a 29 dias | 1 |
| O que foi prometido não foi cumprido | 1 |
| Escreveu mais de uma vez | 1 |
| O mesmo erro pode atingir 3 clientes ou mais | 1 |

Com 3 pontos, o risco é alto. Com 2, é médio. Os pontos foram escolhidos, e não medidos: isto é uma ordem de atendimento, e não a chance de um processo.

**O que o cliente pode exigir** é um resumo dos arts. 18, 35, 42 e 49 do [Código de Defesa do Consumidor](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm). Serve para orientar a conversa e não substitui a análise do jurídico.

**A conta dos processos.** Do lote vêm duas taxas: a parte das reclamações que chegou depois do dia do alerta (9 de 40) e quantos itens passam pela Mediação (13 em 40 mensagens). O resto é suposição, e a pessoa troca:

```
avisados antes = reclamações por mês × 9/40
processos evitados = avisados × parte que fica satisfeita × parte que viraria processo
saldo = processos × custo de um processo − horas da Mediação × custo da hora
```

Com os valores iniciais (1.000 reclamações, 80% satisfeitos, 2% viram processo, R$ 3.000 por processo, 10 minutos por item e R$ 40 por hora), são 3,6 processos e R$ 8.600 por mês. Só os 80% têm uma referência externa: no Consumidor.gov.br, [cerca de 80% das queixas de comércio eletrônico foram resolvidas em 2025](https://consumidormoderno.com.br/ricardo-morishita-senacon-ia-atendimento-consumidor/).

## Conexões: onde o agente se liga
O agente lê os canais que a loja já tem. A lista fica em `mediacao.js` e aparece no Início e na tela Conexões, com o que cada canal exige e o que existe hoje. O melhor começo é o site da loja, porque a reclamação já chega com o número do pedido. No Reclame Aqui e no Consumidor.gov.br, quem responde é a Mediação.

## A trava: o mesmo erro não passa duas vezes
**Em uma frase:** antes de publicar, a trava compara o que o anúncio promete com o que o cadastro manda separar, e a oferta com diferença não entra no ar.

Em software, todo erro corrigido ganha um teste, para não voltar. A trava leva essa prática para as ofertas de uma loja.

1. Quem corrigiu a falha escreve o que aconteceu: "o kit foi cadastrado com 1 capinha, e a página vende 2".
2. A IA traduz o texto para uma regra simples, com campo, comparação e trecho que a justifica. Ela não vê os números das ofertas. Se a explicação for vaga, ela não adivinha e devolve uma pergunta.
3. O código testa a regra no histórico. Ela precisa pegar o erro que já aconteceu e não acusar nenhuma oferta que vende sem problema. A regra recusada volta para a IA uma vez.
4. A Mediação liga a trava, que passa a conferir todas as ofertas, inclusive as que ainda não começaram.

**Isso dá mais trabalho à Mediação?** Não, com uma condição: a oferta barrada volta direto para o Cadastro. No exemplo, são 4 ofertas novas conferidas, 2 barradas, 2 correções do Cadastro e nenhuma tarefa nova da Mediação. Sem a trava, o erro iria para os clientes: da última vez, 11 de 24 reclamaram, e cada reclamação cai na fila.

**No exemplo:** a regra da quantidade pega o caso de origem, acusa 0 de 4 ofertas certas e acha 2 ofertas com o mesmo erro, que começam em janeiro e não têm nenhum pedido. A regra "prazo igual" também pegaria o caso, mas acusaria as 4 ofertas certas, e por isso é recusada.

**Limites da trava:** oferta "certa" é a que tem 5 pedidos ou mais e nenhum alerta. O exemplo tem só 4, então a prova é fraca, e a tela avisa. A trava só compara campos que existem no anúncio e no cadastro. A loja simulada consulta a trava antes de publicar, na própria página ou pelo servidor. Nenhuma loja real foi ligada. Não serve para falha de rota, que não nasce de um cadastro.

## Regiões: onde a falha nasce, e por onde ela só passa
O mapa em relevo marca cada estado com o número de pedidos com reclamação. Quanto mais curvas em volta, mais reclamações. Ao passar o mouse, o estado se ergue, e a tela diz o que está acontecendo e quais regiões estão envolvidas, e liga os estados com a mesma causa.

- **A falha é da rota:** em Pernambuco, 12 de 26 pedidos têm reclamação, e a causa está só ali.
- **A falha só passa por ali:** a oferta montada errado aparece em 5 estados. O problema não é de nenhum deles.
- **Muitos pedidos trazem muitas reclamações.** Por isso, a tela compara a proporção do estado com a do resto do país.

O relevo e os contornos são do Natural Earth, de domínio público, simplificados. Uma versão com cor lisa e siglas chegou a ser feita e testada, e o autor preferiu o relevo.

## Notas: onde a nota se perde

A mesma ideia das reclamações vale para a nota fiscal: uma nota errada quase nunca é só uma. A tela mostra o caminho da nota em quatro etapas (cadastro, emissão, cancelamento e devolução), com uma folha para cada caso. No exemplo são 22 casos, e 3 causas em comum explicam 14 deles.

Ao clicar em uma folha, a tela compara os dois lados do mesmo fato, como o que o pedido diz e o que a nota diz, e indica o documento que corrige. Abaixo ficam as mudanças que evitam os próximos erros, os prazos de cancelamento e a virada das alíquotas para 2027. As etapas e o setor sugerido são regras fixas em `origem.js`, sem IA. "Causa em comum" é uma pista, e o fiscal confirma a correção.

As alíquotas de 2027 foram conferidas em 29/12/2026: CBS de 10,4% (referência de 10,5% da Resolução do Senado 61/2026, menos 0,1 ponto) e IBS de 0,05% estadual e 0,05% municipal.

## Conferidor de anúncio
Na tela Travas, a pessoa cola o texto de um anúncio. A IA lista os itens, os brindes e as condições, como prazo e frete. A pessoa confirma a lista e informa o que o estoque separa. O código compara e diz se pode publicar.

- **A IA só lista.** Cada item precisa de um trecho que existe no anúncio, e a quantidade precisa estar no trecho. O que não passa volta uma vez. O que ainda assim não passa fica fora da lista e vira aviso.
- **Contra esquecimento:** um trecho citado não revela o que a IA deixou de listar. Por isso o código também procura. Frete grátis e prazo que a IA não listou entram na lista, com a marca "achado pelo código". Brinde esquecido vira aviso.
- **Promessa vaga**, como "brinde surpresa", não vira item. Ela aparece em "O que pede atenção".
- **Campo vazio nunca passa.** Enquanto falta uma informação, a tela não diz que pode publicar.
- **Sem IA, também funciona:** a pessoa preenche a lista à mão, e a comparação é a mesma.
- **Privacidade:** o site não guarda o texto do anúncio. Ele vai para a IA do Google, que no plano grátis pode usar o que recebe para melhorar os produtos dela. Por isso, cole só texto que será público, sem dado de cliente. O navegador guarda só dois números: quantos anúncios foram conferidos e quantos tinham promessa descoberta.
- **Número que o texto não diz**, como em "compre 1, leve outro", vira pergunta. A IA sugere a quantidade, e a pessoa confirma.
- **Prova, em 01/01/2027:** o Gemini leu 30 anúncios inventados, com o gabarito escrito antes de cada leitura. Em 22, a lista saiu igual ao gabarito e sem aviso. Nos outros 8, o conferidor parou e avisou: 5 eram vagos de propósito, e nos outros 3 a cautela foi maior do que a necessária. Nenhuma lista errada passou sem aviso. As respostas estão em `anuncio-prova.js`, e `node testes.js --anuncios` refaz a conta.
- **O que a prova mudou:** a IA leu quase tudo certo na primeira vez. Quem errava era o verificador, que recusava leituras boas: "garantia de 1 ano" (a IA calculou 365 dias), "24h" (a IA disse 1 dia) e "2 pães" (o nome no singular é "pão"). Três mudanças corrigiram isso, sem mexer na pergunta para a IA.
- **Limites da prova:** os anúncios foram escritos por IA, e as correções foram feitas depois de ver as 30 leituras. O resultado, portanto, não é uma prova cega. Falta medir com anúncios reais. Em uma das tentativas, o serviço do Google não respondeu, e o anúncio foi lido depois.

## Teste da IA pelo visitante
Na tela Provas, o visitante escreve uma reclamação, e a IA lê na hora. O site não guarda a chave: ele manda a mensagem a um script do Google, que tem a chave nas propriedades e chama o Gemini, no plano grátis.

- **Mesma conferência:** a pergunta é igual à do site, e um teste compara as duas. O verificador recusa a leitura sem trecho, e a IA tem uma segunda chance.
- **Para que serve a IA:** o resultado mostra também o que as regras de palavras de `regras.js` entenderiam da mesma frase. Quando as duas acertam, a tela diz que a IA não fez diferença.
- **Contra abuso:** o script monta a pergunta sozinho, aceita só mensagens curtas, devolve só os campos conhecidos e tem teto por minuto e por dia.
- **Privacidade:** e-mail, telefone, CPF e CNPJ são trocados antes de sair do navegador. A tela pede só dados inventados, porque o plano grátis permite ao Google usar os textos para melhorar os produtos dele.
- **Erro já visto:** em 01/01/2027, com “Chegou, mas sei lá, não era bem isso”, o Gemini respondeu “produto errado” em vez de ter dúvida. O verificador aceitou, porque o trecho existe. Citar um trecho prova a origem, e não o sentido.
- **Limite:** aqui a IA lê uma vez, e não duas. Os resultados das provas valem para a IA usada nelas, e não para o Gemini.

Sem endereço em `ia-site.js`, a caixa não aparece.

## Início e Agente
O Início é sempre a mesma tela de quando a pessoa entra, antes ou depois de o agente trabalhar. Os números dele saem só dos registros da loja, sem as mensagens. O que o agente fez, as decisões em aberto e as perguntas ficam na tela Agente. Quem volta ao site entra pelo Início, e o que já foi lido e decidido continua guardado.

## Guia do site
O botão "Guia", no alto de todas as telas, visita as 12 telas em 19 paradas. Cada parada destaca uma parte, diz para que serve, mostra o caso do lote aberto e sugere o que experimentar. Ele abre na tela em que a pessoa está, acompanha quem muda de tela pelo menu e não aprova nada por ninguém. O endereço com `#guia` no fim já abre o site com o guia.

## Ver em 1 minuto
No Início, o botão "Ver em 1 minuto" passa por sete passos: leitura, mapa, regiões, trabalho do agente, decisões, correção da causa e trava. Usa a leitura gravada da IA e não aprova nada por você.

## Integração com os sistemas
`node servidor.js` abre a página em `http://localhost:3000`. Em Ajustes, o botão "Buscar dos sistemas simulados" monta o lote sem arquivos:

| Sistema | Tipo | O que traz | Se ficar fora do ar |
| --- | --- | --- | --- |
| Loja virtual | GraphQL, com paginação | Pedidos e quantidade anunciada em cada oferta | O lote não é montado |
| Atendimento | REST | Mensagens dos clientes | O lote não é montado |
| ERP | REST | Quantidade que o kit manda separar | Segue, sem comparar anúncio e cadastro |
| Transportadora | REST | Transportadora, destino e data de envio | Segue, sem achar falha de rota |

- `api/buscar.js` tem tempo limite e até 3 tentativas. Repete queda de rede, erro 429 e erro 5xx. Não repete os outros erros 4xx.
- `api/conectores.js` tem um conector por sistema. Para ligar um sistema real, troca-se só o conector dele.
- `api/simuladores.js` são os quatro sistemas **simulados**, com dados fictícios. O ERP falha na primeira chamada, de propósito.
- As chaves ficam em variáveis de ambiente do servidor e não vão para o navegador.

Nenhum sistema real foi ligado até agora. Os formatos das respostas foram inventados para o teste.

## Banco de dados e trabalho em equipe
Com `node servidor.js`, os casos, as tarefas e as travas ficam em `ponto-comum.db`, um arquivo SQLite. O banco já vem no Node 22.13 ou mais novo, e não há nada para instalar. Em um Node mais antigo, a página abre e salva só no navegador.

- **Duas pessoas no mesmo caso:** cada mudança leva a versão que a pessoa estava vendo. Se outra mudou antes, o servidor recusa, e a tela mostra a versão atual.
- **Histórico:** quem escreve é o servidor, comparando o antes e o depois. A mudança e o registro entram juntos, ou nenhum entra.
- **Regra no servidor:** o caso não fecha com tarefa pendente, mesmo que a tela tente.
- **Servidor fora do ar:** a mudança fica no navegador e é enviada quando ele volta.
- **Recomeçar do zero:** pare o servidor e apague os arquivos `ponto-comum.db*`.

## A porta: a loja pergunta antes de publicar
1. A loja recebe o pedido de publicar uma oferta e chama `POST /api/ofertas/conferir`, com uma chave própria.
2. O servidor busca o cadastro no ERP e aplica as travas ligadas. A loja só conhece o anúncio, e o ERP só conhece o cadastro. Só aqui os dois se encontram.
3. Se a resposta for não, a oferta não entra no ar, e a loja recebe o motivo.

Na dúvida, não publica: se o ERP ou o Reencanto não responder, a oferta continua em rascunho.

**Para ver:** em Travas, ligue a trava do exemplo e tente publicar "Leve 3, pague 2". Ela é recusada. Clique em "Acertar no ERP" e publique de novo. Sem nenhuma trava ligada, a mesma oferta entraria no ar com o erro. A loja e o ERP simulados voltam ao início quando o servidor reinicia.

**Limites:** não há login, então o nome no histórico é o que a pessoa digitou. O servidor só aceita acesso do próprio computador. Para uma equipe usar de verdade, faltam hospedagem, login e permissões.

## Usar com os seus dados
- Bastam `pedidos.csv` e `mensagens.csv`. Em pedidos, as colunas `transportadora`, `uf`, `envio`, `vendedor` e `origem` são opcionais e dão mais pistas.
- XML de nota, CT-e, repasses e devoluções são opcionais. Eles acrescentam a conciliação.
- Mensagens novas entram no lote atual, e só elas vão para a IA. Ao trocar o lote, as leituras das mensagens repetidas são mantidas.
- Sem o servidor, o trabalho fica salvo no navegador. Em Ajustes, dá para apagar tudo.
- Os limites do alerta (mínimo de reclamações e chance de coincidência) também ficam em Ajustes.

O cruzamento de documentos abaixo fornece os dados e resolve cada caso.

## Como funciona
1. `concilia.js` cruza os registros e calcula o valor de cada divergência. Sem IA.
2. Agrupa os casos e procura o que têm em comum, como canal e produto.
3. A IA lê cada mensagem duas vezes, em ordens diferentes, e cita o trecho literal que justifica cada problema.
4. O código recusa trecho inexistente, número fora do trecho, negação cortada e ordem usada como prova. As recusadas voltam para a IA uma única vez.
5. Dúvida, recusa repetida ou discordância entre as leituras vai para uma pessoa. As decisões dela viram exemplo para as próximas leituras.
6. As leituras aceitas são comparadas com os registros e revelam problemas novos.
7. A IA escreve o aviso. O código recusa número sem origem, canal de fora e acusação sem base, e monta a lista de casos.
8. Uma pessoa aprova e abre um caso com responsável e prazo.

## Caminho de correção
Para cada nota com problema, o código indica a saída, mostra os campos do documento, o que falta confirmar e por que os outros caminhos não servem. A IA não participa da escolha.

| Situação | A mercadoria saiu | Caminho |
| --- | --- | --- |
| Pedido cancelado ou nota em dobro | Não | Cancelar em 24 h; no Ceará, pedido fora do prazo até 720 h; depois, nota de estorno |
| Nota menor que o pedido | Sim | Nota complementar |
| Nota maior que o pedido | Sim | Nota de crédito, tipo 04 |
| Pedido cancelado, mercadoria recusada na entrega | Sim | Nota de crédito, tipo 03 |
| Produto devolvido | Sim | Nota de entrada da devolução, ou nota do cliente contribuinte |
| Erro de campo sem efeito no imposto | Sim | Carta de correção |
| Voltou mais do que a nota de devolução diz | Sim | Nota de devolução da diferença |
| Nota devolve mais do que voltou | Sim | Setor fiscal decide |
| Nota de devolução sem produto de volta | Não voltou | Cancelar ou estornar a nota |
| Sem informação de saída | ? | A ferramenta pergunta |

Fontes: Ajuste SINIEF 07/05 (cancelamento e carta de correção), Ajuste SINIEF 49/2025 (nota de crédito, obrigatória a partir de 01/01/2027) e IN SEFAZ-CE 54/2020 (720 horas e estorno). A IN foi lida em republicação de terceiro: conferir na SEFAZ-CE se continua em vigor. O fiscal confirma toda indicação.

## Devolução produto a produto
O código compara o que foi vendido, o que voltou e o que a nota de devolução registra. Acusa quantidade a mais ou a menos, valor fora da proporção da nota original, produto estranho, CFOP que não corresponde à venda e alíquota de ICMS diferente da original. O valor esperado é proporcional ao da nota, com desconto e sem frete.

A quantidade que voltou vem das colunas opcionais `cod` e `qtd` de `devolucoes.csv`. Sem elas, a comparação usa só as duas notas.

Notas complementares, de crédito e de estorno entram na conta. Depois de emitida a correção certa, a divergência some no próximo lote.

## Cadastro, virada para 2027 e frete
- **Cadastro:** o mesmo produto deveria sair com o mesmo NCM, origem, tipo de venda e ICMS por destino. O código acusa a nota que foge do valor mais comum, com 4 notas ou mais e 70% de concordância. Sem maioria clara, vira dúvida, e não erro.
- **Virada:** acusa nota de 2027 com alíquota de IBS e CBS de 2026. O botão "Simular notas de janeiro" mostra a regra funcionando.
- **Frete:** lê o CT-e e acusa valor acima do previsto, cobrança em dobro e frete sem venda no lote. O previsto vem da coluna opcional `frete_previsto`.

## Mensagem para o cliente
O código monta o texto na hora, para cada pedido com problema. Quem atende escolhe a solução, o prazo e o tom. A solução inicial nunca promete nada. A IA pode melhorar a redação, e o código recusa reembolso, troca, envio, cupom, prazo ou número que ninguém autorizou. O nome do cliente e o de quem atende não vão para a IA. A ferramenta copia o texto, e não envia.

## Prioridade, prazos e fotos
- **Prioridade:** a tela abre com 3 causas. A nota soma valor (35), prazo (30), cliente esperando (25) e causa única (12). Os pesos são uma escolha, e não uma medição.
- **Prazos:** mostra o último dia seguro para cancelar cada nota, com um dia de folga, porque só a data de emissão é conhecida.
- **Estorno maior que a devolução:** compara o que voltou com o que o canal estornou e mostra o mínimo devolvido a mais.
- **Foto:** a IA descreve o produto ou lê o comprovante. O código compara o texto do produto com o pedido e confere o dígito verificador do rastreio. A foto é indício: nunca aprova reembolso nem acusa o cliente.

## Mensagens de pessoas
Um Google Forms foi usado para que pessoas escrevessem reclamações e respostas de atendimento. O CSV entra em "Provas". As reclamações medem a IA, e as respostas servem de exemplo de tom. O esperado vem da cena de cada pergunta e precisa de revisão humana.

## Arquivos
- `prioridade.js`, `foto.js` e `humano.js`: os três blocos acima
- `alcance.js`: quem mais foi afetado, linha do tempo, confirmação e simulações
- `cliente.js`: mensagem para o cliente e verificador de promessas
- `servidor.js` e `api/`: busca nos quatro sistemas, hoje simulados, banco de dados (`banco.js`) e resposta à loja (`porta.js`)
- `estilo.css`, `fontes/` e `imagens/`: sistema visual, todo em tons de azul. As fontes são DM Serif Display e Inter, com licença livre incluída. As cenas 3D foram geradas por código para este projeto, e não são fotos
- `origem.js`: etapas da nota, causas em comum e a comparação dos dois lados
- `gravacao.js`: leitura real da IA, gravada para o site mostrar sem chamar a IA
- `anuncio.js`: o Conferidor de anúncio. Tem a pergunta para a IA, a conferência da lista e a comparação
- `anuncio-prova.js`: os 30 anúncios da prova, com o gabarito e as respostas da IA
- `ia-site.js` e `script-google.gs`: teste da IA com a mensagem do visitante. O primeiro guarda só o endereço público do script, e o segundo é o código dele
- `agente.js`: limites, trabalho do agente e perguntas
- `canal.js`: canal de mensagens simulado
- `mediacao.js`: fila da Mediação, sinais de risco, direitos do cliente, conta dos processos e lista de canais
- `regras.js`: leitura sem IA, usada só como comparação
- `cega.js`: 40 mensagens da prova cega. `prova.js` guarda o resultado da IA, como saiu
- `reais/`: a prova com pedidos reais, sem os arquivos da base. `reais.js` tem 60 comentários reais, com licença própria
- `api/piloto.js` e `api/ia.js`: o agente no servidor e a ligação com um modelo de IA
- `loja.js`: loja e cadastro simulados dentro da página, para a trava funcionar sem servidor
- `como-fiz.html`: o que a IA errou, as medições e o que mudou
- `regioes.js`: junta as reclamações por estado. `brasil.js` tem o contorno dos 27 estados
- `trava.js`: transforma o caso resolvido em regra, testa no histórico e confere as ofertas
- `caminho.js`: caminho de correção da nota
- `concilia.js`: conciliação, agrupamento e verificação dos avisos
- `leitor.js`: prompt, verificação e medição da leitura de mensagens
- `avaliacao.js`: 60 mensagens com gabarito, fora do lote de exemplo
- `motor.js`: leitura do XML da NF-e e regras fiscais de apoio
- `notas.js` e `dados.js`: geram o lote fictício e o gabarito
- `testes.js`: testes automáticos
- O lote de exemplo em CSV e XML é gerado com `node testes.js --exportar`

## Rodar
- `node testes.js` (não há dependências)
- Abra `index.html`, ou use `node servidor.js` para ter o banco de dados. Com `--piloto`, o agente trabalha sozinho.
- **Ligar uma IA no servidor:** informe `IA_CHAVE` e `IA_MODELO`. `IA_FORMATO` aceita `anthropic` (padrão) ou `openai`, e `IA_URL` muda o endereço, por exemplo para o proxy da empresa. A chave não vai para o navegador nem para os registros. Esse caminho foi testado só com um servidor de mentira.

## Colocar no ar
A página é estática e funciona em qualquer hospedagem de arquivos, como o GitHub Pages. Nela, a loja simulada roda no navegador, e o exemplo mostra uma leitura real da IA, gravada em 29/12/2026 e guardada em `gravacao.js` sem retoque. Das 40 mensagens, 38 foram lidas com segurança e 2 foram para uma pessoa, porque são ambíguas. A leitura com IA ao vivo funciona na versão que roda no Claude, ou com uma chave no servidor. O `servidor.js` é opcional e só atende o próprio computador.

## Decisões
- **A IA não calcula.** Todo valor sai do código.
- **Três totais separados.** Dinheiro a receber, documento a regularizar e cliente a atender não se somam.
- **Padrão exige evidência.** São 3 casos ou mais, 80% de coincidência, e o traço não pode ser comum a quase todo o lote.
- **Texto do cliente é dado.** Uma das mensagens tenta dar uma ordem ao sistema.
- **CPF, CNPJ, telefone e e-mail são mascarados** antes de a mensagem ir para a IA. Nome e endereço escritos no texto não são.

## A IA faz falta?
A comparação justa não é com palavras soltas, e sim com regras escritas com capricho. `regras.js` foi escrito olhando só as 40 mensagens do exemplo e depois não mudou.

| Conjunto | Regras sem IA | IA e verificador |
| --- | --- | --- |
| 40 do exemplo, que as regras já conheciam | 38 certas, 2 para uma pessoa | 38 certas, 2 para uma pessoa |
| 60 mais difíceis, novas para as regras | 19 certas, 16 para uma pessoa, 25 erradas sem aviso | 50 certas, 10 para uma pessoa |
| 40 da prova cega (`cega.js`) | 7 certas, 26 para uma pessoa, 7 erradas sem aviso | 32 certas, 8 para uma pessoa (as 8 ambíguas) |

No exemplo, as duas empatam e chegam aos mesmos alertas. A diferença aparece quando o cliente escreve de um jeito novo. As 60 mensagens serviram para corrigir o verificador da IA, e isso a favorece. A prova cega tirou essa dúvida: foi feita uma única vez, em 29/12/2026, e o resultado está em `prova.js` como saiu.

**Comentários reais:** são 60, sorteados entre os de nota 1 e 2 de 2018, metade de pedidos não entregues na data. A verdade é o registro.

| Leitor | “Não recebi” nos 30 não entregues | “Não recebi” nos 30 entregues | Para uma pessoa |
| --- | --- | --- | --- |
| Regras sem IA | 13 | 5 | 30 |
| IA e verificador | 23 | 6 | 13 |

Em 5 dos 6 entregues, o cliente diz mesmo que não recebeu, e o registro pode estar errado. Uma conferência dos textos, também feita por IA, achou 2 leituras duvidosas em 47: R26 (“Não tenho como avaliar fornecedor até o momento”, lida como sem problema) e R57 (prazo não cumprido, lida como não recebeu). Nas regras, foram 8 erros em 30. Um caso mostra um limite: em R58, o cliente comprou 1 conjunto e recebeu só a base. O verificador conta unidades, não entende peças de um conjunto, e mandou para uma pessoa.

## Medição da leitura
Em 28/12/2026, um modelo Claude Sonnet leu as 60 mensagens de `avaliacao.js` sem ver o gabarito.

| Versão | Certas | Erradas sem aviso | Para uma pessoa |
| --- | --- | --- | --- |
| Palavras-chave, sem IA | 20 | 40 | 0 |
| Primeiro prompt | 35 | 25 | 0 |
| Prompt e verificador novos, antes do ajuste de formato | 47 | 0 | 13 |
| Depois do ajuste de formato | 52 | 0 | 8 |
| A mesma versão, com a IA real, pelo botão da página, em 28/12/2026 | 52 | 0 | 8 |
| Depois da correção da quantidade, com a IA real, em 29/12/2026 | 50 | 0 | 10 |

Das 60 mensagens, 8 são ambíguas de propósito, e todas foram para uma pessoa nas três últimas linhas. Na última medição, 2 das 52 claras também foram: uma porque o verificador recusou a quantidade (M46, com três queixas juntas), e outra porque as duas leituras discordaram. A correção da quantidade não aumentou o acerto neste conjunto. A regra não foi ajustada para a M46, porque isso melhoraria o número, e não a ferramenta. Ressalvas: textos e gabarito são sintéticos, escritos por outro agente de IA e sem revisão humana. O primeiro prompt só aceitava um problema por mensagem e não tinha os tipos "produto errado" e "dúvida", o que explica boa parte dos erros. A segunda leitura não mudou o resultado neste conjunto. As primeiras medições foram feitas por agentes com o mesmo prompt. As duas últimas linhas vieram do botão "Medir agora". As 60 mensagens foram usadas para corrigir o verificador, então não são uma prova independente. Falta medir com mensagens de pessoas.

## Erros encontrados e corrigidos
Os erros apareceram em testes automáticos, simulações, revisões e leituras com a IA real. Eles foram de sete tipos, e as principais correções viraram testes para o erro não voltar.

- **Dica indevida:** as decisões de uma pessoa ensinam a IA a ler outras mensagens, mas podiam entrar também na leitura das mesmas mensagens. O resultado saiu bom demais, e isso levou à causa. A decisão deixou de servir de dica para a própria mensagem.
- **Interpretação da IA:** ela podia seguir uma ordem escondida na mensagem ou ignorar uma negação. O verificador passou a exigir um trecho que prove cada leitura.
- **Regras do código:** algumas eram rígidas demais e recusavam leituras certas. Elas foram ajustadas sem deixar passar erro sem aviso.
- **Dados inventados:** os lotes sorteados eram bonzinhos demais. Nos pedidos reais, grupos com 5% de queixas geravam alerta sem ter falha. Agora é preciso que 10% do grupo reclame.
- **Dados de exemplo:** havia informações que não combinavam entre si e coincidências que apontavam a causa errada. Os dados foram corrigidos.
- **Convivência:** duas janelas abertas desfaziam a aprovação uma da outra, e uma queda da IA fazia mensagens virarem dúvida para sempre. A aprovação passou a morar no caso, e a leitura agora para e continua depois.
- **Suposições:** nem tudo o que parecia ajudar ajudou. As simulações mostraram o que valia manter e por qual motivo.

A página `como-fiz.html` traz exemplos e as medições.

## Limites
Não tem login, e a página sem o servidor salva só no navegador. A ligação com loja, atendimento, ERP e transportadora só foi testada com sistemas simulados. O canal de mensagens é simulado: nenhum aviso sai de verdade. Ter algo em comum é pista, e não prova. O alerta depende de volume e de dados completos de transporte. O caminho usa a data de emissão, e não a hora da autorização. CT-e que reúne várias notas não é comparado. O verificador de promessas usa padrões de texto e pode deixar passar uma frase incomum: leia antes de enviar. A comparação da devolução não confere frete, IBS e CBS. Só o Ceará tem regra de estorno cadastrada. Não cobre repasse em parcelas a vencer, acordo de reembolso parcial, frete pago pelo canal, cupom bancado pelo canal nem antecipação de recebíveis. Os contratos e o lote são fictícios, e os defeitos foram plantados: acertar todos aqui não mede o desempenho em dados reais.

## O que mudou com a opinião de um profissional
Em 01/01/2027, as sugestões de um profissional que viu o site foram tratadas uma a uma:

| Sugestão | O que mudou |
| --- | --- |
| Nome mais atrativo | De Ponto Comum para Reencanto |
| Problema do mapa | Uma versão lisa, com siglas, foi testada. O autor voltou ao mapa em relevo, e a lista ao lado passou a mostrar a porcentagem de cada estado |
| Trava mais clara | Comparação visual no alto da tela: o anúncio promete 2, o cadastro separa 1, não entra no ar |
| Página inicial mais explicativa | Promessa, três ganhos e um caso contado do começo ao fim |
| Onde o agente se conecta | Esquema no Início e tela Conexões, com seis canais |
| Teste só com quem comprou | Os três números (117, 24 e 3) na etapa de confirmação, e um teste automático |
| Figura do mediador | Tela Mediação, com responsável, decisões e fila |
| Viabilidade da loja simulada | Conta do trabalho gerado: nenhuma tarefa nova para a Mediação, porque a correção volta ao Cadastro |
| Menos casos judiciais | Fila por risco, direitos do cliente em cada caso e conta com premissas trocáveis |

## Como foi feito
O projeto foi construído com IA, em ciclos curtos: definir o problema, pedir uma solução, testar, corrigir e medir de novo. A IA escreveu o código. A escolha do problema, as prioridades e a aprovação de cada etapa foram humanas.

O caminho teve cinco fases:

1. **Leitura:** a IA passou a ler mensagens de clientes, com um verificador em código que confere cada resposta.
2. **Causa em comum:** o foco saiu do caso isolado e foi para uma pergunta mais útil: quem mais foi afetado?
3. **Prevenção:** cada erro resolvido passou a virar uma regra testada, que protege as próximas ofertas.
4. **Uso no dia a dia:** entraram as tarefas por setor, a integração simulada com outros sistemas, o mapa e a análise das notas.
5. **Autonomia:** o agente passou a fazer sozinho o que é seguro, com limites em código, e a parar no que precisa de uma pessoa.
