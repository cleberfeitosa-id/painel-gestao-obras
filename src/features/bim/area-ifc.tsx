import { useRef, useState } from "react";
export type Retangulo = { x: number; y: number; direita: number; base: number };
export function AreaIfc({ concluir }: { concluir: (r?: Retangulo) => void }) {
  const inicio = useRef<{ x: number; y: number } | undefined>(undefined);
  const [area, mostrar] = useState<Retangulo>();
  function ler(e: React.PointerEvent) {
    const p = inicio.current!;
    return {
      x: Math.min(p.x, e.clientX),
      y: Math.min(p.y, e.clientY),
      direita: Math.max(p.x, e.clientX),
      base: Math.max(p.y, e.clientY),
    };
  }
  return (
    <div
      className="area-ifc"
      onPointerDown={(e) => {
        if (!e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        inicio.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (e.isPrimary && inicio.current) mostrar(ler(e));
      }}
      onPointerUp={(e) => {
        if (!e.isPrimary || !inicio.current) return;
        const r = ler(e);
        concluir(r.direita - r.x >= 5 && r.base - r.y >= 5 ? r : undefined);
      }}
      onPointerCancel={() => concluir()}
    >
      {area && (
        <div
          style={{
            left: area.x,
            top: area.y,
            width: area.direita - area.x,
            height: area.base - area.y,
          }}
        />
      )}
      <span>Arraste para incluir peças · Esc para cancelar</span>
    </div>
  );
}
