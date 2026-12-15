import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { PASSWORD_RULE, PASSWORD_RULE_MESSAGE } from '../common/utils/password.util';

export class LoginDto {
  @ApiProperty({ example: 'admin@apb.la' })
  @IsEmail()
  @MaxLength(150)
  email: string;

  @ApiProperty({ example: 'Apb@2026' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;
}

export class RefreshTokenDto {
  @ApiProperty({ description: 'The refreshToken from /auth/login' })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  current_password: string;

  @ApiProperty({ example: 'NewPass@2026', description: PASSWORD_RULE_MESSAGE })
  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  new_password: string;
}

export class SsoLoginDto {
  @ApiProperty({ description: 'ID token (JWT) issued by the SSO provider (Keycloak / Azure AD / ADFS)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  id_token: string;
}
