declare const _default: () => {
    app: {
        nodeEnv: string;
        host: string;
        port: number;
        apiPrefix: string;
        apiVersion: string;
        requestBodyLimit: string;
        logFilePath: string;
        errorLogFilePath: string;
        https: {
            enabled: boolean;
            certPath: string;
            keyPath: string;
            passphrase: string;
        };
        phoneHttpEnabled: boolean;
    };
    database: {
        url: string;
        readOnlyUrl: string;
        aiUrl: string;
        host: string;
        port: number;
        username: string;
        password: string;
        name: string;
        ssl: boolean;
        synchronize: boolean;
        logging: boolean;
    };
    throttler: {
        enabled: boolean;
        ttl: number;
        limit: number;
    };
    auth: {
        jwtSecret: string;
        accessTokenTtlSeconds: number;
        refreshTokenTtlSeconds: number;
    };
    redis: {
        enabled: boolean;
        host: string;
        port: number;
        ttl: number;
        username: string;
        password: string;
        db: number;
        tls: boolean;
        connectTimeoutMs: number;
    };
    server: {
        role: import("../modules/clock/server-role").ServerRole;
    };
    clock: {
        internetUrl: string;
    };
    cloudSync: {
        enabled: boolean;
        url: string;
        intervalSeconds: number;
        batchSize: number;
    };
    ai: {
        engine: string;
        ollamaUrl: string;
        ollamaModel: string;
        apiKey: string;
        model: string;
        timeoutMs: number;
        allowFake: boolean;
    };
};
export default _default;
