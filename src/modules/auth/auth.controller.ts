import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { ChangePasswordDto, LoginDto, RefreshTokenDto, SsoLoginDto } from '../../dto/auth.dto';
import { AuthService } from './auth.service';

const LOGIN_LIMIT = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(200)
  @Throttle(LOGIN_LIMIT)
  @ApiOperation({ summary: 'Sign in with email and password. Returns an RS512 access token and a refresh token.' })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.authService.login(dto, req.ip);
  }

  @Post('refresh')
  @HttpCode(200)
  @Throttle(LOGIN_LIMIT)
  @ApiOperation({ summary: 'Get a new token pair from a refresh token' })
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Get('sso/config')
  @ApiOperation({ summary: 'SSO settings the frontend needs to start the sign-in redirect' })
  ssoConfig() {
    return this.authService.ssoConfig();
  }

  @Post('sso/login')
  @HttpCode(200)
  @Throttle(LOGIN_LIMIT)
  @ApiOperation({ summary: 'Sign in with an id_token from the SSO provider (Keycloak / Azure AD / ADFS)' })
  ssoLogin(@Body() dto: SsoLoginDto, @Req() req: Request) {
    return this.authService.ssoLogin(dto.id_token, req.ip);
  }

  @Get('get-key')
  @ApiOperation({ summary: 'RS512 public key, for other services that verify E-Doc tokens' })
  getKey() {
    return this.authService.getKey();
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'The signed-in user with role, permissions and positions' })
  me(@CurrentUser() user: AuthUser) {
    return this.authService.me(user);
  }

  @Post('logout')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sign out on every device (all tokens of this user stop working)' })
  logout(@CurrentUser() user: AuthUser) {
    return this.authService.logout(user.id);
  }

  @Post('change-password')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change my password. Other sessions end; returns fresh tokens.' })
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(user, dto);
  }
}
