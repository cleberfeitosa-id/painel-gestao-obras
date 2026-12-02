import { expect, test } from "@playwright/test";
import { organizarPlantasEmPastas } from "../../src/lib/painel/pastas";

test("organiza plantas em obra, disciplina e subdisciplina com pastas padrão", () => {
  const grupos = organizarPlantasEmPastas([
    { id: "1", obra_id: "a", obraNome: "Obra A", nome: "QDG", disciplina: "Elétrica", subdisciplina: "Força" },
    { id: "2", obra_id: "a", obraNome: "Obra A", nome: "QDL", disciplina: "Elétrica", subdisciplina: "Força" },
    { id: "3", obra_id: "a", obraNome: "Obra A", nome: "Hidráulica", disciplina: "Hidráulica", subdisciplina: null },
    { id: "4", obra_id: "b", obraNome: "Obra B", nome: "Implantação", disciplina: null, subdisciplina: null },
  ]);

  expect(grupos.map((obra) => obra.nome)).toEqual(["Obra A", "Obra B"]);
  expect(grupos[0].disciplinas.map((disciplina) => disciplina.nome)).toEqual(["Elétrica", "Hidráulica"]);
  expect(grupos[0].disciplinas[0].subdisciplinas[0].plantas.map((planta) => planta.id)).toEqual(["1", "2"]);
  expect(grupos[0].disciplinas[1].subdisciplinas[0].nome).toBe("Sem subdisciplina");
  expect(grupos[1].disciplinas[0].nome).toBe("Sem disciplina");
});