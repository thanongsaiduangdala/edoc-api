import { ConfigService } from '@nestjs/config';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ENTITIES } from './db.module';

export function typeOrmOptions(config: ConfigService): TypeOrmModuleOptions {
  const isProd = config.get<string>('NODE_ENV') === 'production';
  return {
    type: 'postgres',
    host: config.get<string>('DB_HOST') ?? 'localhost',
    port: Number(config.get<string>('DB_PORT') ?? 5432),
    username: config.get<string>('DB_USER') ?? 'postgres',
    password: config.get<string>('DB_PASSWORD') ?? '',
    database: config.get<string>('DB_NAME') ?? 'edoc',
    entities: ENTITIES,
    synchronize: (config.get<string>('DB_SYNC') ?? (isProd ? 'false' : 'true')) === 'true',
    logging: config.get<string>('DB_LOGGING') === 'true',
    ssl: config.get<string>('DB_SSL') === 'true' ? { rejectUnauthorized: false } : false,
  };
}
