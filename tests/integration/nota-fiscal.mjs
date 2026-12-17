// CANAL_NAVEGADOR=chrome node tests/integration/nota-fiscal.mjs
// Documento ficticio, sem valor fiscal. Nao acessa a rede.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { chromium } from "@playwright/test";
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
<NFe><infNFe versao="4.00" Id="NFe23261200000000000000550010000000421111111111">
<ide><mod>55</mod><serie>1</serie><nNF>42</nNF><dhEmi>2026-12-17T10:00:00-03:00</dhEmi><tpNF>1</tpNF><tpAmb>1</tpAmb><finNFe>1</finNFe></ide>
<emit><CNPJ>00000000000000</CNPJ><xNome>Fornecedor de demonstração</xNome></emit>
<det nItem="1"><prod><cProd>FORN-01</cProd><cEAN>SEM GTIN</cEAN><xProd>Tomada 2P+T 10 A</xProd><NCM>85366910</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>12.0000</qCom><vUnCom>15.5000000000</vUnCom><vProd>186.00</vProd><indTot>1</indTot></prod></det>
<total><ICMSTot><vProd>186.00</vProd><vNF>186.00</vNF></ICMSTot></total>
</infNFe></NFe>
<protNFe><infProt><chNFe>23261200000000000000550010000000421111111111</chNFe><cStat>100</cStat></infProt></protNFe>
</nfeProc>`;
const codigo = await readFile(
  new URL("../../src/components/compras/nota-fiscal.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(codigo, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
});
const browser = await chromium.launch({ channel: process.env.CANAL_NAVEGADOR });
try {
  const page = await browser.newPage();
  await page.route("**/*", (r) => r.abort());
  const testes = await page.evaluate(
    async ({ xml, outputText }) => {
      const leitor = await import(
        URL.createObjectURL(new Blob([outputText], { type: "text/javascript" }))
      );
      const ler = leitor.lerNfe;
      const nota = ler(xml);
      const p = nota.produtos[0];
      const rejeita = (s) => {
        try {
          ler(s);
          return false;
        } catch {
          return true;
        }
      };
      const bloqueia = (s) => {
        const n = ler(s);
        return !!(n.alertas.length || n.produtos[0].bloqueio);
      };
      return {
        leitura:
          nota.alertas.length === 0 &&
          !p.bloqueio &&
          nota.chave.length === 44 &&
          p.n === 1 &&
          p.quantidade === 12 &&
          p.total === 186 &&
          !p.gtin,
        namespace: rejeita(xml.replace("portalfiscal", "exemplo")),
        dtd: rejeita(xml.replace("<nfeProc", "<!DOCTYPE teste><nfeProc")),
        dados: rejeita(xml.replace("12.0000", "NaN")),
        dupla: rejeita(
          xml.replace(
            "</det>",
            (s) => s + xml.match(/<det [\s\S]*?<\/det>/)[0],
          ),
        ),
        versao: rejeita(xml.replaceAll("4.00", "3.10")),
        serie: rejeita(xml.replace("<serie>1", "<serie>2")),
        divergencia: bloqueia(xml.replace("<vNF>186", "<vNF>181")),
        quantidade: bloqueia(xml.replace("12.0000", "13")),
        precisao: bloqueia(xml.replace("15.5000000000", "15.500001")),
        frete: bloqueia(xml.replace("</prod>", "<vFrete>1</vFrete></prod>")),
        protocolo: bloqueia(xml.replace("100</cStat>", "999</cStat>")),
        finalidade: bloqueia(xml.replace("<finNFe>1", "<finNFe>4")),
        unidade:
          leitor.classificar(p, { nome: p.descricao, unidade: "UND" })
            .mesmaUnidade &&
          !leitor.classificar(p, { nome: p.descricao, unidade: "CX" })
            .mesmaUnidade,
        ampere: leitor.classificar(p, {
          nome: "Tomada 2P+T 20 A",
          unidade: "un",
        }).dimensao,
      };
    },
    { xml, outputText },
  );
  for (const [nome, ok] of Object.entries(testes)) assert.ok(ok, nome);
  console.log(Object.keys(testes).length, "verificações de NF-e passaram.");
} finally {
  await browser.close();
}
