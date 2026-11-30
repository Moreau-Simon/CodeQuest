import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccountDeletionService } from './account-deletion.service';
import { FriendsController } from './friends.controller';
import { FriendsService } from './friends.service';
import { MeController } from './me.controller';
import { AccountPurgeJob } from './purge.job';
import { UsersService } from './users.service';

@Module({
  imports: [AuthModule],
  controllers: [MeController, FriendsController],
  providers: [UsersService, AccountDeletionService, AccountPurgeJob, FriendsService],
  exports: [UsersService, AccountDeletionService, AccountPurgeJob, FriendsService]
})
export class UsersModule {}
