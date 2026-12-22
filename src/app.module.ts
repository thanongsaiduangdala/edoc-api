import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { typeOrmOptions } from './common/db/db.service';
import { PermissionsGuard } from './common/guards/roles.guard';
import { AuthMiddleware } from './common/middleware/auth.middleware';
import { LoggerMiddleware } from './common/middleware/logger.middleware';
import { ApprovalRuleModule } from './modules/approval-rule/approval-rule.module';
import { ApprovalModule } from './modules/approval/approval.module';
import { AuthModule } from './modules/auth/auth.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { DocumentTypeModule } from './modules/document-type/document-type.module';
import { DocumentModule } from './modules/document/document.module';
import { FolderModule } from './modules/folder/folder.module';
import { HrmsModule } from './modules/hrms/hrms.module';
import { OrgUnitModule } from './modules/org-unit/org-unit.module';
import { PermissionModule } from './modules/permission/permission.module';
import { PositionModule } from './modules/position/position.module';
import { TemplateModule } from './modules/template/template.module';
import { RoleModule } from './modules/role/role.module';
import { UserPositionModule } from './modules/user-position/user-position.module';
import { UserRefModule } from './modules/user-ref/user-ref.module';
import { SeedService } from './seeds/seed.service';
import { SharedModule } from './shared/shared.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => typeOrmOptions(config),
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    SharedModule,
    AuthModule,
    UserRefModule,
    OrgUnitModule,
    PositionModule,
    UserPositionModule,
    RoleModule,
    PermissionModule,
    HrmsModule,
    DocumentTypeModule,
    ApprovalRuleModule,
    TemplateModule,
    FolderModule,
    DocumentModule,
    ApprovalModule,
    DashboardModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    SeedService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('{*splat}');
    consumer
      .apply(AuthMiddleware)
      .exclude(
        { path: '/', method: RequestMethod.GET },
        { path: 'auth/login', method: RequestMethod.POST },
        { path: 'auth/refresh', method: RequestMethod.POST },
        { path: 'auth/get-key', method: RequestMethod.GET },
        { path: 'auth/sso/config', method: RequestMethod.GET },
        { path: 'auth/sso/login', method: RequestMethod.POST },
        'docs',
        'docs/{*splat}',
        'docs-json',
      )
      .forRoutes('{*splat}');
  }
}
