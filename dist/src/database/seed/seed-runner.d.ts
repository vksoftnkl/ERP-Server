import type { SeedManifestEntry, SeedRunOptions, SeedRunSummary } from './seed.types';
export declare const resolveSeedDirectory: () => string;
export declare const seedAllowedOnThisServer: (entry: Pick<SeedManifestEntry, "serverRole">, env?: Record<string, string | undefined>) => boolean;
export declare const runDatabaseSeeds: (options?: SeedRunOptions) => Promise<SeedRunSummary>;
