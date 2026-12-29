// Fabrica XML de notas fictícias coerentes, para os dados de exemplo e os testes.
(function (raiz, fabrica) {
  if (typeof module === 'object') module.exports = fabrica(require('./motor.js'));
  else raiz.Notas = fabrica(raiz.Motor);
})(this, function (M) {
  const r2 = M.r2;
  const PROD = {
    GAR500: { nome: 'Garrafa térmica 500 ml', pu: 89.9, cfop: '5102', ncm: '96170010' },
    CAP01: { nome: 'Capinha personalizada com nome', pu: 69.9, cfop: '5101', ncm: '39269090' },
    MOC20: { nome: 'Mochila urbana 20 L', pu: 219.9, cfop: '5102', ncm: '42029200' },
  };
  function criar({ pedido = '', numero, emissao, uf, pDest = 18, itens }) {
    const inter = uf !== 'CE', ano = emissao.slice(0, 4);
    const corpo = ('23' + emissao.slice(2, 4) + emissao.slice(5, 7) + '12345678000195' + '55' + '001' + String(numero).padStart(9, '0') + '1' + String(numero * 7919 % 1e8).padStart(8, '0'));
    const n = {
      chave: corpo + M.digito(corpo), numero: String(numero), emissao, idDest: inter ? '2' : '1', indFinal: '1', indPres: '2', finNFe: '1', refNFe: '', pedido,
      CRT: '3', ufEmit: 'CE', ufDest: uf, indIEDest: '9',
      itens: itens.map(([cod, qtd, vFrete = 0, vDesc = 0]) => {
        const p = PROD[cod], vProd = r2(p.pu * qtd), bc = r2(vProd + vFrete - vDesc), pICMS = inter ? 12 : 20, vICMS = r2(bc * pICMS / 100);
        const difal = inter ? { vBC: bc, pDest, pInter: 12, v: r2(bc * (pDest - 12) / 100) } : null;
        const b = r2(bc - vICMS - (difal ? difal.v : 0)), pUF = M.PARAMS.pUF[ano], pMun = M.PARAMS.pMun[ano], pCBS = M.PARAMS.pCBS[ano];
        return { cod, nome: p.nome, ncm: p.ncm, CFOP: M.cfopEsperado(p.cfop, inter, true), qtd, vProd, vDesc, vFrete, vOutro: 0, orig: '0', pICMS, vICMS, difal,
          ibs: { vBC: b, pUF, vUF: r2(b * pUF / 100), pMun, vMun: r2(b * pMun / 100), pCBS, vCBS: r2(b * pCBS / 100) } };
      }),
    };
    const s = k => r2(n.itens.reduce((t, i) => t + i[k], 0));
    Object.assign(n, { vProd: s('vProd'), vDesc: s('vDesc'), vFrete: s('vFrete'), vExtras: 0 });
    n.vNF = r2(n.vProd + n.vFrete - n.vDesc);
    return n;
  }
  const f = (x, d = 2) => Number(x).toFixed(d);
  function paraXML(n) {
    const det = n.itens.map((i, k) => `
    <det nItem="${k + 1}">
      <prod><cProd>${i.cod}</cProd><xProd>${i.nome}</xProd><NCM>${i.ncm || ''}</NCM><CFOP>${i.CFOP}</CFOP><qCom>${f(i.qtd, 4)}</qCom><vProd>${f(i.vProd)}</vProd><vFrete>${f(i.vFrete)}</vFrete><vDesc>${f(i.vDesc)}</vDesc>${n.pedido ? `<xPed>${n.pedido}</xPed>` : ''}</prod>
      <imposto>
        <ICMS><ICMS00><orig>${i.orig}</orig><CST>00</CST><pICMS>${f(i.pICMS)}</pICMS><vICMS>${f(i.vICMS)}</vICMS></ICMS00></ICMS>${i.difal ? `
        <ICMSUFDest><vBCUFDest>${f(i.difal.vBC)}</vBCUFDest><pICMSUFDest>${f(i.difal.pDest)}</pICMSUFDest><pICMSInter>${f(i.difal.pInter)}</pICMSInter><vICMSUFDest>${f(i.difal.v)}</vICMSUFDest></ICMSUFDest>` : ''}${i.ibs ? `
        <IBSCBS><CST>000</CST><cClassTrib>000001</cClassTrib><gIBSCBS><vBC>${f(i.ibs.vBC)}</vBC><gIBSUF><pIBSUF>${f(i.ibs.pUF, 4)}</pIBSUF><vIBSUF>${f(i.ibs.vUF)}</vIBSUF></gIBSUF><gIBSMun><pIBSMun>${f(i.ibs.pMun, 4)}</pIBSMun><vIBSMun>${f(i.ibs.vMun)}</vIBSMun></gIBSMun><gCBS><pCBS>${f(i.ibs.pCBS, 4)}</pCBS><vCBS>${f(i.ibs.vCBS)}</vCBS></gCBS></gIBSCBS></IBSCBS>` : ''}
      </imposto>
    </det>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>
<NFe><!-- nota fictícia, versão reduzida do leiaute -->
  <infNFe Id="NFe${n.chave}" versao="4.00">
    <ide><nNF>${n.numero}</nNF><dhEmi>${n.emissao}T10:00:00-03:00</dhEmi><idDest>${n.idDest}</idDest><finNFe>${n.finNFe}</finNFe>${n.tpCredito ? `<tpNFCredito>${n.tpCredito}</tpNFCredito>` : ''}<indFinal>${n.indFinal}</indFinal><indPres>${n.indPres}</indPres>${n.refNFe ? `<NFref><refNFe>${n.refNFe}</refNFe></NFref>` : ''}</ide>
    <emit><xNome>LOJA EXEMPLO LTDA</xNome><enderEmit><UF>${n.ufEmit}</UF></enderEmit><CRT>${n.CRT}</CRT></emit>
    <dest><xNome>CLIENTE FICTICIO</xNome><enderDest><UF>${n.ufDest}</UF></enderDest><indIEDest>${n.indIEDest}</indIEDest></dest>${det}
    <total><ICMSTot><vProd>${f(n.vProd)}</vProd><vFrete>${f(n.vFrete)}</vFrete><vDesc>${f(n.vDesc)}</vDesc><vNF>${f(n.vNF)}</vNF></ICMSTot></total>
  </infNFe>
</NFe>`;
  }
  const cteXML = c => `<?xml version="1.0" encoding="UTF-8"?>
<CTe><!-- CT-e fictício, versão reduzida do leiaute -->
  <infCte Id="CTe${c.chave}" versao="4.00">
    <ide><nCT>${c.numero}</nCT><dhEmi>${c.data}T18:00:00-03:00</dhEmi><tpCTe>0</tpCTe></ide>
    <emit><xNome>${c.transportadora}</xNome></emit>
    <vPrest><vTPrest>${f(c.valor)}</vTPrest></vPrest>
    <infCTeNorm><infDoc>${c.chaves.map(k => `<infNFe><chave>${k}</chave></infNFe>`).join('')}</infDoc></infCTeNorm>
  </infCte>
</CTe>`;
  return { cteXML, PROD, criar, paraXML };
});
