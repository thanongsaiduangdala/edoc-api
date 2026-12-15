import { Module } from '@nestjs/common';
import { UserRefModule } from '../user-ref/user-ref.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SsoService } from './sso.service';

@Module({
  imports: [UserRefModule],
  controllers: [AuthController],
  providers: [AuthService, SsoService],
})
export class AuthModule {}
