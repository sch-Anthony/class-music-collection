import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider } from "react-router";
import { routes } from "./routes";
import "./styles.css";

// GitHub 에는 주소를 읽어 줄 서버가 없어서 화면 주소를 # 뒤로 둔다. 예전 /admin 주소는 #/admin 으로 옮긴다.
if (/\/admin\/?$/.test(location.pathname)) history.replaceState(null, "", location.pathname.replace(/admin\/?$/, "") + "#/admin");

const router = createHashRouter(routes);
// The BAZE preview reads the app's pages from here. Keep this line; add pages in routes.tsx.
(window as any).__baze = { ...(window as any).__baze, routes: router.routes };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
