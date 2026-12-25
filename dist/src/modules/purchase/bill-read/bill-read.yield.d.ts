export declare function breather(ms?: number): () => Promise<void>;
export declare function runSteps<T>(steps: Generator<void, T>): T;
export declare function runStepsAsync<T>(steps: Generator<void, T>, breathe?: () => Promise<void>): Promise<T>;
