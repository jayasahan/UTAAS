import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HealthModule } from './modules/health/health.module';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { RequestsModule } from './modules/requests/requests.module';
import { AdminModule } from './modules/admin/admin.module';
import { InitialDemoSchema1786300000000 } from './database/migrations/InitialDemoSchema1786300000000';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const databaseUrl = config.get<string>('DATABASE_URL');
        const isProd = config.get<string>('NODE_ENV') === 'production';
        const synchronize =
          !isProd && config.get<string>('DB_SYNCHRONIZE') !== 'false';
        const sslEnabled =
          config.get<string>('DB_SSL') === 'true' ||
          Boolean(databaseUrl && isProd);

        return {
          type: 'postgres',
          ...(databaseUrl
            ? {
                url: databaseUrl,
                ...(sslEnabled ? { ssl: { rejectUnauthorized: false } } : {}),
              }
            : {
                host: config.get<string>('DB_HOST', 'localhost'),
                port: config.get<number>('DB_PORT', 5432),
                username: config.get<string>('DB_USERNAME', 'utaas_user'),
                password: config.get<string>('DB_PASSWORD', 'utaas_secure_password'),
                database: config.get<string>('DB_DATABASE', 'utaas_db'),
                ...(sslEnabled ? { ssl: { rejectUnauthorized: false } } : {}),
              }),
          autoLoadEntities: true,
          synchronize,
          migrations: [InitialDemoSchema1786300000000],
          migrationsRun: isProd,
          logging: config.get<string>('NODE_ENV') === 'development',
        };
      },
    }),
    DatabaseModule,
    HealthModule,
    AuthModule,
    RequestsModule,
    AdminModule,
  ],
})
export class AppModule {}
