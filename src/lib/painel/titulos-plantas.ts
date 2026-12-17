type Planta = {
  id: string;
  obra_id: string;
  nome: string;
  disciplina: string | null;
};

const termos: Record<string, string> = {
  sdai: "Detecção e alarme de incêndio",
  ilem: "Iluminação de emergência",
  "ext&hid": "Extintores e hidrantes",
  spda: "SPDA",
  ilex: "Iluminação externa",
  "il&to": "Iluminação e tomadas",
  alim: "Alimentação",
  mt: "Média tensão",
  cbe: "Cabeamento estruturado",
  lf: "Luz e força",
  dre: "Drenagem",
  san: "Esgoto sanitário",
  hid: "Hidráulica",
  urb: "Urbanização",
  arq: "Arquitetura",
  det: "Detalhe",
  esp: "ESP",
  fo: "FO",
  pb: "PB",
  sup: "Superior",
  ele: "Elétrica",
  hidraulica: "Hidráulica",
  hidraulico: "Hidráulico",
  eletrica: "Elétrica",
  forca: "Força",
  terreo: "Térreo",
  alimentacao: "Alimentação",
  subestacao: "Subestação",
  comunicacao: "Comunicação",
  escavacao: "Escavação",
  compatibilizacao: "Compatibilização",
  pdfs: "PDFs",
};

function chave(s: string) {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function inferirDisciplina(nome: string) {
  const s = chave(nome).replace(/_/g, " ");
  if (/compatibiliza|combinado/.test(s)) return "Compatibilização";
  if (/\b(inc|psip|sdai|ilem)\b|incendio/.test(s)) return "Incêndio";
  if (/drenagem|\bdre\b/.test(s)) return "Drenagem";
  if (/hidraul|\b(hid|san)\b/.test(s)) return "Hidrossanitária";
  if (/dados|fibra|\b(cbe|fo)\b/.test(s) && !/\barq\b/.test(s))
    return "Dados e telecomunicações";
  if (/eletrica|forca|subestacao|iluminacao|\b(ele|ilex|spda)\b/.test(s))
    return "Elétrica";
  if (/evaporador|condensador/.test(s)) return "Climatização";
  if (/\barq\b|arquitetura/.test(s)) return "Arquitetura";
  if (/infraestrutura civil/.test(s)) return "Civil";
  return "A classificar";
}

export function tituloPlanta(nome: string) {
  const base = nome
    .normalize("NFC")
    .trim()
    .replace(/\.pdf$/i, "")
    .replace(
      /(?:CR|JN)\d+[_ ]+(?:HVU|HUV|BLOCO[_ ]*O|BLO)[_ ]+(?:PE|PB)[_ ]+/gi,
      "",
    )
    .replace(/^(\d+)-(?:INC|ELE)_/i, "Prancha $1 · ")
    .replace(/_PB \(\d+\)-\d+_PB$/i, "_PB")
    .replace(/-Layout(\d+)/i, " · Layout $1")
    .replace(/(?:^|[_ ])(?:INC|PSIP|ENG|CIV|ELE)_(?=[A-Z])/g, " ")
    .replace(/[_ ]assinado\b/gi, "")
    .replace(
      /compatibiliza[cç][aã]o_escava__es/i,
      "Compatibilização · Escavações",
    )
    .replace(/BLOCO[ _]O_/gi, "")
    .replace(/[_]+|\s+-\s+/g, " · ")
    .replace(/\s*·\s*(?:·\s*)+/g, " · ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^· /, "");
  const titulo = base
    .split(" ")
    .map((t) => {
      if (/^ELE-\d+$/i.test(t)) return t.toUpperCase();
      if (/^(?:REV|R)\d+(?:-F\d+)?$/i.test(t))
        return t.toUpperCase().replace(/^REV/, "Rev. ");
      const termo = chave(t);
      if (Object.hasOwn(termos, termo)) return termos[termo];
      if (/^\p{Lu}{3,}$/u.test(t))
        return t[0] + t.slice(1).toLocaleLowerCase("pt-BR");
      return t;
    })
    .join(" ");
  // A descricao livre e o codigo da prancha podem designar o mesmo assunto.
  // Preserve numeros e revisoes mesmo quando um termo por extenso se repete.
  const exibicao = titulo
    .replace(/ · e · /gi, " e ")
    .replace(/ · sem · /gi, " sem ")
    .replace(/ · (externas|completo|combinados)\b/gi, " $1")
    .replace(/Projeto · Hidráulico/g, "Projeto hidráulico")
    .replace(/Infraestrutura (Elétrica|Hidráulica|Dados)/g, (s) =>
      s.toLocaleLowerCase("pt-BR").replace(/^i/, "I"),
    )
    .replace(/Subestacao-(\d+)/gi, "Subestação · $1")
    .replace(/ · ar condicionado\b/gi, " · Ar-condicionado")
    .replace(
      /Iluminação externa( Atualizada)? · Iluminação externa/gi,
      (_, atualizada) =>
        atualizada ? "Iluminação externa atualizada" : "Iluminação externa",
    )
    .replace(
      /Infraestrutura hidráulica · Hidráulica · /gi,
      "Infraestrutura hidráulica · ",
    )
    .replace(
      /Infraestrutura de dados · Compatibilização · Dados /gi,
      "Compatibilização · Dados ",
    )
    .trim();
  return exibicao || nome;
}

// A classificacao proposta nunca sobrescreve o cadastro nem o PDF.
export function apresentarPlantas<T extends Planta>(
  plantas: T[],
): Array<
  Omit<T, "nome" | "disciplina"> & {
    nome: string;
    nomeOriginal: string;
    disciplina: string;
  }
> {
  const contagem = new Map<string, number>();
  const linhas = plantas.map((p) => {
    const nome = tituloPlanta(p.nome);
    const disciplina = p.disciplina?.trim() || inferirDisciplina(p.nome);
    const grupo = JSON.stringify([p.obra_id, chave(disciplina), chave(nome)]);
    contagem.set(grupo, (contagem.get(grupo) ?? 0) + 1);
    return { p, nome, disciplina, grupo };
  });
  return linhas.map(({ p, nome, disciplina, grupo }) => ({
    ...p,
    disciplina,
    nomeOriginal: p.nome,
    nome:
      contagem.get(grupo)! > 1
        ? nome + " · Ref. " + p.id.slice(0, 6).toUpperCase()
        : nome,
  }));
}
