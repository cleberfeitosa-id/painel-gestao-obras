import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { destinoLogin } from "@/lib/destino-login";

const PUBLIC_ROUTES = [
  "/login",
  "/cadastro",
  "/auth",
  "/erro",
  "/definir-senha",
];

function isPublicRoute(pathname: string) {
  return PUBLIC_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          for (const [name, value] of Object.entries(headers)) {
            response.headers.set(name, value);
          }
        },
      },
    },
  );

  // Nao inserir codigo entre createServerClient e getUser: qualquer await
  // intermediario pode fazer a sessao expirar de forma intermitente.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // As acoes validam a propria sessao. Nunca reenviar um POST para o login.
  if (request.method !== "GET" && request.method !== "HEAD") return response;
  const { pathname, search, searchParams } = request.nextUrl;
  const url = request.nextUrl.clone();

  if (!user && !isPublicRoute(pathname)) {
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("redirecionar", destinoLogin(pathname + search));
  } else if (user && (pathname === "/login" || pathname === "/cadastro")) {
    const destino = new URL(
      destinoLogin(searchParams.get("redirecionar")),
      request.url,
    );
    url.pathname = destino.pathname;
    url.search = destino.search;
    url.hash = destino.hash;
  } else {
    return response;
  }

  const redirect = NextResponse.redirect(url);
  redirect.headers.set("Cache-Control", "private, no-store");
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}
