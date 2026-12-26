// Vite gives the address of a WebAssembly file that is imported this way.
declare module "*.wasm?url" {
  const address: string;
  export default address;
}
