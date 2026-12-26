// esbuild loads hud.css as text (scripts/site/staging-hud.mjs).
declare module "*.css" {
  const text: string;
  export default text;
}
