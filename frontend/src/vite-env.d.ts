/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CATTLETRACE_ADDRESS: string;
  readonly VITE_CATTLETRACE_DEPLOYMENT_BLOCK: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}