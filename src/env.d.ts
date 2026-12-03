interface ImportMetaEnv {
  readonly PUBLIC_GITHUB_CLIENT_ID?: string;
  readonly PUBLIC_AUTH_URL?: string;
  readonly PUBLIC_DESK?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
