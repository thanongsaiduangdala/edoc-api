import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        {
          provide: AppService,
          useValue: { health: async () => ({ service: 'edoc-api', status: 'ok', database: 'up' }) },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('reports health', async () => {
    await expect(appController.health()).resolves.toMatchObject({ status: 'ok', database: 'up' });
  });
});
