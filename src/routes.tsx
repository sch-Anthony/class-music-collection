import type { RouteObject } from "react-router";
import App from "./App";
import Home from "./pages/Home";

// Every page of the app is listed here, and only here. main.tsx builds the router from this
// array and exposes it as window.__baze.routes so the BAZE preview can list the pages.
// #/admin 은 화면에 링크가 없는 숨겨진 입구: 같은 화면에 관리자 비밀번호 창을 먼저 연다.
export const routes: RouteObject[] = [
  {
    element: <App />,
    children: [
      { path: "/admin", element: <Home startLogin /> },
      { path: "*", element: <Home /> },
    ],
  },
];
