import {
  Box,
  Boxes,
  Calculator,
  Calendar,
  ClipboardList,
  CopyCheck,
  FileChartColumn,
  FileText,
  HardHat,
  Layers,
  LayoutDashboard,
  ListChecks,
  Ruler,
  ShoppingCart,
  Users,
} from "lucide-react";
import { MODULOS_OBRA } from "@/lib/navegacao";

export const GRUPOS = [
  {
    titulo: "Operação",
    itens: [
      { chave: "painel", rotulo: "Painel", icone: LayoutDashboard },
      { chave: "obras", rotulo: "Obras", icone: HardHat },
      { chave: "tarefas", rotulo: "Tarefas", icone: ListChecks },
      { chave: "calendario", rotulo: "Calendário", icone: Calendar },
    ],
  },
  {
    titulo: "Engenharia",
    itens: [
      { chave: "bim", rotulo: MODULOS_OBRA.bim, icone: Box },
      { chave: "plantas", rotulo: "Plantas", icone: FileText },
      { chave: "levantamento", rotulo: MODULOS_OBRA.levantamento, icone: Boxes },
      { chave: "compatibilizacoes", rotulo: MODULOS_OBRA.compatibilizacoes, icone: CopyCheck },
      { chave: "quadros", rotulo: MODULOS_OBRA.quadros, icone: Layers },
    ],
  },
  {
    titulo: "Gestão",
    itens: [
      { chave: "orcamentos", rotulo: MODULOS_OBRA.orcamentos, icone: Calculator },
      { chave: "compras", rotulo: MODULOS_OBRA.compras, icone: ShoppingCart },
      { chave: "medicoes", rotulo: MODULOS_OBRA.medicoes, icone: Ruler },
      { chave: "rdo", rotulo: "RDO", icone: ClipboardList },
      { chave: "relatorios", rotulo: "Relatórios", icone: FileChartColumn },
      { chave: "usuarios", rotulo: "Usuários", icone: Users },
    ],
  },
];
