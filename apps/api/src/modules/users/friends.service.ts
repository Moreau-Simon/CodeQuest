import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface FriendView {
  userId: string;
  pseudonym: string;
  since: string;
}

/** Nombre maximal d'amis suivis (borne la requête du filtre de classement). */
export const MAX_FRIENDS = 200;

/**
 * Liste d'amis (spéc. §4.3, filtre « amis » des classements).
 *
 * Relation orientée et privée : seul le propriétaire voit sa liste ; l'ami
 * ajouté n'est pas notifié et aucune donnée supplémentaire ne lui est exposée.
 */
@Injectable()
export class FriendsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<FriendView[]> {
    const rows = await this.prisma.friendship.findMany({
      where: { userId, friend: { deletedAt: null } },
      orderBy: { createdAt: 'asc' },
      select: { friendId: true, createdAt: true, friend: { select: { pseudonym: true } } }
    });
    return rows.map((row) => ({
      userId: row.friendId,
      pseudonym: row.friend.pseudonym,
      since: row.createdAt.toISOString()
    }));
  }

  async add(userId: string, pseudonym: string): Promise<FriendView> {
    const target = await this.prisma.user.findFirst({
      where: { pseudonym, deletedAt: null, status: { not: 'deleted' } },
      select: { id: true, pseudonym: true }
    });
    if (!target) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Aucun joueur avec ce pseudo' });
    }
    if (target.id === userId) {
      throw new BadRequestException({
        code: 'FRIEND_SELF',
        message: 'Vous ne pouvez pas vous ajouter vous-même'
      });
    }
    const count = await this.prisma.friendship.count({ where: { userId } });
    if (count >= MAX_FRIENDS) {
      throw new ForbiddenException({
        code: 'FRIENDS_LIMIT',
        message: `Vous suivez déjà ${MAX_FRIENDS} joueurs`
      });
    }
    const row = await this.prisma.friendship.upsert({
      where: { userId_friendId: { userId, friendId: target.id } },
      create: { userId, friendId: target.id },
      update: {}
    });
    return { userId: target.id, pseudonym: target.pseudonym, since: row.createdAt.toISOString() };
  }

  async remove(userId: string, friendId: string): Promise<void> {
    await this.prisma.friendship.deleteMany({ where: { userId, friendId } });
  }

  /** Identifiants utilisés par le filtre « amis » : les amis et soi-même. */
  async circle(userId: string): Promise<string[]> {
    const rows = await this.prisma.friendship.findMany({
      where: { userId },
      select: { friendId: true }
    });
    return [userId, ...rows.map((row) => row.friendId)];
  }
}
