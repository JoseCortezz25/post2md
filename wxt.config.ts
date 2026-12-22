import { defineConfig, type UserManifest } from 'wxt';
import { manifest } from './manifest';

export default defineConfig({
  srcDir: 'src',
  publicDir: 'public',
  outDir: 'dist',
  imports: false,
  modules: ['@wxt-dev/module-react'],
  // Chrome accepts a plain author name; WXT only types the enterprise `{ email }` form.
  manifest: manifest as unknown as UserManifest,
});
