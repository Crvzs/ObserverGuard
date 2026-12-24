import { execSync } from 'node:child_process';

function build(env: NodeJS.ProcessEnv, label: string): void {
  const shell = process.platform === 'win32' ? (process.env.ComSpec ?? 'cmd.exe') : '/bin/sh';
  console.log(`[e2e] Building ${label} bundle...`);
  try {
    execSync('npx wxt build', {
      cwd: process.cwd(),
      env,
      shell,
      stdio: 'pipe',
    });
  } catch (error) {
    const failed = error as { stdout?: Buffer | string; stderr?: Buffer | string };
    console.error(String(failed.stdout ?? ''));
    console.error(String(failed.stderr ?? ''));
    throw error;
  }
}

export default function globalSetup(): void {
  const prodEnv: NodeJS.ProcessEnv = { ...process.env };
  delete prodEnv.OG_E2E_HOST_ACCESS;
  delete prodEnv.OG_OUT_DIR;

  build(prodEnv, 'production (optional host permissions)');
  build(
    { ...prodEnv, OG_E2E_HOST_ACCESS: '1', OG_OUT_DIR: '.output-e2e' },
    'E2E host-access',
  );
}
