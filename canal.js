// Canal de mensagens simulado: guarda o que o agente enviaria e devolve respostas de clientes fictícios. Nenhuma mensagem sai daqui.
// Para ligar um canal real, troque só este arquivo: "resposta" passa a ler o que o cliente respondeu.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica();
  else raiz.Canal = fabrica();
})(this, function () {
  const simulado = respostas => ({ nome: 'Canal simulado', simulado: true, resposta: pedido => respostas.get(pedido) ?? null });
  return { simulado };
});
