import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        ".npmrc",
        ".yarnrc.yml",
        "*.{crt,pem,key,p12,pfx,cer,der,jks,keystore}",
        "**/.git/**",
        "**/.{secrets,aws,wrangler,tmp}/**",
        "**/.dev.vars*",
        "**/data/**",
        "**/*.db{,-wal,-shm}",
        "**/setup-token",
      ],
    },
  },
  build: { outDir: "dist", sourcemap: false, target: "chrome100" },
});
