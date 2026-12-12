import { copyFileSync, mkdirSync } from "node:fs";
import {
  PHASE_DEVELOPMENT_SERVER,
  PHASE_PRODUCTION_BUILD,
} from "next/constants";
import type { NextConfig } from "next";

const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : undefined;

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Levantamentos grandes armazenam a geometria completa em JSONB.
      // Mantemos margem abaixo do limite de payload da funcao da Vercel.
      bodySizeLimit: "4mb",
    },
  },
  images: {
    remotePatterns: supabaseHost
      ? [
          {
            protocol: "https" as const,
            hostname: supabaseHost,
            pathname: "/storage/v1/object/**",
          },
          {
            protocol: "https" as const,
            hostname: supabaseHost,
            pathname: "/storage/v1/render/image/**",
          },
        ]
      : [],
  },
  // pdfjs-dist referencia o pacote `canvas` (somente Node). No bundle do
  // browser ele precisa ser resolvido para um modulo vazio.
  turbopack: {
    resolveAlias: {
      canvas: "./empty-module.ts",
    },
  },
};

export default function configurar(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD || phase === PHASE_DEVELOPMENT_SERVER) {
    mkdirSync("public/ifc-v1", { recursive: true });
    for (const nome of ["web-ifc.wasm", "web-ifc-mt.wasm"]) {
      copyFileSync("node_modules/web-ifc/" + nome, "public/ifc-v1/" + nome);
    }
    copyFileSync(
      "node_modules/@thatopen/fragments/dist/Worker/worker.min.mjs",
      "public/ifc-v1/worker.min.mjs",
    );
  }
  return nextConfig;
}
