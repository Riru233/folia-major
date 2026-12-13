import baseConfig from '../vite.config';
import type { ConfigEnv, UserConfig } from 'vite';

export default async function tmpCacheConfig(env: ConfigEnv): Promise<UserConfig> {
    const config = await (typeof baseConfig === 'function' ? baseConfig(env) : baseConfig);
    return { ...config, cacheDir: 'E:/tmp/folia-vite-cache' };
}
