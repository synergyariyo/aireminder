/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base path of the Cloudflare Functions API. Default: /api */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
