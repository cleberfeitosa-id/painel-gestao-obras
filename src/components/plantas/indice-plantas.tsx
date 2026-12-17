import Link from "next/link";
import { ChevronRight, FileText } from "lucide-react";
import { apresentarPlantas } from "@/lib/painel/titulos-plantas";
import { organizarPlantasEmPastas } from "@/lib/painel/pastas";
import type { PlantaRow } from "@/lib/supabase/database.types";

export function IndicePlantas({ plantas }: { plantas: PlantaRow[] }) {
  const grupos =
    organizarPlantasEmPastas(
      apresentarPlantas(plantas).map((p) => ({ ...p, obraNome: "" })),
    )[0]?.disciplinas ?? [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-superficie-500">
        <span>
          {plantas.length} plantas · {grupos.length} grupos
        </span>
        <Link
          className="font-medium text-azul-700 hover:underline"
          href={
            "/plantas?obra=" +
            plantas[0].obra_id +
            "#obra-" +
            plantas[0].obra_id
          }
        >
          Ver cartões
        </Link>
      </div>
      {grupos.map((grupo) => (
        <details
          open
          key={grupo.nome}
          className="group rounded-lg border border-borda"
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg bg-superficie-50 px-3 py-2 text-sm font-semibold">
            <ChevronRight
              aria-hidden
              className="size-4 shrink-0 text-azul-600 group-open:rotate-90"
            />
            <span className="min-w-0 flex-1 break-words">{grupo.nome}</span>
            <span className="text-xs font-medium text-superficie-500">
              {grupo.subdisciplinas.reduce((n, g) => n + g.plantas.length, 0)}
            </span>
          </summary>
          <ul className="divide-y divide-borda">
            {grupo.subdisciplinas.flatMap((pasta) =>
              pasta.plantas.map((p) => (
                <li key={p.id}>
                  <Link
                    title={p.nomeOriginal}
                    href={`/obras/${p.obra_id}/plantas/${p.id}`}
                    className="flex min-h-12 items-center gap-3 px-3 py-2 text-sm hover:bg-azul-50"
                  >
                    <FileText
                      aria-hidden
                      className="size-4 shrink-0 text-superficie-400"
                    />
                    <div className="min-w-0 flex-1 break-words">
                      {p.subdisciplina && (
                        <p className="text-xs text-superficie-500">
                          {p.subdisciplina}
                        </p>
                      )}
                      <p className="font-medium">{p.nome}</p>
                      {p.descricao && (
                        <p className="text-xs text-superficie-500">
                          {p.descricao}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-xs text-superficie-500">
                      {p.total_paginas}{" "}
                      {p.total_paginas === 1 ? "página" : "páginas"}
                    </span>
                  </Link>
                </li>
              )),
            )}
          </ul>
        </details>
      ))}
    </div>
  );
}
