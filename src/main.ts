import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { allowCores } from './common/cores/allow-origins';
import { HttpExceptionFilter } from './common/Interceptors/http-exception.filter';
import { ResponseInterceptor } from './common/Interceptors/response.interceptor';
import { AuthSwagger } from './common/middleware/auth.swagger';
import { createValidationPipe } from './common/pipes/validation.pipe';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const isProd = config.get<string>('NODE_ENV') === 'production';

  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, ok?: boolean) => void) => {
      if (!origin || !isProd || allowCores().includes(origin)) return callback(null, true);
      callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  });
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.getHttpAdapter().getInstance().set('trust proxy', config.get<string>('TRUST_PROXY') === 'true');

  app.useGlobalPipes(createValidationPipe());
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  if (config.get<string>('SWAGGER_ENABLED') !== 'false') {
    const doc = new DocumentBuilder()
      .setTitle('E-Doc API')
      .setDescription(
        'E-Document Platform API — User management (users, org units, positions, roles & permissions, SSO, HRMS) and documents (create page, drafts, versions, submit).\n\n' +
          '**How to try it:** call `POST /auth/login`, copy `data.accessToken`, click **Authorize** and paste it.',
      )
      .setVersion(config.get<string>('APP_VERSION') ?? '0.0.1')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, doc);
    app.use(['/docs', '/docs-json'], new AuthSwagger().use);
    SwaggerModule.setup('docs', app, document, {
      jsonDocumentUrl: 'docs-json',
      swaggerOptions: { persistAuthorization: true, docExpansion: 'none', tagsSorter: 'alpha', operationsSorter: 'method' },
    });
  }

  const port = Number(config.get<string>('API_PORT') ?? 3006);
  await app.listen(port);
  const url = `http://localhost:${port}`;
  Logger.log(`Environment: ${config.get<string>('NODE_ENV') ?? 'development'}`, 'Bootstrap');
  Logger.log(`API:        ${url}`, 'Bootstrap');
  Logger.log(`Swagger UI: ${url}/docs`, 'Bootstrap');
}
void bootstrap();
