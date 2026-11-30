import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user';
import { Authenticated, CurrentUser } from '../rbac/rbac.constants';
import { FriendsService, type FriendView } from './friends.service';

export class AddFriendDto {
  @IsString()
  @MinLength(3)
  @MaxLength(20)
  @Matches(/^[a-zA-Z0-9_-]+$/)
  pseudonym!: string;
}

/** Liste d'amis de l'appelant (filtre « amis » des classements). */
@Controller('me/friends')
export class FriendsController {
  constructor(private readonly friends: FriendsService) {}

  @Authenticated()
  @Get()
  list(@CurrentUser() user: AuthenticatedUser): Promise<FriendView[]> {
    return this.friends.list(user.id);
  }

  @Authenticated()
  @Post()
  add(@CurrentUser() user: AuthenticatedUser, @Body() dto: AddFriendDto): Promise<FriendView> {
    return this.friends.add(user.id, dto.pseudonym);
  }

  @Authenticated()
  @Delete(':userId')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', new ParseUUIDPipe()) friendId: string
  ): Promise<void> {
    await this.friends.remove(user.id, friendId);
  }
}
