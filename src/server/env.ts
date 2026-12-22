import { existsSync } from 'node:fs';

// Load .env in development (Node's built-in loader; no extra library).
if (existsSync('.env')) process.loadEnvFile('.env');

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return value;
}

export const env = {
  databaseUrl: () => required('DATABASE_URL'),
  port: Number(process.env.PORT ?? 3100),
  production: process.env.NODE_ENV === 'production',
};
