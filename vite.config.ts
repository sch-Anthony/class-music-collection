import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// base "./": GitHub 주소(…github.io/저장소이름/)처럼 어느 경로 아래에 놓아도 파일을 찾는다.
// 미리보기는 샌드박스 밖에서 열리므로 0.0.0.0 에 붙고 모든 호스트를 받는다.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: { host: "0.0.0.0", port: 5173, allowedHosts: true },
});
