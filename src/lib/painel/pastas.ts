export interface PlantaParaPasta {
  id: string;
  obra_id: string;
  obraNome: string;
  nome: string;
  disciplina: string | null;
  subdisciplina: string | null;
}

export interface PastaSubdisciplina {
  nome: string;
  plantas: PlantaParaPasta[];
}

export interface PastaDisciplina {
  nome: string;
  subdisciplinas: PastaSubdisciplina[];
}

export interface PastaObra {
  id: string;
  nome: string;
  disciplinas: PastaDisciplina[];
}

function normalizarNome(valor: string | null | undefined, padrao: string) {
  const limpo = valor?.trim().replace(/\s+/g, " ");
  return limpo || padrao;
}

export function organizarPlantasEmPastas<T extends PlantaParaPasta>(plantas: T[]): Array<Omit<PastaObra, "disciplinas"> & {
  disciplinas: Array<Omit<PastaDisciplina, "subdisciplinas"> & {
    subdisciplinas: Array<Omit<PastaSubdisciplina, "plantas"> & { plantas: T[] }>;
  }>;
}> {
  type ObraInterna = Omit<PastaObra, "disciplinas"> & {
    disciplinas: Array<Omit<PastaDisciplina, "subdisciplinas"> & {
      subdisciplinas: Array<Omit<PastaSubdisciplina, "plantas"> & { plantas: T[] }>;
    }>;
  };
  const obras = new Map<string, ObraInterna>();
  for (const planta of plantas) {
    const obra = obras.get(planta.obra_id) ?? { id: planta.obra_id, nome: planta.obraNome, disciplinas: [] };
    const disciplinaNome = normalizarNome(planta.disciplina, "Sem disciplina");
    let disciplina = obra.disciplinas.find((item) => item.nome === disciplinaNome);
    if (!disciplina) {
      disciplina = { nome: disciplinaNome, subdisciplinas: [] };
      obra.disciplinas.push(disciplina);
    }
    const subdisciplinaNome = normalizarNome(planta.subdisciplina, "Sem subdisciplina");
    let subdisciplina = disciplina.subdisciplinas.find((item) => item.nome === subdisciplinaNome);
    if (!subdisciplina) {
      subdisciplina = { nome: subdisciplinaNome, plantas: [] };
      disciplina.subdisciplinas.push(subdisciplina);
    }
    subdisciplina.plantas.push(planta);
    obras.set(planta.obra_id, obra);
  }

  const ordenar = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });
  return [...obras.values()]
    .map((obra) => ({
      ...obra,
      disciplinas: obra.disciplinas
        .map((disciplina) => ({
          ...disciplina,
          subdisciplinas: disciplina.subdisciplinas
            .map((subdisciplina) => ({ ...subdisciplina, plantas: [...subdisciplina.plantas].sort(ordenar) }))
            .sort(ordenar),
        }))
        .sort(ordenar),
    }))
    .sort(ordenar);
}
