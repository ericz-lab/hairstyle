/** Files imported by the service; Bun's bundler copies them into dist/. */
declare module "*.svg" {
  const path: string;
  export default path;
}
