import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PropertiesModule } from '../properties/properties.module';
import { OrgController } from './org.controller';
import { OrgService } from './org.service';

@Module({ imports: [AuthModule, PropertiesModule], controllers: [OrgController], providers: [OrgService] })
export class OrgModule {}
