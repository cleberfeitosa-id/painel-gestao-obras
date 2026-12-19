import { Color, DataTexture, type MeshLambertMaterial } from "three";
import type { FragmentsModel } from "@thatopen/fragments";
import { redes, type Rede } from "@/features/bim/cores-modelo";

// Evita dividir cada malha em lotes por cor. A textura tem um pixel por
// indice interno do Fragments, nao por ExpressID ou por vertice.
export async function prepararPaleta(
  modelo: FragmentsModel,
  lotes: Map<Rede, number[]>,
) {
  if (!lotes.size) return;
  const grupos = await Promise.all(
    [...lotes].map(async ([rede, ids]) => ({
      cor: new Color(redes[rede].cor),
      indices: await modelo.getItemIdsByLocalIds(ids),
    })),
  );
  let max = -1;
  for (const { indices } of grupos)
    for (const i of indices) if (i != null && i > max) max = i;
  const largura = 1024,
    altura = Math.ceil((max + 1) / largura);
  if (!altura || altura > 4096) return;
  const rgba = new Uint8Array(largura * altura * 4);
  for (const { indices, cor } of grupos) {
    const tom = [cor.r, cor.g, cor.b, 1].map((c) => Math.round(c * 255));
    for (const i of indices) if (i != null && i >= 0) rgba.set(tom, i * 4);
  }
  const mapa = new DataTexture(rgba, largura, altura);
  mapa.needsUpdate = true;
  const ativa = { value: false };
  const instalados = new WeakSet<MeshLambertMaterial>();
  function instalar(material: MeshLambertMaterial) {
    if (instalados.has(material) || material.polygonOffsetUnits < 0) return;
    instalados.add(material);
    const anterior = material.onBeforeCompile;
    const chave = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => chave() + "|rede-v1";
    material.onBeforeCompile = function (shader, renderer) {
      anterior.call(this, shader, renderer);
      shader.uniforms.paletaRede = { value: mapa };
      shader.uniforms.usarRede = ativa;
      // Mesmo atributo do ghost do Fragments: itemId + 1 em quatro bytes.
      shader.vertexShader =
        `
        #ifndef ITEM_ID_ATTRIBUTE_DECLARED
        #define ITEM_ID_ATTRIBUTE_DECLARED
        attribute vec4 id;
        #endif
        uniform sampler2D paletaRede;
        uniform bool usarRede;
        flat varying vec4 corRede;
      ` +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        corRede = vec4(0.0);
        if (usarRede) {
          int itemRede = int(dot(id, vec4(16777216.,65536.,256.,1.))) - 1;
          ivec2 dimRede = textureSize(paletaRede,0);
          if(itemRede >= 0 && itemRede < dimRede.x * dimRede.y)
            corRede = texelFetch(paletaRede,ivec2(itemRede % dimRede.x,itemRede / dimRede.x),0);
        }
      `,
        );
      shader.fragmentShader =
        "flat varying vec4 corRede;\n" +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
       diffuseColor.rgb = mix(diffuseColor.rgb,corRede.rgb,corRede.a);`,
        );
    };
    material.needsUpdate = true;
  }
  return { ativa, instalar, dispose: () => mapa.dispose() };
}
